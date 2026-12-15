import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthStubGuard, RequirePermission } from '../permission.guard';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import {
  ArchivedQuery,
  CloseFieldWorkDto,
  CreateAreaDto,
  CreateCompanyDto,
  CreateFieldWorkDto,
  CreateSiteDto,
  FieldWorkQuery,
  UpdateCompanyDto,
  UpdateFieldWorkDto,
  UpdateSiteDto,
} from './dto';
import { OrganisationService } from './organisation.service';

/** A malformed id is "not found", never a validation error: it must not reveal what exists. */
const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
@UseGuards(AuthStubGuard)
export class OrganisationController {
  constructor(private readonly org: OrganisationService) {}

  @Get('companies')
  @RequirePermission('org.view')
  listCompanies(@Ctx() ctx: RequestContext, @Query() q: ArchivedQuery) {
    return this.org.listCompanies(ctx, q.include_archived === true);
  }

  @Post('companies')
  @RequirePermission('org.manage')
  async createCompany(@Ctx() ctx: RequestContext, @Body() dto: CreateCompanyDto) {
    if (!(await this.org.canCreateCompany(ctx))) throw new ForbiddenException();
    return this.org.createCompany(ctx, dto);
  }

  @Get('companies/:id')
  @RequirePermission('org.view')
  getCompany(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.org.getCompany(ctx, id);
  }

  @Patch('companies/:id')
  @RequirePermission('org.manage')
  updateCompany(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateCompanyDto) {
    return this.org.updateCompany(ctx, id, dto);
  }

  @Get('companies/:id/sites')
  @RequirePermission('org.view')
  listSites(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: ArchivedQuery) {
    return this.org.listSites(ctx, id, q.include_archived === true);
  }

  @Post('companies/:id/sites')
  @RequirePermission('org.manage')
  createSite(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateSiteDto) {
    return this.org.createSite(ctx, id, dto);
  }

  @Get('sites/:id')
  @RequirePermission('org.view')
  getSite(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.org.getSite(ctx, id);
  }

  @Patch('sites/:id')
  @RequirePermission('org.manage')
  updateSite(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateSiteDto) {
    return this.org.updateSite(ctx, id, dto);
  }

  /** Archives the site (soft delete). */
  @Delete('sites/:id')
  @HttpCode(204)
  @RequirePermission('org.manage')
  async archiveSite(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    await this.org.archiveSite(ctx, id);
  }

  @Get('sites/:id/areas')
  @RequirePermission('org.view')
  listAreas(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: ArchivedQuery) {
    return this.org.listAreas(ctx, id, q.include_archived === true);
  }

  @Post('sites/:id/areas')
  @RequirePermission('org.manage')
  createArea(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateAreaDto) {
    return this.org.createArea(ctx, id, dto);
  }

  @Get('companies/:id/field-works')
  @RequirePermission('org.view')
  listFieldWorks(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: FieldWorkQuery) {
    return this.org.listFieldWorks(ctx, id, q);
  }

  @Post('companies/:id/field-works')
  @RequirePermission('org.manage')
  createFieldWork(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateFieldWorkDto) {
    return this.org.createFieldWork(ctx, id, dto);
  }

  @Get('field-works/:id')
  @RequirePermission('org.view')
  getFieldWork(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.org.getFieldWork(ctx, id);
  }

  @Patch('field-works/:id')
  @RequirePermission('org.manage')
  updateFieldWork(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateFieldWorkDto) {
    return this.org.updateFieldWork(ctx, id, dto);
  }

  @Post('field-works/:id/close')
  @HttpCode(200)
  @RequirePermission('org.manage')
  closeFieldWork(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CloseFieldWorkDto) {
    return this.org.closeFieldWork(ctx, id, dto);
  }
}
