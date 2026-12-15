import { Injectable, Logger } from '@nestjs/common';
import { DbService, type Queryable } from '../db.service';
import { boundedDetail, redact } from './redact';

export type ActorType = 'user' | 'system';

export interface AuditEntry {
  actorType: ActorType;
  actorId: string | null;
  companyId?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  detail?: unknown;
  requestId?: string | null;
}

/**
 * Rows the audit log may copy before and after a change: an explicit allowlist of tables and columns, keyed by the
 * first segment of the route. Nothing else is ever snapshotted. Tickets that add editable tables register theirs
 * here. Never personal data, secrets or positions.
 */
export const SNAPSHOTS: Record<string, { table: string; columns: string[] }> = {
  companies: { table: 'companies', columns: ['id', 'legal_name', 'tax_id', 'industry_code', 'country', 'archived_at'] },
  roles: { table: 'roles', columns: ['id', 'name', 'permissions', 'is_system'] },
};

/** Registers a snapshot for a table a later ticket adds. Table and columns must be constants, never request data. */
export function registerSnapshot(route: string, spec: { table: string; columns: string[] }) {
  SNAPSHOTS[route] = spec;
}

@Injectable()
export class AuditService {
  private log = new Logger('Audit');

  constructor(private db: DbService) {}

  /** The row as it is now, limited to the allowlisted columns, or null. A snapshot problem never blocks a request. */
  async snapshot(entity: string | null, id: string | null): Promise<unknown> {
    const spec = entity && Object.hasOwn(SNAPSHOTS, entity) ? SNAPSHOTS[entity] : undefined;
    if (!spec || !id) return null;
    try {
      const { rows } = await this.db.query(`SELECT ${spec.columns.join(', ')} FROM ${spec.table} WHERE id = $1`, [id]);
      return rows[0] ? redact(rows[0]) : null;
    } catch {
      return null;
    }
  }

  /** Appends one row. Returns false and logs at error level when it cannot, so a failing audit log is loud. */
  async record(entry: AuditEntry): Promise<boolean> {
    try {
      await this.insert(this.db, entry);
      return true;
    } catch (e) {
      this.log.error(`AUDIT GAP: could not record "${entry.action}" by ${entry.actorType}:${entry.actorId ?? '-'} (request ${entry.requestId ?? '-'}): ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  /** Appends one row inside the caller's transaction and throws when it cannot. */
  async recordIn(q: Queryable, entry: AuditEntry): Promise<void> {
    await this.insert(q, entry);
  }

  private async insert(q: Queryable, entry: AuditEntry) {
    await q.query(
      `INSERT INTO audit_events (company_id, actor_type, actor_id, action, entity, entity_id, before, after, detail, request_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        entry.companyId ?? null,
        entry.actorType,
        entry.actorId,
        entry.action,
        entry.entity ?? null,
        entry.entityId ?? null,
        entry.before == null ? null : JSON.stringify(entry.before),
        entry.after == null ? null : JSON.stringify(entry.after),
        entry.detail == null ? null : JSON.stringify(boundedDetail(entry.detail)),
        entry.requestId ?? null,
      ],
    );
  }

  /** A write by a background job. */
  system(job: string, action: string, detail?: unknown, companyId?: string | null) {
    return this.record({ actorType: 'system', actorId: job, action, detail, companyId });
  }
}
