import { Controller, Get, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { RequireCompany } from '../auth/auth.guard';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { RECORD_ENTITIES } from './entities';
import { LedgerService } from './ledger.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class LedgerController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly db: DbService,
  ) {}

  /** Every version of a record, oldest first, voided ones included, with who, when, where and the hash of each event. */
  @Get('records/:entity/:id/history')
  @RequireCompany()
  async history(@Ctx() ctx: RequestContext, @Param('entity') entity: string, @Param('id', uuid()) id: string) {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    if (!/^[a-z][a-z0-9_]{0,60}$/.test(entity)) throw new NotFoundException();
    const viewPermission = RECORD_ENTITIES[entity];
    if (!ctx.permissions.has('audit_log.view') && !(viewPermission && ctx.permissions.has(viewPermission))) throw new AppError('FORBIDDEN', 403);

    const events = await this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, (tx) => this.ledger.history(tx, entity, id));
    if (events.length === 0) throw new NotFoundException();

    const actorIds = [...new Set(events.map((e) => e.actor_user_id).filter((v): v is string => !!v))];
    const names = new Map<string, string>();
    if (actorIds.length) {
      const { rows } = await this.db.query('SELECT id, display_name FROM users WHERE id = ANY($1::uuid[])', [actorIds]);
      for (const r of rows) names.set(r.id, r.display_name);
    }
    return events.map((e) => ({
      version: e.version,
      action: e.action,
      voided: e.voided,
      payload: e.payload,
      reason: e.reason,
      actor: { type: e.actor_type, user_id: e.actor_user_id, name: e.actor_user_id ? (names.get(e.actor_user_id) ?? null) : null },
      device_id: e.device_id,
      client_created_at: e.client_created_at,
      server_received_at: e.server_received_at,
      geo: e.lat === null ? null : { lat: e.lat, lng: e.lng, accuracy_m: e.geo_accuracy_m },
      prev_hash: e.prev_hash,
      hash: e.hash,
    }));
  }
}
