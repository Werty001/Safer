import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../auth/auth.guard';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const DAY_MS = 24 * 3600 * 1000;
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value: string): number {
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new AppError('VALIDATION_ERROR', 400);
  return t;
}

function parseWhole(value: string, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError('VALIDATION_ERROR', 400);
  return n;
}

/** Read-only. There is deliberately no write, edit or delete route for audit_events. */
@Controller('v1/audit')
export class AuditController {
  constructor(private db: DbService) {}

  /**
   * Newest first, for the acting company. Filters: actor, entity, entity_id, action (starts with), from and to
   * (inclusive; a bare date covers the whole day). Page with `before` = the `next_before` of the previous page.
   */
  @Get()
  @RequirePermission('audit_log.view')
  async list(
    @Ctx() ctx: RequestContext,
    @Query('actor') actor?: string,
    @Query('entity') entity?: string,
    @Query('entity_id') entityId?: string,
    @Query('action') action?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    const max = limit ? parseWhole(limit, 1, MAX_LIMIT) : DEFAULT_LIMIT;
    const params: unknown[] = [ctx.companyId];
    const where: string[] = ['company_id = $1'];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (actor) add('actor_id = ?', actor);
    if (entity) add('entity = ?', entity);
    if (entityId) add('entity_id = ?', entityId);
    if (action) add(`action LIKE ? ESCAPE '\\'`, `${action.replace(/[\\%_]/g, '\\$&')}%`);
    if (from) add('at >= ?', new Date(parseDate(from)).toISOString());
    if (to) {
      const t = parseDate(to);
      add(BARE_DATE.test(to) ? 'at < ?' : 'at <= ?', new Date(BARE_DATE.test(to) ? t + DAY_MS : t).toISOString());
    }
    if (before) add('id < ?', parseWhole(before, 1, Number.MAX_SAFE_INTEGER));
    params.push(max + 1);

    const { rows } = await this.db.query(
      `SELECT id, at, actor_type, actor_id, action, entity, entity_id, before, after, detail, request_id
       FROM audit_events WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT $${params.length}`,
      params,
    );
    const items = rows.slice(0, max);
    return { items, next_before: rows.length > max ? items[items.length - 1].id : null };
  }
}
