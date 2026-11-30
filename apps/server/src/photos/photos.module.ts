import { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ENV } from '../env.js';
import { PhotosController } from './photos.controller.js';
import { PhotosService } from './photos.service.js';
import { S3_BUCKET, S3_CLIENT, S3StorageService } from './s3-storage.service.js';

@Module({
  controllers: [PhotosController],
  providers: [
    {
      provide: S3_CLIENT,
      useFactory: () =>
        new S3Client({
          region: ENV.S3_REGION,
          ...(ENV.S3_ENDPOINT ? { endpoint: ENV.S3_ENDPOINT } : {}),
          forcePathStyle: ENV.S3_FORCE_PATH_STYLE,
          credentials: {
            accessKeyId: ENV.S3_ACCESS_KEY_ID,
            secretAccessKey: ENV.S3_SECRET_ACCESS_KEY,
          },
        }),
    },
    {
      provide: S3_BUCKET,
      useFactory: () => ENV.S3_BUCKET,
    },
    S3StorageService,
    PhotosService,
  ],
  exports: [PhotosService, S3StorageService],
})
export class PhotosModule {}
