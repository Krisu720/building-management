import { inspections, inspectionStatus, inspectionType } from '@building-management/db/schema';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';

export const INSPECTION_LIMITS = {
  typeLabel: 120,
  result: 2000,
} as const;

export const UPCOMING_INSPECTION_DAYS = 7;

export const InspectionIdSchema = z.uuid();

export const InspectionTypeSchema = z.enum(inspectionType.enumValues).meta({ id: 'InspectionType' });

export const InspectionStatusSchema = z
  .enum(inspectionStatus.enumValues)
  .meta({ id: 'InspectionStatus' });

export const InspectionScheduleStateSchema = z
  .enum(['overdue', 'upcoming'])
  .nullable()
  .meta({ id: 'InspectionScheduleState' });

export const InspectionSchema = createSelectSchema(inspections, {
  type: InspectionTypeSchema,
  status: InspectionStatusSchema,
  scheduledAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).meta({ id: 'Inspection' });

export const CreateInspectionSchema = z
  .object({
    scope: z.enum(['building', 'apartment']),
    type: InspectionTypeSchema,
    typeLabel: z.string().trim().min(1).max(INSPECTION_LIMITS.typeLabel).nullable().optional(),
    buildingId: z.uuid(),
    apartmentIds: z.array(z.uuid()).optional(),
    technicianId: z.string().trim().min(1).nullable().optional(),
    scheduledAt: z.iso.datetime(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'other' && !data.typeLabel) {
      ctx.addIssue({
        code: 'custom',
        path: ['typeLabel'],
        message: 'Wpisz rodzaj przeglądu.',
      });
    }
    const scheduledMs = Date.parse(data.scheduledAt);
    if (!Number.isFinite(scheduledMs) || scheduledMs <= Date.now()) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduledAt'],
        message: 'Wybierz termin w przyszłości.',
      });
    }
    if (data.scope === 'apartment') {
      const ids = data.apartmentIds ?? [];
      if (ids.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['apartmentIds'],
          message: 'Wybierz co najmniej jedno mieszkanie w tym budynku.',
        });
      } else if (new Set(ids).size !== ids.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['apartmentIds'],
          message: 'Każde mieszkanie możesz wybrać tylko raz.',
        });
      }
    }
  })
  .meta({ id: 'CreateInspection' });

export const ListInspectionsQuerySchema = z
  .object({
    timing: z.enum(['overdue', 'upcoming']).optional(),
    status: InspectionStatusSchema.optional(),
    buildingId: z.uuid().optional(),
  })
  .meta({ id: 'ListInspectionsQuery' });

export const CompleteInspectionSchema = z
  .object({
    result: z
      .string()
      .trim()
      .min(1, 'Wpisz wynik przeglądu.')
      .max(INSPECTION_LIMITS.result, `Wynik przeglądu może mieć maksymalnie ${INSPECTION_LIMITS.result} znaków.`),
  })
  .meta({ id: 'CompleteInspection' });

export const UpdateInspectionSchema = z
  .object({
    scheduledAt: z.iso.datetime().optional(),
    technicianId: z.string().trim().min(1).nullable().optional(),
    status: InspectionStatusSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.scheduledAt === undefined &&
      data.technicianId === undefined &&
      data.status === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Podaj co najmniej jedno pole do aktualizacji.',
      });
    }
  })
  .meta({ id: 'UpdateInspection' });

export const InspectionListItemSchema = InspectionSchema.extend({
  building: z.object({ id: z.uuid(), name: z.string(), address: z.string() }),
  apartment: z.object({ id: z.uuid(), number: z.string() }).nullable(),
  technician: z.object({ id: z.string(), name: z.string(), email: z.string() }).nullable(),
  scheduleState: InspectionScheduleStateSchema,
}).meta({ id: 'InspectionListItem' });

export const InspectionHistoryItemSchema = z
  .object({
    id: z.uuid(),
    inspectionId: z.uuid(),
    status: InspectionStatusSchema,
    scheduledAt: z.iso.datetime(),
    changedAt: z.iso.datetime(),
    changedBy: z.object({ id: z.string(), name: z.string(), email: z.string() }).nullable(),
  })
  .meta({ id: 'InspectionHistoryItem' });

export const InspectionDetailSchema = InspectionListItemSchema.extend({
  history: z.array(InspectionHistoryItemSchema),
}).meta({ id: 'InspectionDetail' });

export type InspectionType = z.infer<typeof InspectionTypeSchema>;
export type InspectionStatus = z.infer<typeof InspectionStatusSchema>;
export type InspectionScheduleState = z.infer<typeof InspectionScheduleStateSchema>;
export type Inspection = z.infer<typeof InspectionSchema>;
export type CreateInspection = z.infer<typeof CreateInspectionSchema>;
export type ListInspectionsQuery = z.infer<typeof ListInspectionsQuerySchema>;
export type CompleteInspection = z.infer<typeof CompleteInspectionSchema>;
export type UpdateInspection = z.infer<typeof UpdateInspectionSchema>;
export type InspectionListItem = z.infer<typeof InspectionListItemSchema>;
export type InspectionHistoryItem = z.infer<typeof InspectionHistoryItemSchema>;
export type InspectionDetail = z.infer<typeof InspectionDetailSchema>;
