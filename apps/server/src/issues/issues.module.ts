import { Module } from '@nestjs/common';
import { PhotosModule } from '../photos/photos.module.js';
import { IssuesController } from './issues.controller.js';
import { IssuesService } from './issues.service.js';

@Module({
  imports: [PhotosModule],
  controllers: [IssuesController],
  providers: [IssuesService],
})
export class IssuesModule {}
