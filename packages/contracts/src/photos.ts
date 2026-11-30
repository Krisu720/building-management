import { z } from 'zod';

export const PHOTO_LIMITS = {
  maxFiles: 5,
  maxTotalBytes: 10 * 1024 * 1024,
} as const;

export const PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const PhotoIdSchema = z.uuid();

export const PhotoSchema = z
  .object({
    id: z.uuid(),
    issueId: z.uuid().nullable(),
    inspectionId: z.uuid().nullable(),
    url: z.string(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Photo' });

export const IssuePhotoSchema = z
  .object({
    id: z.uuid(),
    issueId: z.uuid(),
    url: z.string(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'IssuePhoto' });

export type Photo = z.infer<typeof PhotoSchema>;
export type IssuePhoto = z.infer<typeof IssuePhotoSchema>;
