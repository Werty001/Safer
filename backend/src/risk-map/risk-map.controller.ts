import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { RequirePermission } from '../auth/auth.guard';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import {
  AssessmentsQuery,
  CreateAssessmentControlDto,
  CreateAssessmentDto,
  CreateRiskProfileDto,
  ProfileHazardDto,
  RiskMapQuery,
  UpdateAssessmentControlDto,
  UpdateAssessmentDto,
  UpdateRiskProfileDto,
} from './risk-map.dto';
import { RiskMapService } from './risk-map.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class RiskMapController {
  constructor(private readonly risks: RiskMapService) {}

  @Post('companies/:id/risk-profiles')
  @RequirePermission('risks.manage')
  createProfile(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateRiskProfileDto) {
    return this.risks.createProfile(ctx, id, dto);
  }

  @Get('risk-profiles/:id')
  @RequirePermission('risks.view')
  profile(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.risks.profile(ctx, id);
  }

  @Patch('risk-profiles/:id')
  @RequirePermission('risks.manage')
  updateProfile(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateRiskProfileDto) {
    return this.risks.updateProfile(ctx, id, dto);
  }

  @Post('risk-profiles/:id/hazards')
  @RequirePermission('risks.manage')
  addProfileHazard(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: ProfileHazardDto) {
    return this.risks.addProfileHazard(ctx, id, dto);
  }

  @Get('companies/:id/risk-assessments')
  @RequirePermission('risks.view')
  list(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: AssessmentsQuery) {
    return this.risks.listAssessments(ctx, id, q);
  }

  @Post('companies/:id/risk-assessments')
  @RequirePermission('risks.manage')
  create(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateAssessmentDto) {
    return this.risks.createAssessment(ctx, id, dto);
  }

  @Get('risk-assessments/:id')
  @RequirePermission('risks.view')
  get(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.risks.assessment(ctx, id);
  }

  @Patch('risk-assessments/:id')
  @RequirePermission('risks.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateAssessmentDto) {
    return this.risks.updateAssessment(ctx, id, dto);
  }

  @Post('risk-assessments/:id/approve')
  @RequirePermission('risks.manage')
  approve(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.risks.approve(ctx, id);
  }

  @Post('risk-assessments/:id/controls')
  @RequirePermission('risks.manage')
  addControl(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateAssessmentControlDto) {
    return this.risks.addControl(ctx, id, dto);
  }

  @Patch('controls/:id')
  @RequirePermission('risks.manage')
  updateControl(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateAssessmentControlDto) {
    return this.risks.updateControl(ctx, id, dto);
  }

  @Get('companies/:id/risk-map')
  @RequirePermission('risks.view')
  map(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: RiskMapQuery) {
    return this.risks.map(ctx, id, q);
  }

  @Get('companies/:id/risk-map/places')
  @RequirePermission('risks.view')
  places(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.risks.places(ctx, id);
  }
}
