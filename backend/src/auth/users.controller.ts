import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { RequirePermission } from './auth.guard';
import { ChangeRoleDto, CreateRoleDto, InviteUserDto, UpdateRoleDto } from './users.dto';
import { UsersService } from './users.service';

/** A malformed id is "not found", never a validation error: it must not reveal what exists. */
const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('companies/:companyId/users')
  @RequirePermission('users.view')
  list(@Ctx() ctx: RequestContext, @Param('companyId', uuid()) companyId: string) {
    return this.users.list(ctx, companyId);
  }

  @Post('companies/:companyId/users')
  @RequirePermission('users.manage')
  invite(@Ctx() ctx: RequestContext, @Param('companyId', uuid()) companyId: string, @Body() dto: InviteUserDto) {
    return this.users.invite(ctx, companyId, dto);
  }

  @Patch('memberships/:userId/:companyId')
  @RequirePermission('users.manage')
  changeRole(@Ctx() ctx: RequestContext, @Param('userId', uuid()) userId: string, @Param('companyId', uuid()) companyId: string, @Body() dto: ChangeRoleDto) {
    return this.users.changeRole(ctx, companyId, userId, dto);
  }

  /** The permission catalogue with its Spanish labels, for the roles editor. */
  @Get('permissions')
  catalogue() {
    return PERMISSIONS;
  }

  @Get('roles')
  @RequirePermission('users.view')
  listRoles(@Ctx() ctx: RequestContext) {
    return this.users.listRoles(ctx);
  }

  @Post('roles')
  @RequirePermission('roles.manage')
  createRole(@Ctx() ctx: RequestContext, @Body() dto: CreateRoleDto) {
    return this.users.createRole(ctx, dto);
  }

  @Patch('roles/:id')
  @RequirePermission('roles.manage')
  updateRole(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.users.updateRole(ctx, id, dto);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @RequirePermission('roles.manage')
  async deleteRole(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    await this.users.deleteRole(ctx, id);
  }
}
