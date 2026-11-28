import {
  ErrorResponseSchema,
  IssueIdSchema,
  IssuePhotoSchema,
  PHOTO_LIMITS,
  PhotoIdSchema,
} from '@building-management/contracts';
import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Session, UserHasPermission, type UserSession } from '@thallesp/nestjs-better-auth';
import type { UploadedImageFile } from './image-validation.util.js';
import { PhotosService } from './photos.service.js';

const issueIdParam = { schema: IssueIdSchema };
const photoIdParam = { schema: PhotoIdSchema };
const badRequest = { description: 'Niepoprawne dane wejściowe', standardSchema: ErrorResponseSchema };
const notFound = { description: 'Zdjęcie lub zgłoszenie nie istnieje', standardSchema: ErrorResponseSchema };

@ApiTags('photos')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Brak sesji' })
@ApiForbiddenResponse({ description: 'Brak uprawnień' })
@Controller('photos')
export class PhotosController {
  constructor(private readonly photosService: PhotosService) {}

  @Get('issues/:issueId')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @ApiOkResponse({ standardSchema: IssuePhotoSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  findByIssue(@Param('issueId', issueIdParam) issueId: string, @Session() session: UserSession) {
    return this.photosService.findByIssue(issueId, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Post('issues/:issueId')
  @UserHasPermission({ permission: { issue: ['create'] } })
  @UseInterceptors(
    FilesInterceptor('photos', PHOTO_LIMITS.maxFiles, {
      limits: {
        files: PHOTO_LIMITS.maxFiles,
        fileSize: PHOTO_LIMITS.maxTotalBytes,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['photos'],
      properties: {
        photos: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
          maxItems: PHOTO_LIMITS.maxFiles,
        },
      },
    },
  })
  @ApiCreatedResponse({ standardSchema: IssuePhotoSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  uploadForIssue(
    @Param('issueId', issueIdParam) issueId: string,
    @UploadedFiles() files: UploadedImageFile[] | undefined,
    @Session() session: UserSession,
  ) {
    return this.photosService.uploadForIssue(issueId, files ?? [], {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Get(':photoId')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @Header('Cache-Control', 'private, max-age=3600')
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({
    description: 'Plik zdjęcia',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  async download(@Param('photoId', photoIdParam) photoId: string, @Session() session: UserSession) {
    const { buffer, mimeType } = await this.photosService.getFile(photoId, {
      userId: session.user.id,
      role: session.user.role,
    });
    return new StreamableFile(buffer, { type: mimeType });
  }

  @Delete(':photoId')
  @UserHasPermission({ permission: { issue: ['create'] } })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  remove(@Param('photoId', photoIdParam) photoId: string, @Session() session: UserSession) {
    return this.photosService.remove(photoId, {
      userId: session.user.id,
      role: session.user.role,
    });
  }
}
