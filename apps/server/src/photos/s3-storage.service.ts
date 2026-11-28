import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { mimeTypeFromKey, type DetectedImageFormat } from './image-validation.util.js';

export const S3_CLIENT = Symbol('S3_CLIENT');
export const S3_BUCKET = Symbol('S3_BUCKET');

interface AwsErrorLike {
  name?: string;
  Code?: string;
  $metadata?: {
    httpStatusCode?: number;
  };
}

function getAwsErrorMeta(error: unknown): { name?: string; statusCode?: number } {
  if (!error || typeof error !== 'object') return {};
  const err = error as AwsErrorLike;
  return {
    name: err.name ?? err.Code,
    statusCode: err.$metadata?.httpStatusCode,
  };
}

function isNotFoundError(error: unknown): boolean {
  const { name, statusCode } = getAwsErrorMeta(error);
  return (
    statusCode === 404 ||
    name === 'NotFound' ||
    name === 'NoSuchKey' ||
    name === 'NoSuchBucket'
  );
}

function isBucketAlreadyExistsError(error: unknown): boolean {
  const { name, statusCode } = getAwsErrorMeta(error);
  return (
    statusCode === 409 ||
    name === 'BucketAlreadyOwnedByYou' ||
    name === 'BucketAlreadyExists'
  );
}

@Injectable()
export class S3StorageService implements OnModuleDestroy {
  private bucketReadyPromise: Promise<void> | null = null;

  constructor(
    @Inject(S3_CLIENT) private readonly client: S3Client,
    @Inject(S3_BUCKET) private readonly bucket: string,
  ) {}

  onModuleDestroy(): void {
    this.client.destroy();
  }

  ensureBucketExists(): Promise<void> {
    if (!this.bucketReadyPromise) {
      this.bucketReadyPromise = this.initBucket().catch((error: unknown) => {
        this.bucketReadyPromise = null;
        throw error;
      });
    }
    return this.bucketReadyPromise;
  }

  async upload(
    key: string,
    body: Buffer,
    contentType: DetectedImageFormat['mimeType'],
  ): Promise<void> {
    await this.ensureBucketExists();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async download(
    key: string,
  ): Promise<{ buffer: Buffer; mimeType: DetectedImageFormat['mimeType'] }> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      if (!response.Body) {
        throw new NotFoundException('Plik zdjęcia nie istnieje.');
      }
      const bytes = await response.Body.transformToByteArray();
      const contentType = response.ContentType;
      const mimeType: DetectedImageFormat['mimeType'] =
        contentType === 'image/jpeg' || contentType === 'image/png' || contentType === 'image/webp'
          ? contentType
          : mimeTypeFromKey(key);
      return { buffer: Buffer.from(bytes), mimeType };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (isNotFoundError(error)) {
        throw new NotFoundException('Plik zdjęcia nie istnieje.');
      }
      throw error;
    }
  }

  async getSize(key: string): Promise<number> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return response.ContentLength ?? 0;
    } catch (error) {
      if (isNotFoundError(error)) {
        return 0;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch (error) {
      if (!isNotFoundError(error)) {
        throw error;
      }
    }
  }

  private async initBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!isNotFoundError(error)) {
        throw error;
      }
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (createError) {
        if (!isBucketAlreadyExistsError(createError)) {
          throw createError;
        }
      }
    }
  }
}
