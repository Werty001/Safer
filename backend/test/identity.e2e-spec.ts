import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/auth/mail.service';
import { codeAt, stepAt } from '../src/twofactor/totp';
import { decryptSecret, totpKey } from '../src/twofactor/keys';

describe('identity (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let mail: MailService;
  let jwt: JwtService;
  const ids = {} as Record<'tenant' | 'other' | 'company' | 'companyTwo' | 'otherCompany', string>;
  const PASSWORD = 'una-clave-larga-123';
  const http = () => request(app.getHttpServer());
  const bearer = (token: string, company?: string) => ({ Authorization: `Bearer ${token}`, ...(company ? { 'X-Company-Id': company } : {}) });

  async function seedUser(email: string, opts: { role?: string; company?: string; password?: string; admin?: boolean } = {}) {
    const hash = await bcrypt.hash(opts.password ?? PASSWORD, 4);
    const id = (await admin.query("INSERT INTO users (email, display_name, status, password_hash) VALUES ($1, $2, 'active', $3) RETURNING id", [email, email.split('@')[0], hash])).rows[0].id as string;
    if (opts.role) await admin.query('INSERT INTO memberships (user_id, company_id, role_id) VALUES ($1, $2, $3)', [id, opts.company ?? ids.company, opts.role]);
    return id;
  }
  const login = (email: string, extra: object = {}) => http().post('/v1/auth/login').send({ email, password: PASSWORD, client: 'app', ...extra });
  async function tokenFor(email: string) {
    const res = await login(email).expect(200);
    return res.body.access_token as string;
  }
  const lastMail = (to: string) => [...mail.outbox].reverse().find((m) => m.to === to);
  const linkToken = (to: string) => decodeURIComponent((lastMail(to)?.text.match(/token=([^\s]+)/) ?? [])[1] ?? '');

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    ids.tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('consultancy', 'Consultora') RETURNING id")).rows[0].id;
    ids.other = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('consultancy', 'Otra consultora') RETURNING id")).rows[0].id;
    ids.company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Empresa Uno', '30-11111111-1') RETURNING id", [ids.tenant])).rows[0].id;
    ids.companyTwo = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Empresa Dos', '30-22222222-2') RETURNING id", [ids.tenant])).rows[0].id;
    ids.otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Ajena', '30-33333333-3') RETURNING id", [ids.other])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    mail = app.get(MailService);
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  describe('invitation to first sign-in', () => {
    it('invites by e-mail, sets the password from the link, signs in and reads /me', async () => {
      await seedUser('jefe@example.org', { role: 'hse_manager' });
      const boss = await tokenFor('jefe@example.org');

      const invited = await http().post(`/v1/companies/${ids.company}/users`).set(bearer(boss, ids.company)).send({ email: 'Ana@Example.org', display_name: 'Ana Pérez', role_id: 'auditor' }).expect(201);
      expect(invited.body).toMatchObject({ email: 'ana@example.org', role_id: 'auditor', invited: true });

      const mailed = lastMail('ana@example.org');
      expect(mailed?.subject).toContain('Te invitaron a Safer');
      expect(mailed?.text).toContain('72 horas');
      expect(mailed?.text).toContain('/establecer-contrasena?token=');

      await login('ana@example.org').expect(401); // no password yet
      await http().post('/v1/auth/reset-password').send({ token: linkToken('ana@example.org'), password: 'corta' }).expect(400);
      await http().post('/v1/auth/reset-password').send({ token: linkToken('ana@example.org'), password: PASSWORD }).expect(204);
      await http().post('/v1/auth/reset-password').send({ token: linkToken('ana@example.org'), password: PASSWORD }).expect(400); // one use

      const res = await login('ana@example.org').expect(200);
      expect(res.body.access_token).toBeDefined();
      expect(res.body.refresh_token).toBeDefined();
      const me = await http().get('/v1/me').set(bearer(res.body.access_token)).expect(200);
      expect(me.body.user.email).toBe('ana@example.org');
      expect(me.body.memberships).toHaveLength(1);
      expect(me.body.memberships[0]).toMatchObject({ company_id: ids.company, role_id: 'auditor', role_name: 'Auditor' });
      expect(me.body.memberships[0].permissions).toContain('audits.run');
      expect(me.body.memberships[0].permissions).not.toContain('users.manage');
    });

    it('refuses a duplicate membership and an unknown or restricted role', async () => {
      const boss = await tokenFor('jefe@example.org');
      const h = bearer(boss, ids.company);
      await http().post(`/v1/companies/${ids.company}/users`).set(h).send({ email: 'ana@example.org', display_name: 'Ana', role_id: 'viewer' }).expect(409);
      await http().post(`/v1/companies/${ids.company}/users`).set(h).send({ email: 'x@example.org', display_name: 'X', role_id: 'no_existe' }).expect(400);
      const res = await http().post(`/v1/companies/${ids.company}/users`).set(h).send({ email: 'x@example.org', display_name: 'X', role_id: 'platform_admin' }).expect(403);
      expect(res.body.code).toBe('ROLE_NOT_ASSIGNABLE');
      await http().post(`/v1/companies/${ids.companyTwo}/users`).set(h).send({ email: 'y@example.org', display_name: 'Y', role_id: 'viewer' }).expect(404); // not a member there
    });

    it('lets a person who works in two companies keep one login', async () => {
      await seedUser('dos@example.org', { role: 'viewer', company: ids.company });
      await admin.query("INSERT INTO memberships (user_id, company_id, role_id) SELECT id, $1, 'supervisor' FROM users WHERE email = 'dos@example.org'", [ids.companyTwo]);
      const token = await tokenFor('dos@example.org');
      const me = await http().get('/v1/me').set(bearer(token)).expect(200);
      expect(me.body.memberships.map((m: any) => m.role_id).sort()).toEqual(['supervisor', 'viewer']);
    });
  });

  describe('sign-in', () => {
    it('answers the same for a wrong password and an unknown e-mail, in Spanish', async () => {
      const wrong = await http().post('/v1/auth/login').send({ email: 'jefe@example.org', password: 'incorrecta-123', client: 'app' }).expect(401);
      const unknown = await http().post('/v1/auth/login').send({ email: 'nadie@example.org', password: 'incorrecta-123', client: 'app' }).expect(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body).toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'El correo o la contraseña no son correctos.' });
    });

    it('refuses a disabled account and a missing or forged token', async () => {
      const id = await seedUser('baja@example.org', { role: 'viewer' });
      const token = await tokenFor('baja@example.org');
      await admin.query("UPDATE users SET status = 'disabled' WHERE id = $1", [id]);
      await login('baja@example.org').expect(401);
      await http().get('/v1/me').set(bearer(token)).expect(401);
      await http().get('/v1/me').expect(401);
      await http().get('/v1/me').set(bearer('no.es.un-token')).expect(401);
      await http().get('/v1/me').set(bearer(jwt.sign({ sub: id }, { secret: 'otra-clave-0123456789abcdef0123456789' }))).expect(401);
    });

    it('rotates refresh tokens and revokes the family when an old one comes back', async () => {
      await seedUser('rota@example.org', { role: 'viewer' });
      const first = (await login('rota@example.org').expect(200)).body;
      const second = (await http().post('/v1/auth/refresh').send({ client: 'app', refresh_token: first.refresh_token }).expect(200)).body;
      expect(second.refresh_token).not.toBe(first.refresh_token);
      await http().get('/v1/me').set(bearer(second.access_token)).expect(200);

      // The previous token is within the grace window: a lost response can be retried.
      await http().post('/v1/auth/refresh').send({ client: 'app', refresh_token: first.refresh_token }).expect(200);
      // After the grace it is a stolen copy: refused, and the whole sign-in ends.
      await admin.query("UPDATE refresh_tokens SET used_at = now() - interval '5 minutes' WHERE used_at IS NOT NULL");
      await http().post('/v1/auth/refresh').send({ client: 'app', refresh_token: first.refresh_token }).expect(401);
      await http().post('/v1/auth/refresh').send({ client: 'app', refresh_token: second.refresh_token }).expect(401);
    });

    it('signs out by ending the refresh token', async () => {
      await seedUser('sale@example.org', { role: 'viewer' });
      const s = (await login('sale@example.org').expect(200)).body;
      await http().post('/v1/auth/logout').send({ client: 'app', refresh_token: s.refresh_token }).expect(204);
      await http().post('/v1/auth/refresh').send({ client: 'app', refresh_token: s.refresh_token }).expect(401);
    });
  });

  describe('browser session', () => {
    it('uses httpOnly cookies and demands the CSRF token on writes', async () => {
      await seedUser('web@example.org', { role: 'hse_manager' });
      const res = await http().post('/v1/auth/login').send({ email: 'web@example.org', password: PASSWORD }).expect(200);
      const cookies = (res.headers['set-cookie'] as unknown as string[]).map((c) => c.split(';')[0]);
      expect(res.headers['set-cookie'].join(' ')).toMatch(/HttpOnly/);
      expect(res.body.access_token).toBeUndefined();
      const cookie = cookies.join('; ');
      const csrf = res.body.csrf as string;

      await http().get('/v1/me').set('Cookie', cookie).expect(200);
      const write = { email: 'nuevo@example.org', display_name: 'Nuevo', role_id: 'viewer' };
      await http().post(`/v1/companies/${ids.company}/users`).set('Cookie', cookie).set('X-Company-Id', ids.company).send(write).expect(403);
      await http().post(`/v1/companies/${ids.company}/users`).set('Cookie', cookie).set('X-Company-Id', ids.company).set('X-CSRF-Token', 'otro').send(write).expect(403);
      await http().post(`/v1/companies/${ids.company}/users`).set('Cookie', cookie).set('X-Company-Id', ids.company).set('X-CSRF-Token', csrf).set('Origin', 'https://evil.example.org').send(write).expect(403);
      await http().post(`/v1/companies/${ids.company}/users`).set('Cookie', cookie).set('X-Company-Id', ids.company).set('X-CSRF-Token', csrf).set('Origin', 'http://localhost:3000').send(write).expect(201);

      // Refresh from the cookie, only from an allowed origin.
      await http().post('/v1/auth/refresh').set('Cookie', cookie).send({}).expect(403);
      const refreshed = await http().post('/v1/auth/refresh').set('Cookie', cookie).set('Origin', 'http://localhost:3000').send({}).expect(200);
      expect(refreshed.body.csrf).toBe(csrf);
      const out = await http().post('/v1/auth/logout').set('Cookie', cookie).set('Origin', 'http://localhost:3000').send({}).expect(204);
      expect(out.headers['set-cookie'].join(' ')).toContain('Max-Age=0');
    });
  });

  describe('password reset', () => {
    it('never reveals whether an e-mail has an account, and a reset ends every session', async () => {
      await seedUser('olvido@example.org', { role: 'viewer' });
      const old = await tokenFor('olvido@example.org');
      const before = mail.outbox.length;
      await http().post('/v1/auth/forgot-password').send({ email: 'nadie-de-nada@example.org' }).expect(204);
      expect(mail.outbox.length).toBe(before);
      await http().post('/v1/auth/forgot-password').send({ email: 'olvido@example.org' }).expect(204);
      expect(lastMail('olvido@example.org')?.text).toContain('60 minutos');
      await new Promise((r) => setTimeout(r, 1100)); // a password change ends sessions older than its second
      await http().post('/v1/auth/reset-password').send({ token: linkToken('olvido@example.org'), password: 'otra-clave-nueva-9' }).expect(204);
      await http().get('/v1/me').set(bearer(old)).expect(401);
      await login('olvido@example.org').expect(401);
      await http().post('/v1/auth/login').send({ email: 'olvido@example.org', password: 'otra-clave-nueva-9', client: 'app' }).expect(200);
    });

    it('refuses an expired link', async () => {
      await seedUser('vence@example.org', { role: 'viewer' });
      await http().post('/v1/auth/forgot-password').send({ email: 'vence@example.org' }).expect(204);
      await admin.query("UPDATE auth_links SET expires_at = now() - interval '1 minute'");
      const res = await http().post('/v1/auth/reset-password').send({ token: linkToken('vence@example.org'), password: PASSWORD }).expect(400);
      expect(res.body.code).toBe('LINK_INVALID');
    });
  });

  describe('permissions and companies', () => {
    it('answers 403 without the permission and 404 for a company where the person has no role', async () => {
      await seedUser('mira@example.org', { role: 'viewer' });
      const t = await tokenFor('mira@example.org');
      await http().get(`/v1/companies/${ids.company}/users`).set(bearer(t, ids.company)).expect(200); // viewers may look
      await http().post(`/v1/companies/${ids.company}/users`).set(bearer(t, ids.company)).send({ email: 'q@example.org', display_name: 'Q', role_id: 'viewer' }).expect(403);
      await seedUser('obrero@example.org', { role: 'worker' });
      const w = await tokenFor('obrero@example.org');
      await http().get(`/v1/companies/${ids.company}/users`).set(bearer(w, ids.company)).expect(403);
      await http().get(`/v1/companies/${ids.companyTwo}/users`).set(bearer(t, ids.companyTwo)).expect(404);
      await http().get(`/v1/companies/${ids.otherCompany}/users`).set(bearer(t, ids.otherCompany)).expect(404);
      await http().get(`/v1/companies/${ids.company}/sites`).set(bearer(t, ids.company)).expect(200);
      await http().get(`/v1/companies/${ids.company}/sites`).set(bearer(t)).expect(400); // tenant-level without administration
      await http().post(`/v1/companies/${ids.company}/sites`).set(bearer(t, ids.company)).send({ name: 'No' }).expect(403);
    });

    it('shows a member of a consultancy only their own company, never the consultancy\u2019s other clients', async () => {
      const t = await tokenFor('jefe@example.org');
      const list = await http().get('/v1/companies').set(bearer(t, ids.company)).expect(200);
      expect(list.body.map((c: any) => c.id)).toEqual([ids.company]);
      await http().get(`/v1/companies/${ids.companyTwo}`).set(bearer(t, ids.company)).expect(404);
      await http().patch(`/v1/companies/${ids.companyTwo}`).set(bearer(t, ids.company)).send({ legal_name: 'Cambiada' }).expect(404);
      await http().patch(`/v1/companies/${ids.company}`).set(bearer(t, ids.company)).send({ legal_name: 'Empresa Uno SA' }).expect(200);
      await http().post('/v1/companies').set(bearer(t, ids.company)).send({ legal_name: 'Nueva', tax_id: '30-44444444-4' }).expect(403);
    });

    it('lets a tenant administrator act in every company of the tenant and nowhere else', async () => {
      const id = await seedUser('consultor@example.org');
      await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [id, ids.tenant]);
      const t = await tokenFor('consultor@example.org');
      await http().get(`/v1/companies/${ids.company}/users`).set(bearer(t, ids.company)).expect(200);
      await http().get(`/v1/companies/${ids.companyTwo}/users`).set(bearer(t, ids.companyTwo)).expect(200);
      await http().get(`/v1/companies/${ids.otherCompany}/users`).set(bearer(t, ids.otherCompany)).expect(404);
      const me = await http().get('/v1/me').set(bearer(t)).expect(200);
      expect(me.body.memberships.map((m: any) => m.company_id).sort()).toEqual([ids.company, ids.companyTwo].sort());
    });

    it('does not let the path company differ from the acting company', async () => {
      const t = await tokenFor('jefe@example.org');
      await http().get(`/v1/companies/${ids.companyTwo}/users`).set(bearer(t, ids.company)).expect(404);
    });
  });

  describe('role changes and custom roles', () => {
    it('changes a role and records who, before and after', async () => {
      const boss = await tokenFor('jefe@example.org');
      const target = (await admin.query("SELECT id FROM users WHERE email = 'ana@example.org'")).rows[0].id;
      const res = await http().patch(`/v1/memberships/${target}/${ids.company}`).set(bearer(boss, ids.company)).send({ role_id: 'supervisor' }).expect(200);
      expect(res.body.role_id).toBe('supervisor');
      const ev = (await admin.query("SELECT * FROM identity_events WHERE action = 'membership.role_changed' AND subject_user_id = $1", [target])).rows[0];
      expect(ev.before).toEqual({ role_id: 'auditor' });
      expect(ev.after).toEqual({ role_id: 'supervisor' });
      expect(ev.actor_user_id).toBeTruthy();
      await http().patch(`/v1/memberships/${target}/${ids.company}`).set(bearer(boss, ids.company)).send({ role_id: 'nope' }).expect(400);
      const self = (await admin.query("SELECT id FROM users WHERE email = 'jefe@example.org'")).rows[0].id;
      await http().patch(`/v1/memberships/${self}/${ids.company}`).set(bearer(boss, ids.company)).send({ role_id: 'viewer' }).expect(403);
    });

    it('creates, edits and deletes a custom role, and never touches system roles', async () => {
      const boss = await tokenFor('jefe@example.org');
      const h = bearer(boss, ids.company);
      const created = await http().post('/v1/roles').set(h).send({ name: 'Inspector de obra', permissions: ['audits.view', 'audits.run', 'audits.run'] }).expect(201);
      expect(created.body).toMatchObject({ name: 'Inspector de obra', permissions: ['audits.view', 'audits.run'], is_system: false });
      const id = created.body.id as string;
      await http().post('/v1/roles').set(h).send({ name: 'inspector DE obra', permissions: ['audits.view'] }).expect(409);
      await http().post('/v1/roles').set(h).send({ name: 'Mala', permissions: ['no.existe'] }).expect(400);
      await http().post('/v1/roles').set(h).send({ name: 'Vacía', permissions: [] }).expect(400);
      await http().patch(`/v1/roles/${id}`).set(h).send({ permissions: ['audits.view', 'actions.view'] }).expect(200);

      const list = await http().get('/v1/roles').set(h).expect(200);
      expect(list.body.filter((r: any) => r.is_system)).toHaveLength(7);
      expect(list.body.find((r: any) => r.id === id).permissions).toEqual(['audits.view', 'actions.view']);

      const sys = await http().patch('/v1/roles/viewer').set(h).send({ name: 'Otra cosa' }).expect(403);
      expect(sys.body.code).toBe('ROLE_IS_SYSTEM');
      await http().delete('/v1/roles/viewer').set(h).expect(403);

      // Assign it, then it cannot be deleted; unassign by changing the role and it can.
      const worker = await http().post(`/v1/companies/${ids.company}/users`).set(h).send({ email: 'insp@example.org', display_name: 'Insp', role_id: id }).expect(201);
      await http().delete(`/v1/roles/${id}`).set(h).expect(409);
      await http().patch(`/v1/memberships/${worker.body.user_id}/${ids.company}`).set(h).send({ role_id: 'viewer' }).expect(200);
      await http().delete(`/v1/roles/${id}`).set(h).expect(204);
      await http().delete(`/v1/roles/${id}`).set(h).expect(404);
    });

    it('keeps one tenant’s custom roles from another and stops escalation', async () => {
      const boss = await tokenFor('jefe@example.org');
      const custom = (await http().post('/v1/roles').set(bearer(boss, ids.company)).send({ name: 'Solo del tenant', permissions: ['audits.view'] }).expect(201)).body.id;
      const otherAdmin = await seedUser('otro-jefe@example.org', { role: 'hse_manager', company: ids.otherCompany });
      expect(otherAdmin).toBeTruthy();
      const t2 = await tokenFor('otro-jefe@example.org');
      const h2 = bearer(t2, ids.otherCompany);
      expect((await http().get('/v1/roles').set(h2).expect(200)).body.find((r: any) => r.id === custom)).toBeUndefined();
      await http().patch(`/v1/roles/${custom}`).set(h2).send({ name: 'Robado' }).expect(404);
      await http().post(`/v1/companies/${ids.otherCompany}/users`).set(h2).send({ email: 'z@example.org', display_name: 'Z', role_id: custom }).expect(400);

      // A role editor cannot grant what they do not hold.
      await admin.query("INSERT INTO roles (id, tenant_id, name, permissions, is_system) VALUES ('r_editor', $1, 'Editor de roles', ARRAY['roles.manage','users.view'], false)", [ids.tenant]);
      await seedUser('editor@example.org', { role: 'r_editor' });
      const te = await tokenFor('editor@example.org');
      const res = await http().post('/v1/roles').set(bearer(te, ids.company)).send({ name: 'Ascenso', permissions: ['users.manage'] }).expect(403);
      expect(res.body.code).toBe('ROLE_PERMISSION_ESCALATION');
    });

    it('serves the permission catalogue with Spanish labels to signed-in users only', async () => {
      await http().get('/v1/permissions').expect(401);
      const t = await tokenFor('jefe@example.org');
      const res = await http().get('/v1/permissions').set(bearer(t)).expect(200);
      expect(res.body.length).toBeGreaterThan(20);
      expect(res.body.find((p: any) => p.key === 'users.manage')).toMatchObject({ module: 'Usuarios', label: 'Gestionar usuarios' });
    });
  });

  describe('second factor', () => {
    const codeFor = async (email: string) => {
      const u = (await admin.query('SELECT id, totp_secret_enc FROM users WHERE email = $1', [email])).rows[0];
      const secret = decryptSecret(totpKey() as string, Buffer.from(u.totp_secret_enc, 'base64'), u.id) as Buffer;
      return (offsetSteps = 0) => codeAt(secret, stepAt(Date.now()) + offsetSteps);
    };

    it('is set up with a code, asked for at sign-in, accepts a recovery code once, and replays are refused', async () => {
      await seedUser('dosfa@example.org', { role: 'viewer' });
      const t = await tokenFor('dosfa@example.org');
      const setup = await http().post('/v1/auth/2fa/setup').set(bearer(t)).expect(200);
      expect(setup.body.otpauth_uri).toContain('otpauth://totp/Safer:');
      await http().post('/v1/auth/2fa/enable').set(bearer(t)).send({ code: '000000' }).expect(400);
      const code = await codeFor('dosfa@example.org');
      const enabled = await http().post('/v1/auth/2fa/enable').set(bearer(t)).send({ code: code() }).expect(200);
      expect(enabled.body.recovery_codes).toHaveLength(10);

      const needs = await login('dosfa@example.org').expect(401);
      expect(needs.body.code).toBe('TWO_FACTOR_REQUIRED');
      await login('dosfa@example.org', { totp_code: '123456' }).expect(401);
      // The code used to enable is already spent; the next step's code works once.
      await login('dosfa@example.org', { totp_code: code(1) }).expect(200);
      await login('dosfa@example.org', { totp_code: code(1) }).expect(401);

      const recovery = enabled.body.recovery_codes[0] as string;
      await login('dosfa@example.org', { recovery_code: recovery }).expect(200);
      await login('dosfa@example.org', { recovery_code: recovery }).expect(401);
      const me = await http().get('/v1/me').set(bearer(t)).expect(200);
      expect(me.body.two_factor).toEqual({ enabled: true, required: false });
    });

    it('is mandatory for platform administrators and, after a week, for HSE managers', async () => {
      const root = await seedUser('root@example.org');
      await admin.query('UPDATE users SET platform_admin = true WHERE id = $1', [root]);
      const rt = await tokenFor('root@example.org');
      const blocked = await http().get(`/v1/companies/${ids.company}/users`).set(bearer(rt, ids.company)).expect(403);
      expect(blocked.body.code).toBe('TWO_FACTOR_SETUP_REQUIRED');
      await http().get('/v1/me').set(bearer(rt)).expect(200); // setting it up must stay possible
      await http().post('/v1/auth/2fa/setup').set(bearer(rt)).expect(200);

      const fresh = await tokenFor('jefe@example.org');
      await http().get(`/v1/companies/${ids.company}/users`).set(bearer(fresh, ids.company)).expect(200); // inside the grace period
      await admin.query("UPDATE memberships SET created_at = now() - interval '8 days' WHERE user_id = (SELECT id FROM users WHERE email = 'jefe@example.org')");
      const late = await http().get(`/v1/companies/${ids.company}/users`).set(bearer(fresh, ids.company)).expect(403);
      expect(late.body.code).toBe('TWO_FACTOR_SETUP_REQUIRED');
    });

    it('cannot be switched off while the role requires it', async () => {
      await seedUser('gerente@example.org', { role: 'hse_manager' });
      const t = await tokenFor('gerente@example.org');
      await http().post('/v1/auth/2fa/setup').set(bearer(t)).expect(200);
      const code = await codeFor('gerente@example.org');
      await http().post('/v1/auth/2fa/enable').set(bearer(t)).send({ code: code() }).expect(200);
      const res = await http().post('/v1/auth/2fa/disable').set(bearer(t)).send({ password: PASSWORD, code: code(1) }).expect(403);
      expect(res.body.code).toBe('TWO_FACTOR_MANDATORY');
    });
  });
});
