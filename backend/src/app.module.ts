import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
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
    }),
  ],
  controllers: [AppController, OrganisationController],
  providers: [DbService, OrganisationService, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }) },],
})
export class AppModule {}
