import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { eventHash, geoText, type EventBody } from './canonical';

export type LedgerAction = 'create' | 'update' | 'void' | 'sign';

export type AppendInput = {
  companyId: string;
  entity: string;
  entityId: string;
  action: LedgerAction;
  /** The full record after the event, as plain JSON. */
  payload: unknown;
  /** Required for `update` and `void`. */
  reason?: string | null;
  actor: { type: 'user' | 'system' | 'integration'; userId?: string | null };
  deviceId?: string | null;
  geo?: { lng: number; lat: number; accuracyM?: number | null } | null;
  /** The time on the device, for records made offline. */
  clientCreatedAt?: Date | null;
};

export type ChainCheck = { ok: boolean; checked: number; firstBrokenId?: number };

const BATCH = 1000;
const hex = (b: Buffer | null) => (b ? b.toString('hex') : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The shared mechanism for provable records (SF-004). Every module that keeps a record that must be provable writes it
 * through `append` in the same transaction as its own table. Events are chained per company with sha256, so a changed,
 * removed or reordered event is found by `verifyChain`. The database refuses UPDATE and DELETE on the events.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly db: DbService) {}

  /**
   * Adds one event. `tx` must come from `DbService.withContext` for the same company, so row-level security applies.
   * Appends of one company take turns on its head row; different companies do not wait for each other.
   */
  async append(tx: PoolClient, input: AppendInput): Promise<{ version: number; hash: string; id: number }> {
    const reason = input.reason?.trim() || null;
    if ((input.action === 'update' || input.action === 'void') && !reason) throw new AppError('REASON_REQUIRED', 400);
    const scope = (await tx.query("SELECT current_setting('app.company_id', true) AS company")).rows[0]?.company;
    if (scope !== input.companyId) throw new Error('LedgerService.append: the transaction is not scoped to this company');

    await tx.query('INSERT INTO ledger_heads (company_id, last_id, last_hash) VALUES ($1, 0, $2) ON CONFLICT (company_id) DO NOTHING', [input.companyId, Buffer.alloc(0)]);
    const head = (await tx.query('SELECT last_id, last_hash FROM ledger_heads WHERE company_id = $1 FOR UPDATE', [input.companyId])).rows[0];
    const prevHash: Buffer | null = Number(head.last_id) === 0 ? null : head.last_hash;

    const current = (
      await tx.query('SELECT version, action FROM record_events WHERE entity = $1 AND entity_id = $2 ORDER BY version DESC LIMIT 1', [input.entity, input.entityId])
    ).rows[0];
    if (!current && input.action !== 'create') throw new AppError('RECORD_NOT_FOUND', 404);
    if (current && input.action === 'create') throw new AppError('RECORD_EXISTS', 409);
    if (current?.action === 'void') throw new AppError('RECORD_VOIDED', 409);
    const version = current ? Number(current.version) + 1 : 1;

    const id = Number((await tx.query("SELECT nextval('record_events_id_seq') AS id")).rows[0].id);
    const geo = input.geo ? { lng: input.geo.lng, lat: input.geo.lat } : null;
    const accuracy = input.geo?.accuracyM == null ? null : round2(input.geo.accuracyM);
    // Whole milliseconds everywhere: the hash is recomputed from what the database returns.
    const received = new Date(Math.floor(Date.now()));
    const clientAt = input.clientCreatedAt ? new Date(input.clientCreatedAt.getTime()) : null;

    const body: EventBody = {
      id,
      company_id: input.companyId,
      entity: input.entity,
      entity_id: input.entityId,
      version,
      action: input.action,
      payload: JSON.parse(JSON.stringify(input.payload)),
      reason,
      actor_user_id: input.actor.userId ?? null,
      actor_type: input.actor.type,
      device_id: input.deviceId ?? null,
      client_created_at: clientAt,
      server_received_at: received,
      geo: geo ? geoText(geo.lng, geo.lat) : null,
      geo_accuracy_m: accuracy,
      prev_hash: hex(prevHash),
    };
    const hash = eventHash(body);

    await tx.query(
      `INSERT INTO record_events (id, company_id, entity, entity_id, version, action, payload, reason, actor_user_id, actor_type, device_id,
                                  client_created_at, server_received_at, geo, geo_accuracy_m, prev_hash, hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13,
               CASE WHEN $14::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($14::float8, $15::float8), 4326)::geography END, $16, $17, $18)`,
      [id, body.company_id, body.entity, body.entity_id, version, body.action, JSON.stringify(body.payload), reason, body.actor_user_id, body.actor_type, body.device_id, clientAt, received, geo?.lng ?? null, geo?.lat ?? null, accuracy, prevHash, hash],
    );
    await tx.query('UPDATE ledger_heads SET last_id = $2, last_hash = $3 WHERE company_id = $1', [input.companyId, id, hash]);
    return { id, version, hash: hash.toString('hex') };
  }

  /** Every version of one record, oldest first, voided ones included. Runs inside the caller's company scope. */
  async history(tx: PoolClient, entity: string, entityId: string) {
    const { rows } = await tx.query(
      `SELECT id, version, action, payload, reason, actor_user_id, actor_type, device_id, client_created_at, server_received_at,
              ST_Y(geo::geometry) AS lat, ST_X(geo::geometry) AS lng, geo_accuracy_m, encode(prev_hash, 'hex') AS prev_hash, encode(hash, 'hex') AS hash
       FROM record_events WHERE entity = $1 AND entity_id = $2 ORDER BY version`,
      [entity, entityId],
    );
    const voided = rows.some((r) => r.action === 'void');
    return rows.map((r) => ({ ...r, id: Number(r.id), voided }));
  }

  /**
   * Recomputes the chain of one company from the stored rows (owner connection: it reads what the database holds, not
   * what the application remembers). `firstBrokenId` is the first event whose content, link or position does not match.
   * A removed last event is found through the head row. `fromId`/`toId` check a range; the link to the event before
   * `fromId` is checked too.
   */
  async verifyChain(companyId: string, fromId?: number, toId?: number): Promise<ChainCheck> {
    let prev: string | null = null;
    if (fromId !== undefined) {
      const before = await this.db.query('SELECT encode(hash, \'hex\') AS hash FROM record_events WHERE company_id = $1 AND id < $2 ORDER BY id DESC LIMIT 1', [companyId, fromId]);
      prev = before.rows[0]?.hash ?? null;
    }
    let cursor = fromId !== undefined ? fromId - 1 : 0;
    let checked = 0;
    let lastId = 0;
    for (;;) {
      const { rows } = await this.db.query(
        `SELECT id, company_id, entity, entity_id, version, action, payload, reason, actor_user_id, actor_type, device_id, client_created_at,
                server_received_at, ST_X(geo::geometry) AS lng, ST_Y(geo::geometry) AS lat, geo_accuracy_m, encode(prev_hash, 'hex') AS prev_hash, encode(hash, 'hex') AS hash
         FROM record_events WHERE company_id = $1 AND id > $2 ${toId !== undefined ? 'AND id <= $4' : ''} ORDER BY id LIMIT $3`,
        toId !== undefined ? [companyId, cursor, BATCH, toId] : [companyId, cursor, BATCH],
      );
      if (rows.length === 0) break;
      for (const r of rows) {
        const id = Number(r.id);
        const body: EventBody = {
          id,
          company_id: r.company_id,
          entity: r.entity,
          entity_id: r.entity_id,
          version: Number(r.version),
          action: r.action,
          payload: r.payload,
          reason: r.reason,
          actor_user_id: r.actor_user_id,
          actor_type: r.actor_type,
          device_id: r.device_id,
          client_created_at: r.client_created_at,
          server_received_at: r.server_received_at,
          geo: r.lng === null ? null : geoText(Number(r.lng), Number(r.lat)),
          geo_accuracy_m: r.geo_accuracy_m === null ? null : Number(r.geo_accuracy_m),
          prev_hash: r.prev_hash,
        };
        const linked = (r.prev_hash ?? null) === prev;
        if (!linked || eventHash(body).toString('hex') !== r.hash) return { ok: false, checked, firstBrokenId: id };
        prev = r.hash;
        cursor = id;
        lastId = id;
        checked++;
      }
    }
    if (fromId === undefined && toId === undefined) {
      const head = (await this.db.query('SELECT last_id, encode(last_hash, \'hex\') AS last_hash FROM ledger_heads WHERE company_id = $1', [companyId])).rows[0];
      const expectedLast = head ? Number(head.last_id) : 0;
      if (expectedLast !== lastId || (lastId > 0 && head.last_hash !== prev)) return { ok: false, checked, firstBrokenId: expectedLast || undefined };
    }
    return { ok: true, checked };
  }
}
