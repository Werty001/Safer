import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MailService } from '../auth/mail.service';
import { DbService } from '../db.service';
import { alertEmail } from '../i18n/mail-templates';
import { LedgerService } from './ledger.service';

/** Seconds from `now` until the next 02:30 in Buenos Aires (UTC-3 all year). */
export function msUntilNextRun(now = new Date()): number {
  const target = new Date(now);
  target.setUTCHours(5, 30, 0, 0); // 02:30 UTC-3
  if (target.getTime() <= now.getTime()) target.setUTCDate(target.getUTCDate() + 1);
  return target.getTime() - now.getTime();
}

/**
 * Every night, recomputes the hash chain of every company. A broken chain is logged at error level, recorded in the
 * audit log and e-mailed to the platform administrators. (SF-021 moves the e-mail to the notifier.)
 */
@Injectable()
export class LedgerVerifyService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('LedgerVerify');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly mail: MailService,
  ) {}

  onModuleInit() {
    if (process.env.LEDGER_VERIFY_DISABLED === 'true' || process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return;
    this.schedule();
  }

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule() {
    this.timer = setTimeout(() => {
      void this.runOnce().finally(() => this.schedule());
    }, msUntilNextRun());
    this.timer.unref();
  }

  /** Verifies every company. Returns the companies whose chain is broken. */
  async runOnce(): Promise<Array<{ companyId: string; firstBrokenId?: number }>> {
    const { rows } = await this.db.query('SELECT DISTINCT company_id FROM ledger_heads');
    const broken: Array<{ companyId: string; firstBrokenId?: number }> = [];
    for (const { company_id: companyId } of rows) {
      const check = await this.ledger.verifyChain(companyId);
      if (!check.ok) {
        broken.push({ companyId, firstBrokenId: check.firstBrokenId });
        this.log.error(`LEDGER BROKEN: company ${companyId}, first broken event ${check.firstBrokenId ?? 'unknown (events removed)'}`);
        await this.db.query("INSERT INTO audit_events (company_id, actor_type, actor_id, action, detail) VALUES ($1, 'system', 'ledger-verify', 'ledger.broken', $2)", [
          companyId,
          JSON.stringify({ firstBrokenId: check.firstBrokenId ?? null, checked: check.checked }),
        ]);
      }
    }
    if (broken.length) {
      const admins = await this.db.query("SELECT email FROM users WHERE platform_admin AND status = 'active'");
      const content = alertEmail({
        title: 'Falló la verificación de registros',
        detail: `La cadena de registros de ${broken.length} empresa(s) no coincide con lo almacenado: ${broken.map((b) => b.companyId).join(', ')}. Revisá el registro de auditoría.`,
      });
      for (const a of admins.rows) await this.mail.send(a.email, content);
    }
    this.log.log(`Verified ${rows.length} chain(s), ${broken.length} broken`);
    return broken;
  }
}
