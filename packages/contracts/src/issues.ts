import { issues, issueStatus } from '@building-management/db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { IssuePhotoSchema } from './photos.js';

const MAX_PG_INT = 2_147_483_647;

export const ISSUE_LIMITS = {
  title: 120,
  // 1200 znaków opisu
  description: 1200,
} as const;

export function formatIssueNumber(number: number): string {
  return `#${number}`;
}

export function parseIssueNumber(input: string): number | null {
  const match = /^#?(\d+)$/.exec(input.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_PG_INT ? value : null;
}

export const IssueIdSchema = z.uuid();

export const IssueReporterLocationSchema = z.object({
  location: z.object({
    building: z.object({ id: z.uuid(), name: z.string(), address: z.string() }),
    apartment: z.object({ id: z.uuid(), number: z.string(), buildingId: z.uuid() }),
  }).nullable(),
}).meta({ id: 'IssueReporterLocation' });

export const IssueStatusSchema = z.enum(issueStatus.enumValues).meta({ id: 'IssueStatus' });

const IssueUserRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
});

const IssueBuildingRefSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  address: z.string(),
});

export const IssueSchema = createSelectSchema(issues, {
  status: IssueStatusSchema,
  number: z.number().int().min(1).max(MAX_PG_INT),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).meta({ id: 'Issue' });

export const CreateIssueSchema = z
  .object({
    title: z.string().trim().min(1).max(ISSUE_LIMITS.title),
    description: z.string().trim().min(1).max(ISSUE_LIMITS.description),
    buildingId: z.uuid(),
    apartmentId: z.uuid().nullable().optional(),
  })
  .meta({ id: 'CreateIssue' });

export const ListIssuesQuerySchema = z
  .object({
    number: z
      .string()
      .trim()
      .transform((value, ctx) => {
        const parsed = parseIssueNumber(value);
        if (parsed === null) {
          ctx.addIssue({
            code: 'custom',
            message: 'Niepoprawny numer zgłoszenia (oczekiwano np. #1001 lub 1001)',
          });
          return z.NEVER;
        }
        return parsed;
      })
      .optional(),
    buildingId: z.uuid().optional(),
    status: IssueStatusSchema.optional(),
  })
  .meta({ id: 'ListIssuesQuery' });

export const ListCommonIssuesQuerySchema = z
  .object({
    buildingId: z.uuid().optional(),
  })
  .meta({ id: 'ListCommonIssuesQuery' });

export const AssignIssueTechnicianSchema = z
  .object({
    technicianId: z.string().trim().min(1).nullable(),
  })
  .meta({ id: 'AssignIssueTechnician' });

export const UpdateIssueStatusSchema = z
  .object({
    status: z.enum(['in_progress', 'resolved', 'rejected']),
  })
  .meta({ id: 'UpdateIssueStatus' });

export const IssueListItemSchema = IssueSchema.extend({
  canCancel: z.boolean(),
  building: IssueBuildingRefSchema,
  apartment: z.object({ id: z.uuid(), number: z.string() }).nullable(),
  reporter: IssueUserRefSchema.nullable(),
  technician: IssueUserRefSchema.nullable(),
  photos: z.array(IssuePhotoSchema),
}).meta({ id: 'IssueListItem' });

export const CommonIssueListItemSchema = z
  .object({
    id: z.uuid(),
    number: z.number().int().min(1).max(MAX_PG_INT),
    title: z.string(),
    description: z.string(),
    status: IssueStatusSchema,
    building: IssueBuildingRefSchema,
    photos: z.array(IssuePhotoSchema),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'CommonIssueListItem' });

export const IssueHistoryItemSchema = z
  .object({
    id: z.uuid(),
    issueId: z.uuid(),
    status: IssueStatusSchema,
    changedAt: z.iso.datetime(),
    changedBy: IssueUserRefSchema.nullable(),
  })
  .meta({ id: 'IssueHistoryItem' });

export const IssueDetailSchema = IssueListItemSchema.extend({
  history: z.array(IssueHistoryItemSchema),
}).meta({ id: 'IssueDetail' });

export type IssueStatus = z.infer<typeof IssueStatusSchema>;
export type Issue = z.infer<typeof IssueSchema>;
export type CreateIssue = z.infer<typeof CreateIssueSchema>;
export type ListIssuesQuery = z.infer<typeof ListIssuesQuerySchema>;
export type ListCommonIssuesQuery = z.infer<typeof ListCommonIssuesQuerySchema>;
export type AssignIssueTechnician = z.infer<typeof AssignIssueTechnicianSchema>;
export type UpdateIssueStatus = z.infer<typeof UpdateIssueStatusSchema>;
export type IssueListItem = z.infer<typeof IssueListItemSchema>;
export type CommonIssueListItem = z.infer<typeof CommonIssueListItemSchema>;
export type IssueHistoryItem = z.infer<typeof IssueHistoryItemSchema>;
export type IssueDetail = z.infer<typeof IssueDetailSchema>;
