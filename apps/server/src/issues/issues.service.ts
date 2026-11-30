import {
  ROLES,
  type CreateIssue,
  type IssueStatus,
  type ListCommonIssuesQuery,
  type ListIssuesQuery,
  type UpdateIssueStatus,
} from '@building-management/contracts';
import {
  apartments,
  buildings,
  issueHistory,
  issues,
  user,
  type Database,
} from '@building-management/db';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, getTableColumns, inArray, isNull, ne, notExists, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { hasRole, type RoleInput } from '../auth/roles.util.js';
import { PhotosService } from '../photos/photos.service.js';

export interface IssueActor {
  userId: string;
  role: RoleInput;
}

const OPEN_COMMON_ISSUE_STATUSES: IssueStatus[] = ['new', 'in_progress'];
const ISSUE_CONFLICT_MESSAGE = 'Zgłoszenie zmieniło się. Odśwież listę i spróbuj ponownie.';

@Injectable()
export class IssuesService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly photosService: PhotosService,
  ) {}

  async create(data: CreateIssue, actor: IssueActor) {
    const apartmentId = data.apartmentId ?? null;
    const reporterId = actor.userId;
    const administrator = hasRole(actor.role, ROLES.ADMIN);
    if (administrator) await this.assertLocation(data.buildingId, apartmentId);

    return this.db.transaction(async (tx) => {
      if (!administrator) {
        const [location] = await this.selectReporterLocation(tx, reporterId).for('share');
        if (
          location?.building.id !== data.buildingId ||
          (apartmentId !== null && location.apartment.id !== apartmentId)
        ) {
          throw new ForbiddenException('Zgłoszenie musi dotyczyć przypisanego Ci mieszkania lub jego budynku.');
        }
      }

      const [issue] = await tx
        .insert(issues)
        .values({
          title: data.title,
          description: data.description,
          buildingId: data.buildingId,
          apartmentId,
          reporterId,
        })
        .returning();
      await tx
        .insert(issueHistory)
        .values({ issueId: issue!.id, status: issue!.status, changedBy: reporterId });
      return issue!;
    });
  }

  async getReporterLocation(userId: string) {
    const [location] = await this.selectReporterLocation(this.db, userId);
    return location ?? null;
  }

  private selectReporterLocation(db: Pick<Database, 'select'>, userId: string) {
    return db
      .select({
        building: { id: buildings.id, name: buildings.name, address: buildings.address },
        apartment: { id: apartments.id, number: apartments.number, buildingId: apartments.buildingId },
      })
      .from(user)
      .innerJoin(apartments, eq(apartments.id, user.apartmentId))
      .innerJoin(buildings, eq(buildings.id, apartments.buildingId))
      .where(eq(user.id, userId));
  }

  findAll(query: ListIssuesQuery = {}) {
    return this.list({
      number: query.number,
      buildingId: query.buildingId,
      status: query.status,
    });
  }

  findByReporter(reporterId: string) {
    return this.list({ reporterId });
  }

  findByTechnician(technicianId: string) {
    return this.list({ technicianId });
  }

  async findCommon(userId: string, query: ListCommonIssuesQuery = {}) {
    let buildingId = query.buildingId;
    if (!buildingId) {
      buildingId = (await this.getResidentBuildingId(userId)) ?? undefined;
      if (!buildingId) return [];
    }

    const items = await this.list({
      buildingId,
      commonAreaOnly: true,
      statuses: OPEN_COMMON_ISSUE_STATUSES,
    });

    return items.map((issue) => ({
      id: issue.id,
      number: issue.number,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      building: issue.building,
      photos: issue.photos,
      createdAt: issue.createdAt,
      updatedAt: issue.updatedAt,
    }));
  }

  async findOne(issueId: string, actor: IssueActor) {
    const access = await this.assertCanReadIssue(issueId, actor);
    const [issue] = await this.list({ id: issueId });
    if (!issue) throw new NotFoundException(`Zgłoszenie ${issueId} nie istnieje`);

    const history = await this.selectHistory(issueId);

    return {
      ...issue,
      reporter: access.redactReporter ? null : issue.reporter,
      history,
    };
  }

  async getHistory(issueId: string, actor: IssueActor) {
    await this.assertCanReadIssue(issueId, actor);
    return this.selectHistory(issueId);
  }

  async assignTechnician(issueId: string, technicianId: string | null) {
    const existing = await this.getIssueOrThrow(issueId);
    if (existing.status === 'cancelled') {
      throw new BadRequestException('Nie można zmienić przypisania anulowanego zgłoszenia');
    }
    if (technicianId !== null) {
      await this.assertTechnician(technicianId);
    }

    const [changed] = await this.db.update(issues)
      .set({ technicianId })
      .where(and(eq(issues.id, issueId), ne(issues.status, 'cancelled')))
      .returning({ id: issues.id });
    if (!changed) {
      throw new ConflictException(ISSUE_CONFLICT_MESSAGE);
    }
    const [updated] = await this.list({ id: issueId });
    return updated!;
  }

  async updateStatus(issueId: string, data: UpdateIssueStatus, actor: IssueActor) {
    const existing = await this.getIssueOrThrow(issueId);
    const isAdmin = hasRole(actor.role, ROLES.ADMIN);

    if (!isAdmin) {
      if (existing.technicianId !== actor.userId) {
        throw new ForbiddenException('Możesz zmieniać status tylko przypisanych sobie zgłoszeń');
      }
      if (data.status !== 'in_progress' && data.status !== 'resolved') {
        throw new BadRequestException(
          'Pracownik techniczny może zmienić status wyłącznie na „W trakcie” lub „Zakończone”',
        );
      }
    }

    if (existing.status === 'cancelled') {
      throw new BadRequestException('Nie można zmienić statusu anulowanego zgłoszenia');
    }

    if (!isAdmin && existing.status === 'rejected') {
      throw new BadRequestException('Nie można zmienić statusu odrzuconego zgłoszenia');
    }

    if (existing.status !== data.status) {
      await this.db.transaction(async (tx) => {
        const [changed] = await tx.update(issues)
          .set({ status: data.status })
          .where(and(
            eq(issues.id, issueId),
            eq(issues.status, existing.status),
            isAdmin ? undefined : eq(issues.technicianId, actor.userId),
          ))
          .returning({ id: issues.id });
        if (!changed) throw new ConflictException(ISSUE_CONFLICT_MESSAGE);
        await tx.insert(issueHistory).values({
          issueId,
          status: data.status,
          changedBy: actor.userId,
        });
      });
    }

    const [updated] = await this.list({ id: issueId });
    return updated!;
  }

  async cancel(issueId: string, userId: string) {
    await this.db.transaction(async (tx) => {
      const existing = await this.getIssueOrThrow(issueId, tx);
      if (existing.reporterId !== userId) {
        throw new ForbiddenException('Możesz anulować tylko własne zgłoszenie');
      }

      const [changed] = await tx.update(issues)
        .set({ status: 'cancelled' })
        .where(and(eq(issues.id, issueId), this.canCancelIssue()))
        .returning({ id: issues.id });
      if (!changed) {
        throw new BadRequestException(
          'Można anulować tylko zgłoszenie, którego realizacja jeszcze się nie rozpoczęła',
        );
      }
      await tx.insert(issueHistory).values({
        issueId,
        status: 'cancelled',
        changedBy: userId,
      });
    });

    const [updated] = await this.list({ id: issueId });
    return updated!;
  }

  async reopen(issueId: string, userId: string) {
    const existing = await this.getIssueOrThrow(issueId);
    if (existing.reporterId !== userId) {
      throw new ForbiddenException('Możesz ponownie otworzyć tylko własne zgłoszenie');
    }
    if (existing.status !== 'resolved') {
      throw new BadRequestException('Ponownie otworzyć można wyłącznie zakończone zgłoszenie');
    }

    await this.db.transaction(async (tx) => {
      const [changed] = await tx.update(issues)
        .set({ status: 'new' })
        .where(and(eq(issues.id, issueId), eq(issues.status, 'resolved'), eq(issues.reporterId, userId)))
        .returning({ id: issues.id });
      if (!changed) throw new ConflictException(ISSUE_CONFLICT_MESSAGE);
      await tx.insert(issueHistory).values({
        issueId,
        status: 'new',
        changedBy: userId,
      });
    });

    const [updated] = await this.list({ id: issueId });
    return updated!;
  }

  private async list(
    filters: {
      id?: string;
      reporterId?: string;
      technicianId?: string;
      buildingId?: string;
      number?: number;
      status?: IssueStatus;
      statuses?: IssueStatus[];
      commonAreaOnly?: boolean;
    } = {},
  ) {
    const conditions: SQL[] = [];
    if (filters.id) conditions.push(eq(issues.id, filters.id));
    if (filters.reporterId) conditions.push(eq(issues.reporterId, filters.reporterId));
    if (filters.technicianId) conditions.push(eq(issues.technicianId, filters.technicianId));
    if (filters.buildingId) conditions.push(eq(issues.buildingId, filters.buildingId));
    if (filters.number !== undefined) conditions.push(eq(issues.number, filters.number));
    if (filters.status) conditions.push(eq(issues.status, filters.status));
    if (filters.statuses?.length) conditions.push(inArray(issues.status, filters.statuses));
    if (filters.commonAreaOnly) conditions.push(isNull(issues.apartmentId));

    const technicianUser = alias(user, 'technician_user');

    const rows = await this.db
      .select({
        ...getTableColumns(issues),
        canCancel: this.canCancelIssue().as('can_cancel'),
        building: { id: buildings.id, name: buildings.name, address: buildings.address },
        apartmentRef: { id: apartments.id, number: apartments.number },
        reporterRef: { id: user.id, name: user.name, email: user.email },
        technicianRef: {
          id: technicianUser.id,
          name: technicianUser.name,
          email: technicianUser.email,
        },
      })
      .from(issues)
      .innerJoin(buildings, eq(buildings.id, issues.buildingId))
      .leftJoin(apartments, eq(apartments.id, issues.apartmentId))
      .leftJoin(user, eq(user.id, issues.reporterId))
      .leftJoin(technicianUser, eq(technicianUser.id, issues.technicianId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(issues.createdAt));

    const photosByIssue = await this.photosService.listByIssueIds(rows.map((row) => row.id));

    return rows.map(({ apartmentRef, reporterRef, technicianRef, ...issue }) => ({
      ...issue,
      apartment: apartmentRef?.id ? apartmentRef : null,
      reporter: reporterRef?.id ? reporterRef : null,
      technician: technicianRef?.id ? technicianRef : null,
      photos: photosByIssue.get(issue.id) ?? [],
    }));
  }

  private async selectHistory(issueId: string) {
    const rows = await this.db
      .select({
        id: issueHistory.id,
        issueId: issueHistory.issueId,
        status: issueHistory.status,
        changedAt: issueHistory.changedAt,
        changedByRef: { id: user.id, name: user.name, email: user.email },
      })
      .from(issueHistory)
      .leftJoin(user, eq(user.id, issueHistory.changedBy))
      .where(eq(issueHistory.issueId, issueId))
      .orderBy(asc(issueHistory.changedAt));

    return rows.map(({ changedByRef, ...entry }) => ({
      ...entry,
      changedBy: changedByRef?.id ? changedByRef : null,
    }));
  }

  private canCancelIssue() {
    const started = this.db.select({ id: issueHistory.id }).from(issueHistory).where(and(
      eq(issueHistory.issueId, issues.id),
      inArray(issueHistory.status, ['in_progress', 'resolved']),
    ));

    return sql<boolean>`(${eq(issues.status, 'new')} and ${notExists(started)})`;
  }

  private async getIssueOrThrow(issueId: string, tx?: Pick<Database, 'select'>) {
    const query = (tx ?? this.db)
      .select({
        id: issues.id,
        status: issues.status,
        buildingId: issues.buildingId,
        apartmentId: issues.apartmentId,
        reporterId: issues.reporterId,
        technicianId: issues.technicianId,
      })
      .from(issues)
      .where(eq(issues.id, issueId));
    const [issue] = await (tx ? query.for('update') : query);

    if (!issue) {
      throw new NotFoundException(`Zgłoszenie ${issueId} nie istnieje`);
    }
    return issue;
  }

  private async assertCanReadIssue(issueId: string, actor: IssueActor) {
    const issue = await this.getIssueOrThrow(issueId);
    if (hasRole(actor.role, ROLES.ADMIN)) {
      return { issue, redactReporter: false };
    }
    if (issue.reporterId === actor.userId) {
      return { issue, redactReporter: false };
    }
    if (hasRole(actor.role, ROLES.TECHNICIAN) && issue.technicianId === actor.userId) {
      return { issue, redactReporter: false };
    }
    if (issue.apartmentId === null) {
      const residentBuildingId = await this.getResidentBuildingId(actor.userId);
      if (residentBuildingId && residentBuildingId === issue.buildingId) {
        return { issue, redactReporter: true };
      }
    }

    throw new ForbiddenException('Brak dostępu do tego zgłoszenia');
  }

  private async getResidentBuildingId(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ buildingId: apartments.buildingId })
      .from(user)
      .innerJoin(apartments, eq(apartments.id, user.apartmentId))
      .where(eq(user.id, userId));

    return row?.buildingId ?? null;
  }

  private async assertTechnician(technicianId: string) {
    const [technician] = await this.db
      .select({ id: user.id, role: user.role })
      .from(user)
      .where(eq(user.id, technicianId));

    if (!technician || !hasRole(technician.role, ROLES.TECHNICIAN)) {
      throw new BadRequestException('Wybrany pracownik techniczny nie istnieje');
    }
  }

  private async assertLocation(buildingId: string, apartmentId: string | null) {
    const [building] = await this.db
      .select({ id: buildings.id })
      .from(buildings)
      .where(eq(buildings.id, buildingId));
    if (!building) throw new BadRequestException('Wybrany budynek nie istnieje');

    if (!apartmentId) return;
    const [apartment] = await this.db
      .select({ buildingId: apartments.buildingId })
      .from(apartments)
      .where(eq(apartments.id, apartmentId));
    if (apartment?.buildingId !== buildingId) {
      throw new BadRequestException('Wybrane mieszkanie nie należy do wybranego budynku');
    }
  }
}
