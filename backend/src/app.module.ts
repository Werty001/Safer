import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtModule } from '@nestjs/jwt';
import { AppController } from './app.controller';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { MailService } from './auth/mail.service';
import { RefreshTokens } from './auth/refresh-tokens';
import { UsersController } from './auth/users.controller';
import { UsersService } from './auth/users.service';
import { DbService } from './db.service';
import { OrganisationController } from './organisation/organisation.controller';
import { OrganisationService } from './organisation/organisation.service';
import { ErrorFilter } from './i18n/error.filter';
import { DEFAULT_LIMIT, DEFAULT_TTL_MS } from './throttle';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: DEFAULT_TTL_MS, limit: DEFAULT_LIMIT }],
      getTracker: (req) => String(req.ip || req.socket?.remoteAddress || 'unknown'),
      // Only the e2e tests switch this on: they sign in far more often than a person would.
      skipIf: () => process.env.DISABLE_THROTTLE === 'true',
    }),
    JwtModule.registerAsync({ global: true, useFactory: () => ({ secret: process.env.JWT_SECRET as string }) }),
  ],
  controllers: [AppController, AuthController, UsersController, OrganisationController],
  providers: [DbService, OrganisationService, AuthService, UsersService, RefreshTokens, MailService, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AuthGuard }, { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }) },],
})
export class AppModule {}
