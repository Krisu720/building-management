import {
  ROLES,
  UPCOMING_INSPECTION_DAYS,
  type CompleteInspection,
  type CreateInspection,
  type InspectionScheduleState,
  type InspectionStatus,
  type ListInspectionsQuery,
  type UpdateInspection,
} from '@building-management/contracts';
import {
  apartments,
  buildings,
  inspectionHistory,
  inspections,
  user,
  type Database,
} from '@building-management/db';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  type SQL,
} from 'drizzle-orm';
import { hasRole, type RoleInput } from '../auth/roles.util.js';

export interface InspectionActor {
  userId: string;
  role: RoleInput;
}

const ACTIVE_INSPECTION_STATUSES: InspectionStatus[] = ['scheduled', 'in_progress'];
const UPCOMING_WINDOW_MS = UPCOMING_INSPECTION_DAYS * 24 * 60 * 60 * 1000;

export function computeInspectionScheduleState(
  status: InspectionStatus,
  scheduledAt: Date,
  now: Date = new Date(),
): InspectionScheduleState {
  if (status === 'completed' || status === 'cancelled') return null;
  const scheduledMs = scheduledAt.getTime();
  const nowMs = now.getTime();
  if (scheduledMs < nowMs) return 'overdue';
  if (scheduledMs <= nowMs + UPCOMING_WINDOW_MS) return 'upcoming';
  return null;
}

@Injectable()
export class InspectionsService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(data: CreateInspection, changedBy: string) {
    const apartmentIds = data.scope === 'apartment' ? (data.apartmentIds ?? []) : [];
    const technicianId = data.technicianId ?? null;
    const scheduledAt = new Date(data.scheduledAt);
    const typeLabel = data.type === 'other' ? (data.typeLabel ?? null) : null;

    await this.assertBuildingAndApartments(data.buildingId, apartmentIds);
    if (technicianId) {
      await this.assertTechnician(technicianId);
    }

    const targets: (string | null)[] = data.scope === 'building' ? [null] : apartmentIds;

    return this.db.transaction(async (tx) => {
      const created = await tx
        .insert(inspections)
        .values(
          targets.map((apartmentId) => ({
            type: data.type,
            typeLabel,
            buildingId: data.buildingId,
            apartmentId,
            scheduledAt,
            technicianId,
          })),
        )
        .returning();

      await tx.insert(inspectionHistory).values(
        created.map((inspection) => ({
          inspectionId: inspection.id,
          status: inspection.status,
          scheduledAt: inspection.scheduledAt,
          changedBy,
        })),
      );

      return created;
    });
  }

  findAll(query: ListInspectionsQuery = {}) {
    const now = new Date();
    const conditions: SQL[] = [];
    if (query.buildingId) conditions.push(eq(inspections.buildingId, query.buildingId));
    if (query.status) conditions.push(eq(inspections.status, query.status));
    if (query.timing === 'overdue') {
      conditions.push(inArray(inspections.status, ACTIVE_INSPECTION_STATUSES));
      conditions.push(lt(inspections.scheduledAt, now));
    } else if (query.timing === 'upcoming') {
      const upcomingEnd = new Date(now.getTime() + UPCOMING_WINDOW_MS);
      conditions.push(inArray(inspections.status, ACTIVE_INSPECTION_STATUSES));
      conditions.push(gte(inspections.scheduledAt, now));
      conditions.push(lte(inspections.scheduledAt, upcomingEnd));
    }

    return this.list(conditions.length ? and(...conditions) : undefined, now);
  }

  async findMine(userId: string) {
    const [currentUser] = await this.db
      .select({
        role: user.role,
        apartmentId: user.apartmentId,
        buildingId: apartments.buildingId,
      })
      .from(user)
      .leftJoin(apartments, eq(apartments.id, user.apartmentId))
      .where(eq(user.id, userId));

    if (!currentUser) return [];

    const conditions: SQL[] = [];
    if (hasRole(currentUser.role, ROLES.TECHNICIAN)) {
      conditions.push(eq(inspections.technicianId, userId));
    }
    if (currentUser.apartmentId && currentUser.buildingId) {
      conditions.push(eq(inspections.apartmentId, currentUser.apartmentId));
      const buildingCommonArea = and(
        isNull(inspections.apartmentId),
        eq(inspections.buildingId, currentUser.buildingId),
      );
      if (buildingCommonArea) conditions.push(buildingCommonArea);
    }

    if (conditions.length === 0) return [];

    return this.list(conditions.length === 1 ? conditions[0] : or(...conditions));
  }

  async findOne(inspectionId: string, actor: InspectionActor) {
    await this.assertCanReadInspection(inspectionId, actor);
    const [inspection] = await this.list(eq(inspections.id, inspectionId));
    if (!inspection) throw new NotFoundException(`Przegląd ${inspectionId} nie istnieje`);

    const history = await this.selectHistory(inspectionId);
    return { ...inspection, history };
  }

  async getHistory(inspectionId: string, actor: InspectionActor) {
    await this.assertCanReadInspection(inspectionId, actor);
    return this.selectHistory(inspectionId);
  }

  async update(inspectionId: string, data: UpdateInspection, changedBy: string) {
    const existing = await this.getInspectionOrThrow(inspectionId);

    if (data.technicianId !== undefined && data.technicianId !== null) {
      await this.assertTechnician(data.technicianId);
    }

    const nextScheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : existing.scheduledAt;
    const nextStatus = data.status ?? existing.status;
    const nextTechnicianId =
      data.technicianId === undefined ? existing.technicianId : data.technicianId;

    const recordHistory =
      nextStatus !== existing.status ||
      nextScheduledAt.getTime() !== existing.scheduledAt.getTime();

    await this.db.transaction(async (tx) => {
      await tx
        .update(inspections)
        .set({
          scheduledAt: nextScheduledAt,
          status: nextStatus,
          technicianId: nextTechnicianId,
        })
        .where(eq(inspections.id, inspectionId));

      if (recordHistory) {
        await tx.insert(inspectionHistory).values({
          inspectionId,
          status: nextStatus,
          scheduledAt: nextScheduledAt,
          changedBy,
        });
      }
    });

    const [updated] = await this.list(eq(inspections.id, inspectionId));
    return updated!;
  }

  async complete(inspectionId: string, data: CompleteInspection, actor: InspectionActor) {
    const existing = await this.getInspectionOrThrow(inspectionId);
    const isAdmin = hasRole(actor.role, ROLES.ADMIN);

    if (!isAdmin && existing.technicianId !== actor.userId) {
      throw new ForbiddenException('Możesz zapisać wynik tylko przypisanego sobie przeglądu');
    }

    if (existing.status === 'cancelled') {
      throw new BadRequestException('Nie można oznaczyć anulowanego przeglądu jako wykonany');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .update(inspections)
        .set({
          status: 'completed',
          result: data.result,
        })
        .where(eq(inspections.id, inspectionId));

      await tx.insert(inspectionHistory).values({
        inspectionId,
        status: 'completed',
        scheduledAt: existing.scheduledAt,
        changedBy: actor.userId,
      });
    });

    const [updated] = await this.list(eq(inspections.id, inspectionId));
    return updated!;
  }

  private async list(where?: SQL, now: Date = new Date()) {
    const rows = await this.db
      .select({
        ...getTableColumns(inspections),
        building: { id: buildings.id, name: buildings.name, address: buildings.address },
        apartmentRef: { id: apartments.id, number: apartments.number },
        technicianRef: { id: user.id, name: user.name, email: user.email },
      })
      .from(inspections)
      .innerJoin(buildings, eq(buildings.id, inspections.buildingId))
      .leftJoin(apartments, eq(apartments.id, inspections.apartmentId))
      .leftJoin(user, eq(user.id, inspections.technicianId))
      .where(where)
      .orderBy(asc(inspections.scheduledAt), desc(inspections.createdAt));

    return rows.map(({ apartmentRef, technicianRef, ...inspection }) => ({
      ...inspection,
      apartment: apartmentRef?.id ? apartmentRef : null,
      technician: technicianRef?.id ? technicianRef : null,
      scheduleState: computeInspectionScheduleState(inspection.status, inspection.scheduledAt, now),
    }));
  }

  private async selectHistory(inspectionId: string) {
    const rows = await this.db
      .select({
        id: inspectionHistory.id,
        inspectionId: inspectionHistory.inspectionId,
        status: inspectionHistory.status,
        scheduledAt: inspectionHistory.scheduledAt,
        changedAt: inspectionHistory.changedAt,
        changedByRef: { id: user.id, name: user.name, email: user.email },
      })
      .from(inspectionHistory)
      .leftJoin(user, eq(user.id, inspectionHistory.changedBy))
      .where(eq(inspectionHistory.inspectionId, inspectionId))
      .orderBy(asc(inspectionHistory.changedAt));

    return rows.map(({ changedByRef, ...entry }) => ({
      ...entry,
      changedBy: changedByRef?.id ? changedByRef : null,
    }));
  }

  private async getInspectionOrThrow(inspectionId: string) {
    const [inspection] = await this.db
      .select({
        id: inspections.id,
        buildingId: inspections.buildingId,
        apartmentId: inspections.apartmentId,
        scheduledAt: inspections.scheduledAt,
        status: inspections.status,
        technicianId: inspections.technicianId,
      })
      .from(inspections)
      .where(eq(inspections.id, inspectionId));

    if (!inspection) {
      throw new NotFoundException(`Przegląd ${inspectionId} nie istnieje`);
    }
    return inspection;
  }

  private async assertCanReadInspection(inspectionId: string, actor: InspectionActor) {
    const inspection = await this.getInspectionOrThrow(inspectionId);
    if (hasRole(actor.role, ROLES.ADMIN)) return inspection;
    if (hasRole(actor.role, ROLES.TECHNICIAN) && inspection.technicianId === actor.userId) {
      return inspection;
    }

    const [currentUser] = await this.db
      .select({
        apartmentId: user.apartmentId,
        buildingId: apartments.buildingId,
      })
      .from(user)
      .leftJoin(apartments, eq(apartments.id, user.apartmentId))
      .where(eq(user.id, actor.userId));

    if (currentUser?.apartmentId && currentUser.buildingId) {
      if (inspection.apartmentId === currentUser.apartmentId) return inspection;
      if (inspection.apartmentId === null && inspection.buildingId === currentUser.buildingId) {
        return inspection;
      }
    }

    throw new ForbiddenException('Brak dostępu do tego przeglądu');
  }

  private async assertBuildingAndApartments(buildingId: string, apartmentIds: string[]) {
    const [building] = await this.db
      .select({ id: buildings.id })
      .from(buildings)
      .where(eq(buildings.id, buildingId));
    if (!building) throw new BadRequestException('Wybrany budynek nie istnieje');

    if (apartmentIds.length === 0) return;
    const found = await this.db
      .select({ id: apartments.id, buildingId: apartments.buildingId })
      .from(apartments)
      .where(inArray(apartments.id, apartmentIds));

    if (
      found.length !== apartmentIds.length ||
      found.some((apartment) => apartment.buildingId !== buildingId)
    ) {
      throw new BadRequestException('Wybrane mieszkanie nie należy do wybranego budynku');
    }
  }

  private async assertTechnician(technicianId: string) {
    const [technician] = await this.db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, technicianId));

    if (!technician || !hasRole(technician.role, ROLES.TECHNICIAN)) {
      throw new BadRequestException('Wybrany technik nie istnieje');
    }
  }
}
