import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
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
import { ContractorsController } from './contractors/contractors.controller';
import { ContractorsService } from './contractors/contractors.service';
import { LibraryController } from './library/library.controller';
import { LibraryService } from './library/library.service';
import { DocumentsController } from './documents/documents.controller';
import { DocumentsService } from './documents/documents.service';
import { RiskMapController } from './risk-map/risk-map.controller';
import { RiskMapService } from './risk-map/risk-map.service';
import { RiskMethodsController } from './risk-methods/risk-methods.controller';
import { RiskMethodsService } from './risk-methods/risk-methods.service';
import { SignaturesController } from './signatures/signatures.controller';
import { SignaturesService } from './signatures/signatures.service';
import { AccountsController } from './accounts/accounts.controller';
import { AccountsService } from './accounts/accounts.service';
import { EmployeesController } from './employees/employees.controller';
import { EmployeesService } from './employees/employees.service';
import { AuditController } from './audit/audit.controller';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditService } from './audit/audit.service';
import { LedgerController } from './ledger/ledger.controller';
import { LedgerService } from './ledger/ledger.service';
import { LedgerVerifyService } from './ledger/ledger-verify.service';
import { EvidenceController } from './storage/evidence.controller';
import { EvidenceService } from './storage/evidence.service';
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
  controllers: [AppController, AuthController, UsersController, OrganisationController, AccountsController, ContractorsController, EmployeesController, LibraryController, DocumentsController, RiskMethodsController, RiskMapController, SignaturesController, LedgerController, EvidenceController, AuditController],
  providers: [DbService, OrganisationService, AuthService, UsersService, RefreshTokens, MailService, AccountsService, ContractorsService, EmployeesService, LibraryService, DocumentsService, RiskMethodsService, RiskMapService, SignaturesService, LedgerService, LedgerVerifyService, EvidenceService, AuditService, { provide: APP_INTERCEPTOR, useClass: AuditInterceptor }, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AuthGuard }, { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_PIPE, useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }) },],
})
export class AppModule {}
