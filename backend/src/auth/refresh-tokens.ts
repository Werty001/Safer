import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DbService, type Queryable } from '../db.service';
import { REFRESH_TTL_SECONDS } from './session';

/**
 * Refresh tokens (SF-003).
 *
 * A sign-in is a family of tokens. Each token works once: using it hands out the next one and marks it used.
 * A token that was used and comes back is refused, and if it comes back after the grace below it revokes the
 * whole family, since somebody else is holding a copy. Whether the account may still sign in is read from `users`
 * on every use, so a ban, a deletion or a password change ends every family without anyone touching this table.
 *
 * Only the sha256 of a token is stored. The access token (a JWT) stays stateless and short; this is the one
 * place a session can be ended.
 */

export type RefreshKind = 'app' | 'browser';

/**
 * A token that was already used may come back within this many seconds and gets a new one. The answer of a
 * refresh that was lost on a bad connection is a retry with the same token, and that must not sign a person out.
 */
export const REFRESH_REUSE_GRACE_SECONDS = 30;

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** 256 random bits, base64url: 43 characters. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What a refresh needs to answer: the new token and who it is for. */
export type Rotated = {
  token: string;
  familyId: string;
  userId: string;
  email: string;
  displayName: string;
  /** Browser sessions: the CSRF token of the session, the same in every rotation. */
  csrf: string | null;
};

const MIN_LENGTH = 20;
const MAX_LENGTH = 200;

@Injectable()
export class RefreshTokens {
  private log = new Logger('RefreshTokens');
  constructor(private db: DbService) {}

  /** Starts a sign-in: a new family with its first token. */
  async issue(userId: string, kind: RefreshKind, csrf: string | null = null, db: Queryable = this.db): Promise<{ token: string; familyId: string }> {
    const familyId = randomUUID();
    const token = await this.insert(db, userId, familyId, kind, csrf);
    return { token, familyId };
  }

  /**
   * Trades a token for the next one in its family, or returns null when it cannot be used: unknown, the wrong
   * kind, revoked, expired, used long ago, or the account may not sign in any more.
   */
  async rotate(token: unknown, kind: RefreshKind): Promise<Rotated | null> {
    if (typeof token !== 'string' || token.length < MIN_LENGTH || token.length > MAX_LENGTH) return null;
    type Outcome = { next: Rotated } | { revoke: string } | null;
    const outcome = await this.db.transaction(async (client): Promise<Outcome> => {
      // The row is locked: two refreshes with the same token take turns, and the second sees `used_at`.
      const { rows } = await client.query(
        `SELECT rt.id, rt.user_id, rt.family_id, rt.kind, rt.csrf, rt.used_at, rt.revoked_at,
                rt.expires_at > now() AS live,
                (rt.used_at IS NOT NULL AND rt.used_at > now() - make_interval(secs => $2)) AS in_grace,
                u.email, u.display_name,
                (u.status = 'active'
                  AND (u.password_changed_at IS NULL OR date_trunc('second', u.password_changed_at) <= date_trunc('second', rt.issued_at))) AS account_ok
         FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = $1
         FOR UPDATE OF rt`,
        [hashRefreshToken(token), REFRESH_REUSE_GRACE_SECONDS],
      );
      const row = rows[0];
      if (!row || row.kind !== kind || row.revoked_at || !row.live) return null;
      if (!row.account_ok) return { revoke: row.family_id };
      if (row.used_at && !row.in_grace) {
        this.log.warn(`A used refresh token came back after ${REFRESH_REUSE_GRACE_SECONDS} s: its sign-in is revoked (user ${row.user_id})`);
        return { revoke: row.family_id };
      }
      if (!row.used_at) await client.query(`UPDATE refresh_tokens SET used_at = now() WHERE id = $1`, [row.id]);
      const next = await this.insert(client, row.user_id, row.family_id, kind, row.csrf);
      return {
        next: { token: next, familyId: row.family_id, userId: row.user_id, email: row.email, displayName: row.display_name, csrf: row.csrf },
      };
    });
    if (!outcome) return null;
    // Outside the transaction above, which a refusal does not roll back, but which would have been rolled back by a throw.
    if ('revoke' in outcome) {
      await this.revokeFamily(outcome.revoke);
      return null;
    }
    return outcome.next;
  }

  /** Ends the sign-in this token belongs to. An unknown token is nothing to end. */
  async revoke(token: unknown): Promise<void> {
    if (typeof token !== 'string' || token.length < MIN_LENGTH || token.length > MAX_LENGTH) return;
    await this.db.query(
      `UPDATE refresh_tokens SET revoked_at = now()
       WHERE revoked_at IS NULL AND family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`,
      [hashRefreshToken(token)],
    );
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.db.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL`, [familyId]);
  }

  private async insert(db: Queryable, userId: string, familyId: string, kind: RefreshKind, csrf: string | null): Promise<string> {
    const token = newRefreshToken();
    await db.query(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, kind, csrf, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
      [userId, familyId, hashRefreshToken(token), kind, csrf, REFRESH_TTL_SECONDS[kind]],
    );
    return token;
  }
}
