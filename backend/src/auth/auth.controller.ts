import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { AppError } from '../i18n/app-error';
import { CurrentUser, type AuthUser } from '../request-context';
import { AuthThrottle } from '../throttle';
import { AuthService, type SessionTokens } from './auth.service';
import { DisableTwoFactorDto, ForgotPasswordDto, LoginDto, RefreshDto, ResetPasswordDto, TwoFactorCodeDto } from './auth.dto';
import { Public } from './auth.guard';
import { clearedRefreshCookie, clearedSessionCookie, cookieSecure, originAllowed, readRefreshCookie, refreshCookie, sessionCookie } from './session';

type Res = { append: (name: string, value: string) => void };

@Controller('v1')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private respond(res: Res, kind: 'browser' | 'app', tokens: SessionTokens, me: object) {
    if (kind === 'browser') {
      const secure = cookieSecure();
      res.append('Set-Cookie', sessionCookie(tokens.accessToken, secure));
      res.append('Set-Cookie', refreshCookie(tokens.refreshToken, secure));
      return { ...me, csrf: tokens.csrf, expires_in: tokens.expiresIn };
    }
    return { ...me, access_token: tokens.accessToken, refresh_token: tokens.refreshToken, expires_in: tokens.expiresIn };
  }

  @Public()
  @AuthThrottle()
  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Res) {
    const kind = dto.client ?? 'browser';
    const { userId, tokens } = await this.auth.login({ email: dto.email, password: dto.password, totpCode: dto.totp_code, recoveryCode: dto.recovery_code }, kind);
    return this.respond(res, kind, tokens, await this.auth.me(userId));
  }

  /** Browser: the refresh cookie plus an allowed Origin (a cookie is sent by the browser on its own). App: the token in the body. */
  @Public()
  @AuthThrottle()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: any, @Res({ passthrough: true }) res: Res) {
    const kind = dto.client ?? 'browser';
    let token: unknown = dto.refresh_token;
    if (kind === 'browser') {
      if (!originAllowed(req.headers.origin)) throw new AppError('FORBIDDEN', 403);
      token = readRefreshCookie(req.headers.cookie, cookieSecure());
    }
    const { userId, tokens } = await this.auth.refresh(token, kind);
    return this.respond(res, kind, tokens, await this.auth.me(userId));
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Body() dto: RefreshDto, @Req() req: any, @Res({ passthrough: true }) res: Res) {
    const kind = dto.client ?? 'browser';
    if (kind === 'browser') {
      if (req.headers.origin !== undefined && !originAllowed(req.headers.origin)) throw new AppError('FORBIDDEN', 403);
      await this.auth.logout(readRefreshCookie(req.headers.cookie, cookieSecure()));
      const secure = cookieSecure();
      res.append('Set-Cookie', clearedSessionCookie(secure));
      res.append('Set-Cookie', clearedRefreshCookie(secure));
    } else {
      await this.auth.logout(dto.refresh_token);
    }
  }

  @Public()
  @AuthThrottle()
  @Post('auth/forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
  }

  /** Also accepts the link of an invitation: it sets the first password and activates the account. */
  @Public()
  @AuthThrottle()
  @Post('auth/reset-password')
  @HttpCode(204)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.setPassword(dto.token, dto.password);
  }

  @Post('auth/2fa/setup')
  @HttpCode(200)
  setup(@CurrentUser() user: AuthUser) {
    return this.auth.startTwoFactor(user.id);
  }

  @AuthThrottle()
  @Post('auth/2fa/enable')
  @HttpCode(200)
  enable(@CurrentUser() user: AuthUser, @Body() dto: TwoFactorCodeDto) {
    return this.auth.enableTwoFactor(user.id, dto.code);
  }

  @AuthThrottle()
  @Post('auth/2fa/disable')
  @HttpCode(204)
  async disable(@CurrentUser() user: AuthUser, @Body() dto: DisableTwoFactorDto) {
    await this.auth.disableTwoFactor(user.id, dto.password, dto.code);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
