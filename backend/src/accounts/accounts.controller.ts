import { Body, CanActivate, Controller, ExecutionContext, Get, Injectable, Post, UseGuards } from '@nestjs/common';
import { AppError } from '../i18n/app-error';
import { CurrentUser, REQUEST_USER_KEY } from '../request-context';
import type { AuthUser } from '../request-context';
import { CreateAccountDto } from './accounts.dto';
import { AccountsService } from './accounts.service';

/** Runs before body validation, so a person without the right never learns what a valid body looks like. */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest()[REQUEST_USER_KEY] as AuthUser | undefined;
    if (!user?.platform_admin) throw new AppError('FORBIDDEN', 403);
    if (!user.totp_enabled_at) throw new AppError('TWO_FACTOR_SETUP_REQUIRED', 403);
    return true;
  }
}

@Controller('v1/accounts')
@UseGuards(PlatformAdminGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  list() {
    return this.accounts.list();
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAccountDto) {
    return this.accounts.create(user.id, dto);
  }
}
