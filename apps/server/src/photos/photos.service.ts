import { randomUUID } from 'node:crypto';
import { PHOTO_LIMITS, ROLES } from '@building-management/contracts';
import {
  apartments,
  inspections,
  issues,
  photos,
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
import { asc, eq, inArray } from 'drizzle-orm';
import { hasRole, type RoleInput } from '../auth/roles.util.js';
import { validateImageFile, type UploadedImageFile } from './image-validation.util.js';
import { S3StorageService } from './s3-storage.service.js';

export interface PhotoActor {
  userId: string;
  role: RoleInput;
}

export interface IssuePhotoRecord {
  id: string;
  issueId: string;
  url: string;
  createdAt: Date;
}

export function formatPhotoUrl(photoId: string): string {
  return `/api/photos/${photoId}`;
}

@Injectable()
export class PhotosService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly s3Storage: S3StorageService,
  ) {}

  async listByIssueIds(issueIds: string[]): Promise<Map<string, IssuePhotoRecord[]>> {
    const photosByIssue = new Map<string, IssuePhotoRecord[]>();
    if (issueIds.length === 0) return photosByIssue;

    const rows = await this.db
      .select({
        id: photos.id,
        issueId: photos.issueId,
        createdAt: photos.createdAt,
      })
      .from(photos)
      .where(inArray(photos.issueId, issueIds))
      .orderBy(asc(photos.createdAt));

    for (const row of rows) {
      if (!row.issueId) continue;
      const list = photosByIssue.get(row.issueId) ?? [];
      list.push({
        id: row.id,
        issueId: row.issueId,
        url: formatPhotoUrl(row.id),
        createdAt: row.createdAt,
      });
      photosByIssue.set(row.issueId, list);
    }

    return photosByIssue;
  }

  async findByIssue(issueId: string, actor: PhotoActor): Promise<IssuePhotoRecord[]> {
    await this.assertCanReadIssue(issueId, actor);
    const map = await this.listByIssueIds([issueId]);
    return map.get(issueId) ?? [];
  }

  async uploadForIssue(
    issueId: string,
    files: UploadedImageFile[],
    actor: PhotoActor,
  ): Promise<IssuePhotoRecord[]> {
    const issue = await this.getIssueOrThrow(issueId);
    const isAdmin = hasRole(actor.role, ROLES.ADMIN);
    if (!isAdmin && issue.reporterId !== actor.userId) {
      throw new ForbiddenException('Możesz dodawać zdjęcia tylko do własnych zgłoszeń');
    }
    this.assertIssueAllowsPhotoChanges(issue.status);

    if (!files || files.length === 0) {
      throw new BadRequestException('Wybierz co najmniej jedno zdjęcie do przesłania');
    }

    const existingPhotos = await this.db
      .select({ id: photos.id, filePath: photos.filePath })
      .from(photos)
      .where(eq(photos.issueId, issueId));

    if (existingPhotos.length + files.length > PHOTO_LIMITS.maxFiles) {
      throw new BadRequestException(
        `Zgłoszenie może zawierać maksymalnie ${PHOTO_LIMITS.maxFiles} zdjęć`,
      );
    }

    const validated = files.map((file) => ({
      file,
      format: validateImageFile(file),
    }));

    const existingSizes = await Promise.all(
      existingPhotos.map((photo) => this.s3Storage.getSize(photo.filePath)),
    );
    const existingTotalBytes = existingSizes.reduce((sum, size) => sum + size, 0);
    const uploadedTotalBytes = validated.reduce((sum, item) => sum + item.file.buffer.length, 0);

    if (existingTotalBytes + uploadedTotalBytes > PHOTO_LIMITS.maxTotalBytes) {
      throw new BadRequestException('Zdjęcia w zgłoszeniu mogą zajmować łącznie maksymalnie 10 MB');
    }

    const uploadedKeys: string[] = [];
    try {
      for (const item of validated) {
        const key = `issues/${issueId}/${randomUUID()}${item.format.extension}`;
        await this.s3Storage.upload(key, item.file.buffer, item.format.mimeType);
        uploadedKeys.push(key);
      }

      const inserted = await this.db.transaction(async (tx) => {
        const currentIssue = await this.getIssueOrThrow(issueId, tx);
        this.assertIssueAllowsPhotoChanges(currentIssue.status);
        return tx.insert(photos)
          .values(uploadedKeys.map((filePath) => ({ issueId, filePath })))
          .returning({ id: photos.id, issueId: photos.issueId, createdAt: photos.createdAt });
      });

      return inserted.map((photo) => ({
        id: photo.id,
        issueId: photo.issueId!,
        url: formatPhotoUrl(photo.id),
        createdAt: photo.createdAt,
      }));
    } catch (error) {
      await Promise.allSettled(uploadedKeys.map((key) => this.s3Storage.delete(key)));
      throw error;
    }
  }

  async getFile(photoId: string, actor: PhotoActor) {
    const [photo] = await this.db
      .select({
        id: photos.id,
        issueId: photos.issueId,
        inspectionId: photos.inspectionId,
        filePath: photos.filePath,
      })
      .from(photos)
      .where(eq(photos.id, photoId));

    if (!photo) {
      throw new NotFoundException(`Zdjęcie ${photoId} nie istnieje`);
    }

    if (photo.issueId) {
      await this.assertCanReadIssue(photo.issueId, actor);
    } else if (photo.inspectionId) {
      await this.assertCanReadInspection(photo.inspectionId, actor);
    } else if (!hasRole(actor.role, ROLES.ADMIN)) {
      throw new ForbiddenException('Brak dostępu do tego zdjęcia');
    }

    return this.s3Storage.download(photo.filePath);
  }

  async remove(photoId: string, actor: PhotoActor): Promise<void> {
    const [photo] = await this.db
      .select({
        id: photos.id,
        issueId: photos.issueId,
        inspectionId: photos.inspectionId,
        filePath: photos.filePath,
      })
      .from(photos)
      .where(eq(photos.id, photoId));

    if (!photo) {
      throw new NotFoundException(`Zdjęcie ${photoId} nie istnieje`);
    }

    const isAdmin = hasRole(actor.role, ROLES.ADMIN);

    if (!isAdmin && !photo.issueId) {
      if (photo.inspectionId) {
        const inspection = await this.getInspectionOrThrow(photo.inspectionId);
        if (
          !hasRole(actor.role, ROLES.TECHNICIAN) ||
          inspection.technicianId !== actor.userId
        ) {
          throw new ForbiddenException('Brak uprawnień do usunięcia tego zdjęcia');
        }
      } else {
        throw new ForbiddenException('Brak uprawnień do usunięcia tego zdjęcia');
      }
    }

    const [deleted] = await this.db.transaction(async (tx) => {
      if (photo.issueId) {
        const issue = await this.getIssueOrThrow(photo.issueId, tx);
        if (!isAdmin && issue.reporterId !== actor.userId) {
          throw new ForbiddenException('Możesz usuwać zdjęcia tylko z własnych zgłoszeń');
        }
        this.assertIssueAllowsPhotoChanges(issue.status);
        if (!isAdmin && issue.status !== 'new') {
          throw new BadRequestException(
            'Można usuwać zdjęcia tylko przed rozpoczęciem realizacji zgłoszenia',
          );
        }
      }
      return tx.delete(photos)
        .where(eq(photos.id, photoId))
        .returning({ filePath: photos.filePath });
    });

    if (!deleted) {
      throw new NotFoundException(`Zdjęcie ${photoId} nie istnieje`);
    }

    await this.s3Storage.delete(deleted.filePath);
  }

  private assertIssueAllowsPhotoChanges(status: string) {
    if (status === 'cancelled') {
      throw new BadRequestException('Nie można zmieniać zdjęć anulowanego zgłoszenia');
    }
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
    const [issue] = await (tx ? query.for('share') : query);

    if (!issue) {
      throw new NotFoundException(`Zgłoszenie ${issueId} nie istnieje`);
    }
    return issue;
  }

  private async assertCanReadIssue(issueId: string, actor: PhotoActor): Promise<void> {
    const issue = await this.getIssueOrThrow(issueId);
    if (hasRole(actor.role, ROLES.ADMIN)) return;
    if (issue.reporterId === actor.userId) return;
    if (hasRole(actor.role, ROLES.TECHNICIAN) && issue.technicianId === actor.userId) return;

    if (issue.apartmentId === null) {
      const residentBuildingId = await this.getResidentBuildingId(actor.userId);
      if (residentBuildingId && residentBuildingId === issue.buildingId) return;
    }

    throw new ForbiddenException('Brak dostępu do zdjęć tego zgłoszenia');
  }

  private async getInspectionOrThrow(inspectionId: string) {
    const [inspection] = await this.db
      .select({
        id: inspections.id,
        buildingId: inspections.buildingId,
        apartmentId: inspections.apartmentId,
        technicianId: inspections.technicianId,
      })
      .from(inspections)
      .where(eq(inspections.id, inspectionId));

    if (!inspection) {
      throw new NotFoundException(`Przegląd ${inspectionId} nie istnieje`);
    }
    return inspection;
  }

  private async assertCanReadInspection(inspectionId: string, actor: PhotoActor): Promise<void> {
    const inspection = await this.getInspectionOrThrow(inspectionId);
    if (hasRole(actor.role, ROLES.ADMIN)) return;
    if (hasRole(actor.role, ROLES.TECHNICIAN) && inspection.technicianId === actor.userId) return;

    const [currentUser] = await this.db
      .select({
        apartmentId: user.apartmentId,
        buildingId: apartments.buildingId,
      })
      .from(user)
      .leftJoin(apartments, eq(apartments.id, user.apartmentId))
      .where(eq(user.id, actor.userId));

    if (currentUser?.apartmentId && currentUser.buildingId) {
      if (inspection.apartmentId === currentUser.apartmentId) return;
      if (inspection.apartmentId === null && inspection.buildingId === currentUser.buildingId) {
        return;
      }
    }

    throw new ForbiddenException('Brak dostępu do zdjęć tego przeglądu');
  }

  private async getResidentBuildingId(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ buildingId: apartments.buildingId })
      .from(user)
      .innerJoin(apartments, eq(apartments.id, user.apartmentId))
      .where(eq(user.id, userId));

    return row?.buildingId ?? null;
  }
}
