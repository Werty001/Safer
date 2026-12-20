import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard } from '../accounts/accounts.controller';
import { RequirePermission } from '../auth/auth.guard';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { ApplyPackDto, ControlDto, CreateHazardDto, LibraryHazardsQuery, UpdateControlDto, UpdateHazardDto } from './library.dto';
import { LibraryService } from './library.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('library/industries')
  industries() {
    return this.library.industries();
  }

  @Get('library/categories')
  categories() {
    return this.library.categories();
  }

  @Get('library/hazards')
  hazards(@Query() q: LibraryHazardsQuery) {
    return this.library.hazards(q.category, q.q);
  }

  @Get('library/hazards/:id')
  hazard(@Param('id', uuid()) id: string) {
    return this.library.hazard(id);
  }

  @Get('library/packs/:industry')
  pack(@Param('industry') industry: string) {
    return this.library.pack(industry);
  }

  @Post('library/hazards')
  @UseGuards(PlatformAdminGuard)
  createHazard(@Body() dto: CreateHazardDto) {
    return this.library.createHazard(dto);
  }

  @Patch('library/hazards/:id')
  @UseGuards(PlatformAdminGuard)
  updateHazard(@Param('id', uuid()) id: string, @Body() dto: UpdateHazardDto) {
    return this.library.updateHazard(id, dto);
  }

  @Post('library/hazards/:id/controls')
  @UseGuards(PlatformAdminGuard)
  addControl(@Param('id', uuid()) id: string, @Body() dto: ControlDto) {
    return this.library.addControl(id, dto);
  }

  @Patch('library/controls/:id')
  @UseGuards(PlatformAdminGuard)
  updateControl(@Param('id', uuid()) id: string, @Body() dto: UpdateControlDto) {
    return this.library.updateControl(id, dto);
  }

  @Get('companies/:id/hazards')
  @RequirePermission('risks.view')
  companyHazards(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.library.companyHazards(ctx, id);
  }

  @Get('companies/:id/risk-profiles')
  @RequirePermission('risks.view')
  riskProfiles(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.library.companyRiskProfiles(ctx, id);
  }

  @Post('companies/:id/apply-pack')
  @RequirePermission('risks.manage')
  applyPack(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: ApplyPackDto) {
    return this.library.applyPack(ctx, id, dto);
  }

  @Get('companies/:id/hazards/:hazardId/library-update')
  @RequirePermission('risks.view')
  updateDiff(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Param('hazardId', uuid()) hazardId: string) {
    return this.library.updateDiff(ctx, id, hazardId);
  }

  @Post('companies/:id/hazards/:hazardId/accept-library-update')
  @RequirePermission('risks.manage')
  acceptUpdate(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Param('hazardId', uuid()) hazardId: string) {
    return this.library.acceptUpdate(ctx, id, hazardId);
  }
}
