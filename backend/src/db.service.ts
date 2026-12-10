import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';

@Injectable()
export class DbService implements OnModuleDestroy {
  private pool = new Pool({ connectionString: process.env.DATABASE_URL });

  // Closes idle connections so app.close() (and Jest) can exit cleanly.
  onModuleDestroy() {
    return this.pool.end();
  }

  query(text: string, params?: any[]) {
    return this.pool.query(text, params);
  }

  async transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  /**
   * A transaction that enforces tenant isolation (SF-002). It switches to the unprivileged `safer_app` role, which
   * row-level security applies to, and sets the tenant and company of the request for the policies. Every query on
   * tenant data must go through here.
   */
  withContext<T>(scope: { tenantId: string; companyId?: string | null }, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.transaction(async (client) => {
      await client.query('SET LOCAL ROLE safer_app');
      await client.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.company_id', $2, true)", [scope.tenantId, scope.companyId ?? '']);
      return fn(client);
    });
  }
}
/** Anything that runs a query: the pool (DbService) or a transaction client. */
export type Queryable = {
  query: (text: string, params?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
};
