import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { DbService, type Queryable } from '../db.service';
import { AppError } from '../i18n/app-error';
import { inviteEmail, resetPasswordEmail } from '../i18n/mail-templates';
import { base32Encode, matchStep, newSecret, otpauthUri } from '../twofactor/totp';
import { decryptSecret, encryptSecret, hashRecovery, looksLikeRecovery, newRecoveryCode, totpKey } from '../twofactor/keys';
import { listAccess, twoFactorRequiredFor } from './access';
import { MailService } from './mail.service';
import { RefreshTokens, type RefreshKind } from './refresh-tokens';
import { newCsrfToken, JWT_TTL_SECONDS } from './session';

export const INVITE_VALID_HOURS = 72;
export const RESET_VALID_MINUTES = 60;
const RECOVERY_CODES = 10;
const MIN_PASSWORD = 10;
const MAX_PASSWORD = 72; // bcrypt ignores everything after 72 bytes

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const bcryptCost = () => Number(process.env.BCRYPT_COST ?? 12);
// Compared when the e-mail is unknown, so the answer takes as long as for a real account.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

export type SessionTokens = { accessToken: string; refreshToken: string; csrf: string | null; expiresIn: number };

@Injectable()
export class AuthService {
  private log = new Logger('Auth');
  constructor(
    private readonly db: DbService,
    private readonly jwt: JwtService,
    private readonly refreshTokens: RefreshTokens,
    private readonly mail: MailService,
  ) {}

  // ---- passwords ---------------------------------------------------------------------------------------

  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, bcryptCost());
  }

  assertPassword(password: string, email: string): void {
    const bytes = Buffer.byteLength(password, 'utf8');
    if (password.length < MIN_PASSWORD || bytes > MAX_PASSWORD || password.trim().toLowerCase() === email.toLowerCase()) throw new AppError('PASSWORD_WEAK', 400);
  }

  // ---- sign-in -----------------------------------------------------------------------------------------

  async login(input: { email: string; password: string; totpCode?: string; recoveryCode?: string }, kind: RefreshKind): Promise<{ userId: string; tokens: SessionTokens }> {
    const { rows } = await this.db.query('SELECT * FROM users WHERE email = $1', [input.email.trim().toLowerCase()]);
    const user = rows[0];
    const matches = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !user.password_hash || !matches || user.status !== 'active') throw new AppError('INVALID_CREDENTIALS', 401);

    if (user.totp_enabled_at) {
      if (!input.totpCode && !input.recoveryCode) throw new AppError('TWO_FACTOR_REQUIRED', 401);
      const ok = input.recoveryCode ? await this.useRecoveryCode(user, input.recoveryCode) : await this.useTotp(user, input.totpCode as string);
      if (!ok) throw new AppError('TWO_FACTOR_INVALID', 401);
    }
    await this.db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    return { userId: user.id, tokens: await this.startSession(user.id, kind) };
  }

  async startSession(userId: string, kind: RefreshKind): Promise<SessionTokens> {
    const csrf = kind === 'browser' ? newCsrfToken() : null;
    const { token } = await this.refreshTokens.issue(userId, kind, csrf);
    return { accessToken: await this.signAccess(userId, csrf), refreshToken: token, csrf, expiresIn: JWT_TTL_SECONDS };
  }

  async refresh(token: unknown, kind: RefreshKind): Promise<{ userId: string; tokens: SessionTokens }> {
    const next = await this.refreshTokens.rotate(token, kind);
    if (!next) throw new AppError('UNAUTHORIZED', 401);
    return { userId: next.userId, tokens: { accessToken: await this.signAccess(next.userId, next.csrf), refreshToken: next.token, csrf: next.csrf, expiresIn: JWT_TTL_SECONDS } };
  }

  logout(refreshToken: unknown): Promise<void> {
    return this.refreshTokens.revoke(refreshToken);
  }

  private signAccess(userId: string, csrf: string | null): Promise<string> {
    return this.jwt.signAsync({ sub: userId, ...(csrf ? { csrf } : {}) }, { expiresIn: JWT_TTL_SECONDS, algorithm: 'HS256' });
  }

  // ---- who am I ----------------------------------------------------------------------------------------

  async me(userId: string) {
    const { rows } = await this.db.query('SELECT id, email, display_name, locale, platform_admin, totp_enabled_at, professional_registration FROM users WHERE id = $1', [userId]);
    const u = rows[0];
    if (!u) throw new AppError('UNAUTHORIZED', 401);
    const access = await listAccess(this.db, u);
    const tenants = await this.db.query('SELECT t.id, t.kind, t.name FROM tenant_admins ta JOIN tenants t ON t.id = ta.tenant_id WHERE ta.user_id = $1 ORDER BY t.name', [u.id]);
    return {
      user: { id: u.id, email: u.email, display_name: u.display_name, locale: u.locale, platform_admin: u.platform_admin, professional_registration: u.professional_registration },
      two_factor: { enabled: u.totp_enabled_at !== null, required: twoFactorRequiredFor(u, access) },
      /** Accounts the person administers, also when they have no company yet. */
      tenants: tenants.rows,
      memberships: access.map((a) => ({
        company_id: a.companyId,
        company_name: a.companyName,
        tenant_id: a.tenantId,
        role_id: a.roleId,
        role_name: a.roleName,
        source: a.source,
        permissions: a.permissions,
      })),
    };
  }

  // ---- one-time links: invitation and password reset ---------------------------------------------------

  /** A new link for the user; the raw token exists only in the e-mail. Earlier links of the same kind stop working. */
  async createLink(db: Queryable, userId: string, kind: 'invite' | 'reset', ttlMinutes: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await db.query("UPDATE auth_links SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL", [userId, kind]);
    await db.query("INSERT INTO auth_links (user_id, kind, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))", [userId, kind, sha256(token), ttlMinutes]);
    return token;
  }

  private adminUrl(path: string, token: string): string {
    return `${(process.env.ADMIN_URL ?? 'http://localhost:3100').replace(/\/+$/, '')}${path}?token=${encodeURIComponent(token)}`;
  }

  async sendInvite(db: Queryable, user: { id: string; email: string; display_name: string }, companyName: string): Promise<void> {
    const token = await this.createLink(db, user.id, 'invite', INVITE_VALID_HOURS * 60);
    await this.mail.send(user.email, inviteEmail({ name: user.display_name, companyName, url: this.adminUrl('/establecer-contrasena', token), validHours: INVITE_VALID_HOURS }));
  }

  /** Always succeeds from the caller's point of view: the answer must not reveal which e-mails have an account. */
  async forgotPassword(email: string): Promise<void> {
    const { rows } = await this.db.query("SELECT id, email, display_name FROM users WHERE email = $1 AND status = 'active'", [email.trim().toLowerCase()]);
    const user = rows[0];
    if (!user) return;
    const token = await this.createLink(this.db, user.id, 'reset', RESET_VALID_MINUTES);
    await this.mail.send(user.email, resetPasswordEmail({ name: user.display_name, url: this.adminUrl('/establecer-contrasena', token), validMinutes: RESET_VALID_MINUTES }));
  }

  /** Sets the password with an invitation or reset link. Activates an invited account. Ends every session of the user. */
  async setPassword(token: string, password: string): Promise<void> {
    await this.db.transaction(async (client) => {
      const link = await client.query(
        `UPDATE auth_links SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
        [sha256(token)],
      );
      const userId = link.rows[0]?.user_id;
      if (!userId) throw new AppError('LINK_INVALID', 400);
      const user = (await client.query('SELECT id, email, status FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0];
      if (!user || user.status === 'disabled') throw new AppError('LINK_INVALID', 400);
      this.assertPassword(password, user.email);
      const hash = await this.hashPassword(password);
      await client.query("UPDATE users SET password_hash = $2, status = 'active', password_changed_at = now() WHERE id = $1", [userId, hash]);
      await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
      await client.query('UPDATE auth_links SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [userId]);
    });
  }

  // ---- second factor -----------------------------------------------------------------------------------

  private key(): string {
    const key = totpKey();
    if (!key) throw new Error('TOTP_ENCRYPTION_KEY is not set');
    return key;
  }

  private secretOf(user: { id: string; totp_secret_enc: string | null }): Buffer | null {
    if (!user.totp_secret_enc) return null;
    return decryptSecret(this.key(), Buffer.from(user.totp_secret_enc, 'base64'), user.id);
  }

  /** Accepts a code once: a step at or before the last accepted one is refused (replay). */
  private async useTotp(user: { id: string; totp_secret_enc: string | null; totp_last_step: string | number | null }, code: string): Promise<boolean> {
    const secret = this.secretOf(user);
    if (!secret) return false;
    const last = user.totp_last_step === null ? null : Number(user.totp_last_step);
    const step = matchStep(secret, code.trim(), Date.now(), last);
    if (step === null) return false;
    const { rowCount } = await this.db.query('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)', [user.id, step]);
    return rowCount === 1;
  }

  private async useRecoveryCode(user: { id: string }, code: string): Promise<boolean> {
    if (!looksLikeRecovery(code)) return false;
    const hash = hashRecovery(this.key(), code);
    const { rowCount } = await this.db.query('UPDATE users SET recovery_codes_hash = array_remove(recovery_codes_hash, $2) WHERE id = $1 AND $2 = ANY(recovery_codes_hash)', [user.id, hash]);
    if (rowCount === 1) this.log.warn(`A recovery code was used by user ${user.id}`);
    return rowCount === 1;
  }

  async startTwoFactor(userId: string) {
    const user = (await this.db.query('SELECT id, email, totp_enabled_at FROM users WHERE id = $1', [userId])).rows[0];
    if (user.totp_enabled_at) throw new AppError('TWO_FACTOR_ALREADY_ENABLED', 409);
    const secret = newSecret();
    await this.db.query('UPDATE users SET totp_secret_enc = $2 WHERE id = $1', [userId, encryptSecret(this.key(), secret, userId).toString('base64')]);
    return { secret: base32Encode(secret), otpauth_uri: otpauthUri(secret, user.email) };
  }

  async enableTwoFactor(userId: string, code: string): Promise<{ recovery_codes: string[] }> {
    const user = (await this.db.query('SELECT id, totp_secret_enc, totp_enabled_at FROM users WHERE id = $1', [userId])).rows[0];
    if (user.totp_enabled_at) throw new AppError('TWO_FACTOR_ALREADY_ENABLED', 409);
    const secret = this.secretOf(user);
    if (!secret) throw new AppError('TWO_FACTOR_NOT_STARTED', 409);
    const step = matchStep(secret, code.trim(), Date.now(), null);
    if (step === null) throw new AppError('TWO_FACTOR_INVALID', 400);
    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await this.db.query('UPDATE users SET totp_enabled_at = now(), totp_last_step = $2, recovery_codes_hash = $3 WHERE id = $1', [userId, step, codes.map((c) => hashRecovery(this.key(), c))]);
    return { recovery_codes: codes };
  }

  async disableTwoFactor(userId: string, password: string, code: string): Promise<void> {
    const user = (await this.db.query('SELECT * FROM users WHERE id = $1', [userId])).rows[0];
    if (!user.totp_enabled_at) return;
    const access = await listAccess(this.db, user);
    if (twoFactorRequiredFor(user, access)) throw new AppError('TWO_FACTOR_MANDATORY', 403);
    if (!(await bcrypt.compare(password, user.password_hash))) throw new AppError('INVALID_CREDENTIALS', 401);
    const ok = looksLikeRecovery(code) ? await this.useRecoveryCode(user, code) : await this.useTotp(user, code);
    if (!ok) throw new AppError('TWO_FACTOR_INVALID', 400);
    await this.db.query("UPDATE users SET totp_secret_enc = NULL, totp_enabled_at = NULL, totp_last_step = NULL, recovery_codes_hash = '{}' WHERE id = $1", [userId]);
  }
}
