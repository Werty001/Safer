import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/auth.guard';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { CreateRiskMethodDto, ScoreDto, SetCompanyMethodDto, UpdateRiskMethodDto } from './risk-methods.dto';
import { RiskMethodsService } from './risk-methods.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class RiskMethodsController {
  constructor(private readonly methods: RiskMethodsService) {}

  @Get('risk-methods')
  @RequirePermission('risks.view')
  list(@Ctx() ctx: RequestContext) {
    return this.methods.list(ctx);
  }

  @Post('companies/:id/risk-methods')
  @RequirePermission('risks.manage')
  create(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateRiskMethodDto) {
    if (ctx.companyId !== id) throw new NotFoundException();
    return this.methods.create(ctx, dto);
  }

  @Patch('risk-methods/:id')
  @RequirePermission('risks.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateRiskMethodDto) {
    return this.methods.update(ctx, id, dto);
  }

  @Put('companies/:id/risk-method')
  @RequirePermission('risks.manage')
  setMethod(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: SetCompanyMethodDto) {
    return this.methods.setCompanyMethod(ctx, id, dto.risk_method_id);
  }

  @Post('risk-methods/:id/score')
  @RequirePermission('risks.view')
  score(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: ScoreDto) {
    return this.methods.score(ctx, id, dto);
  }
}
