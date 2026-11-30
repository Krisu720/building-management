import {
  AssignIssueTechnicianSchema,
  CommonIssueListItemSchema,
  CreateIssueSchema,
  ErrorResponseSchema,
  IssueDetailSchema,
  IssueHistoryItemSchema,
  IssueIdSchema,
  IssueListItemSchema,
  IssueReporterLocationSchema,
  IssueSchema,
  IssueStatusSchema,
  ListCommonIssuesQuerySchema,
  ListIssuesQuerySchema,
  ROLES,
  UpdateIssueStatusSchema,
  type AssignIssueTechnician,
  type CreateIssue,
  type ListCommonIssuesQuery,
  type ListIssuesQuery,
  type UpdateIssueStatus,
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
import { IssuesService } from './issues.service.js';

const issueIdParam = { schema: IssueIdSchema };
const badRequest = { description: 'Niepoprawne dane wejściowe', standardSchema: ErrorResponseSchema };
const notFound = { description: 'Zgłoszenie nie istnieje', standardSchema: ErrorResponseSchema };

@ApiTags('issues')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'Brak sesji' })
@ApiForbiddenResponse({ description: 'Brak uprawnień' })
@Controller('issues')
export class IssuesController {
  constructor(private readonly issuesService: IssuesService) {}

  @Get()
  @Roles([ROLES.ADMIN])
  @ApiQuery({
    name: 'number',
    required: false,
    description: 'Filtr po numerze zgłoszenia (np. 1001 lub #1001)',
    schema: { type: 'string', pattern: '^#?\\d+$' },
  })
  @ApiQuery({
    name: 'buildingId',
    required: false,
    description: 'Filtr po budynku (uuid)',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'Filtr po statusie zgłoszenia',
    schema: { type: 'string', enum: [...IssueStatusSchema.options] },
  })
  @ApiOkResponse({ standardSchema: IssueListItemSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  findAll(@Query({ schema: ListIssuesQuerySchema }) query: ListIssuesQuery) {
    return this.issuesService.findAll(query);
  }

  @Get('mine')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @ApiOkResponse({ standardSchema: IssueListItemSchema, isArray: true })
  findMine(@Session() session: UserSession) {
    return this.issuesService.findByReporter(session.user.id);
  }

  @Get('assigned')
  @Roles([ROLES.TECHNICIAN])
  @ApiOkResponse({ standardSchema: IssueListItemSchema, isArray: true })
  findAssigned(@Session() session: UserSession) {
    return this.issuesService.findByTechnician(session.user.id);
  }

  @Get('common')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @ApiQuery({
    name: 'buildingId',
    required: false,
    description: 'Opcjonalny identyfikator budynku (domyślnie budynek przypisany do mieszkańca)',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ standardSchema: CommonIssueListItemSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  findCommon(
    @Query({ schema: ListCommonIssuesQuerySchema }) query: ListCommonIssuesQuery,
    @Session() session: UserSession,
  ) {
    return this.issuesService.findCommon(session.user.id, query);
  }

  @Get('reporter-location')
  @UserHasPermission({ permission: { issue: ['create'] } })
  @ApiOkResponse({ standardSchema: IssueReporterLocationSchema })
  async getReporterLocation(@Session() session: UserSession) {
    return { location: await this.issuesService.getReporterLocation(session.user.id) };
  }

  @Get(':id')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @ApiOkResponse({ standardSchema: IssueDetailSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  findOne(@Param('id', issueIdParam) id: string, @Session() session: UserSession) {
    return this.issuesService.findOne(id, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Get(':id/history')
  @UserHasPermission({ permission: { issue: ['read'] } })
  @ApiOkResponse({ standardSchema: IssueHistoryItemSchema, isArray: true })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  getHistory(@Param('id', issueIdParam) id: string, @Session() session: UserSession) {
    return this.issuesService.getHistory(id, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Post()
  @UserHasPermission({ permission: { issue: ['create'] } })
  @ApiCreatedResponse({ standardSchema: IssueSchema })
  @ApiBadRequestResponse(badRequest)
  create(@Body({ schema: CreateIssueSchema }) body: CreateIssue, @Session() session: UserSession) {
    return this.issuesService.create(body, { userId: session.user.id, role: session.user.role });
  }

  @Patch(':id/assign')
  @Roles([ROLES.ADMIN])
  @ApiOkResponse({ standardSchema: IssueListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  assignTechnician(
    @Param('id', issueIdParam) id: string,
    @Body({ schema: AssignIssueTechnicianSchema }) body: AssignIssueTechnician,
  ) {
    return this.issuesService.assignTechnician(id, body.technicianId);
  }

  @Patch(':id/status')
  @UserHasPermission({ permission: { issue: ['update'] } })
  @ApiOkResponse({ standardSchema: IssueListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  updateStatus(
    @Param('id', issueIdParam) id: string,
    @Body({ schema: UpdateIssueStatusSchema }) body: UpdateIssueStatus,
    @Session() session: UserSession,
  ) {
    return this.issuesService.updateStatus(id, body, {
      userId: session.user.id,
      role: session.user.role,
    });
  }

  @Patch(':id/cancel')
  @UserHasPermission({ permission: { issue: ['create'] } })
  @ApiOkResponse({ standardSchema: IssueListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  cancel(@Param('id', issueIdParam) id: string, @Session() session: UserSession) {
    return this.issuesService.cancel(id, session.user.id);
  }

  @Patch(':id/reopen')
  @UserHasPermission({ permission: { issue: ['create'] } })
  @ApiOkResponse({ standardSchema: IssueListItemSchema })
  @ApiBadRequestResponse(badRequest)
  @ApiNotFoundResponse(notFound)
  reopen(@Param('id', issueIdParam) id: string, @Session() session: UserSession) {
    return this.issuesService.reopen(id, session.user.id);
  }
}
