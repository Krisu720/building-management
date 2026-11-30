import { extname } from 'node:path';
import { BadRequestException } from '@nestjs/common';

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface DetectedImageFormat {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: '.jpg' | '.png' | '.webp';
}

export function detectImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: '.webp' };
  }
  return null;
}

export function mimeTypeFromKey(key: string): DetectedImageFormat['mimeType'] {
  switch (extname(key).toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    default:
      return 'image/jpeg';
  }
}

export function validateImageFile(file: UploadedImageFile): DetectedImageFormat {
  if (!file.buffer || file.buffer.length === 0) {
    throw new BadRequestException('Przesłany plik jest pusty.');
  }
  const detected = detectImageFormat(file.buffer);
  if (!detected) {
    throw new BadRequestException('Dozwolone są wyłącznie zdjęcia w formatach JPG, PNG i WEBP.');
  }
  return detected;
}
