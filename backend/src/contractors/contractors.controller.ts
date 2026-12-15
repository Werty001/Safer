import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { RequirePermission } from '../auth/auth.guard';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { ApproveContractorDto, BlockContractorDto, CreateContractorDto, InviteContractorAdminDto, UpdateContractorDto } from './contractors.dto';
import { ContractorsService } from './contractors.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class ContractorsController {
  constructor(private readonly contractors: ContractorsService) {}

  @Get('companies/:id/contractors')
  @RequirePermission('contractors.view')
  list(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query('include_archived') includeArchived?: string) {
    return this.contractors.list(ctx, id, includeArchived === 'true');
  }

  @Post('companies/:id/contractors')
  @RequirePermission('contractors.manage')
  create(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateContractorDto) {
    return this.contractors.create(ctx, id, dto);
  }

  @Get('contractors/:id')
  @RequirePermission('contractors.view')
  get(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.contractors.get(ctx, id);
  }

  @Patch('contractors/:id')
  @RequirePermission('contractors.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateContractorDto) {
    return this.contractors.update(ctx, id, dto);
  }

  @Post('contractors/:id/approve')
  @RequirePermission('contractors.manage')
  approve(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: ApproveContractorDto) {
    return this.contractors.approve(ctx, id, dto);
  }

  @Post('contractors/:id/block')
  @RequirePermission('contractors.manage')
  block(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: BlockContractorDto) {
    return this.contractors.block(ctx, id, dto);
  }

  @Post('contractors/:id/invite-admin')
  @RequirePermission('contractors.manage')
  inviteAdmin(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: InviteContractorAdminDto) {
    return this.contractors.inviteAdmin(ctx, id, dto);
  }
}
