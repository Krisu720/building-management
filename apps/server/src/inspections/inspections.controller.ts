import {
  CompleteInspectionSchema,
  CreateInspectionSchema,
  ErrorResponseSchema,
  InspectionDetailSchema,
  InspectionHistoryItemSchema,
  InspectionIdSchema,
  InspectionListItemSchema,
  InspectionSchema,
  InspectionStatusSchema,
  ListInspectionsQuerySchema,
  ROLES,
  UpdateInspectionSchema,
  type CompleteInspection,
  type CreateInspection,
  type ListInspectionsQuery,
  type UpdateInspection,
} from '@building-management/contracts';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles, Session, UserHasPermission, type UserSession } from '@thallesp/nestjs-better-auth';
import { InspectionsService } from './inspections.service.js';

const inspectionIdParam = { schema: InspectionIdSchema };
const badRequest = { description: 'Niepoprawne dane wejściowe', standardSchema: ErrorResponseSchema };
const notFound = { description: 'Przegląd nie istnieje', standardSchema: ErrorResponseSchema };

@ApiTags('inspections')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Brak sesji' })
@ApiForbiddenResponse({ description: 'Brak uprawnień' })
@Controller('inspections')
export class InspectionsController {
  constructor(private readonly inspectionsService: InspectionsService) {}

  @Get()
  @Roles([ROLES.ADMIN])
  @ApiQuery({
    name: 'timing',
    required: false,
    description: 'Filtr terminu przeglądów: przeterminowane lub nadchodzące (7 dni)',
    schema: { type: 'string', enum: ['overdue', 'upcoming'] },
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filtr po statusie przeglądu',
    schema: { type: 'string', enum: [...InspectionStatusSchema.options] },
  })
  @ApiQuery({
    name: 'buildingId',
    required: false,
    description: 'Filtr po budynku (uuid)',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ standardSchema: InspectionListItemSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  findAll(@Query({ schema: ListInspectionsQuerySchema }) query: ListInspectionsQuery) {
    return this.inspectionsService.findAll(query);
  }

  @Get('mine')
  @UserHasPermission({ permission: { inspection: ['read'] } })
  @ApiOkResponse({ standardSchema: InspectionListItemSchema, isArray: true })
  findMine(@Session() session: UserSession) {
    return this.inspectionsService.findMine(session.user.id);
  }

  @Get(':id')
  @UserHasPermission({ permission: { inspection: ['read'] } })
  @ApiOkResponse({ standardSchema: InspectionDetailSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  findOne(@Param('id', inspectionIdParam) id: string, @Session() session: UserSession) {
    return this.inspectionsService.findOne(id, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Get(':id/history')
  @UserHasPermission({ permission: { inspection: ['read'] } })
  @ApiOkResponse({ standardSchema: InspectionHistoryItemSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  getHistory(@Param('id', inspectionIdParam) id: string, @Session() session: UserSession) {
    return this.inspectionsService.getHistory(id, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Post()
  @UserHasPermission({ permission: { inspection: ['create'] } })
  @ApiCreatedResponse({ standardSchema: InspectionSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  create(@Body({ schema: CreateInspectionSchema }) body: CreateInspection, @Session() session: UserSession) {
    return this.inspectionsService.create(body, session.user.id);
  }

  @Patch(':id')
  @Roles([ROLES.ADMIN])
  @ApiOkResponse({ standardSchema: InspectionListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  update(
    @Param('id', inspectionIdParam) id: string,
    @Body({ schema: UpdateInspectionSchema }) body: UpdateInspection,
    @Session() session: UserSession,
  ) {
    return this.inspectionsService.update(id, body, session.user.id);
  }

  @Patch(':id/complete')
  @UserHasPermission({ permission: { inspection: ['update'] } })
  @ApiOkResponse({ standardSchema: InspectionListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  complete(
    @Param('id', inspectionIdParam) id: string,
    @Body({ schema: CompleteInspectionSchema }) body: CompleteInspection,
    @Session() session: UserSession,
  ) {
    return this.inspectionsService.complete(id, body, {
      userId: session.user.id,
      role: session.user.role,
    });
  }
}
