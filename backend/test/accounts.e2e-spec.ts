import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/auth/mail.service';

describe('accounts (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let mail: MailService;
  let platform: string;
  let platformNoTotp: string;
  let ordinary: string;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const run = Date.now().toString(36);

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    mail = app.get(MailService);
    const jwt = app.get(JwtService);
    const mk = async (email: string, platformAdmin: boolean, totp: boolean) =>
      jwt.sign({ sub: (await admin.query(`INSERT INTO users (email, display_name, status, platform_admin, totp_enabled_at) VALUES ($1, 'Test', 'active', $2, ${totp ? 'now()' : 'NULL'}) RETURNING id`, [email, platformAdmin])).rows[0].id });
    platform = await mk(`acc-platform-${run}@example.org`, true, true);
    platformNoTotp = await mk(`acc-notp-${run}@example.org`, true, false);
    ordinary = await mk(`acc-ordinary-${run}@example.org`, false, false);
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('refuses everyone who is not a platform administrator with a second factor', async () => {
    await http().get('/v1/accounts').expect(401);
    await http().get('/v1/accounts').set(bearer(ordinary)).expect(403);
    await http().post('/v1/accounts').set(bearer(ordinary)).send({}).expect(403);
    await http().get('/v1/accounts').set(bearer(platformNoTotp)).expect(403);
  });

  it('creates a consultancy, invites its administrator and lets them create a client company', async () => {
    const email = `consultora-${run}@example.org`;
    const res = await http().post('/v1/accounts').set(bearer(platform)).send({ kind: 'consultancy', name: `Consultora ${run}`, admin_email: email, admin_name: 'Ana Consultora' }).expect(201);
    expect(res.body).toMatchObject({ kind: 'consultancy', company_id: null, admin: { email, invited: true } });
    expect([...mail.outbox].reverse().find((m) => m.to === email)).toBeDefined();

    const list = await http().get('/v1/accounts').set(bearer(platform)).expect(200);
    const row = list.body.find((a: { id: string }) => a.id === res.body.id);
    expect(row).toMatchObject({ companies: 0, admins: [{ email }] });

    // The new administrator has no company yet, but sees the account in /me and acts through X-Tenant-Id.
    const adminId = res.body.admin.user_id;
    await admin.query("UPDATE users SET status = 'active' WHERE id = $1", [adminId]);
    const token = app.get(JwtService).sign({ sub: adminId });
    const me = await http().get('/v1/me').set(bearer(token)).expect(200);
    expect(me.body.memberships).toEqual([]);
    expect(me.body.tenants).toEqual([{ id: res.body.id, kind: 'consultancy', name: `Consultora ${run}` }]);
    const company = await http().post('/v1/companies').set({ ...bearer(token), 'X-Tenant-Id': res.body.id }).send({ legal_name: 'Cliente Uno SA', tax_id: `30-${run}-1` }).expect(201);
    expect(company.body.legal_name).toBe('Cliente Uno SA');
    await http().post('/v1/companies').set({ ...bearer(token), 'X-Tenant-Id': res.body.id }).send({ legal_name: 'Otro SA', tax_id: `30-${run}-1` }).expect(409);
  });

  it('creates a company account with its single company', async () => {
    const email = `empresa-${run}@example.org`;
    const body = { kind: 'company', name: `Empresa ${run}`, admin_email: email, admin_name: 'Beto Empresa', company: { legal_name: `Empresa ${run} SA`, tax_id: `33-${run}-9` } };
    const res = await http().post('/v1/accounts').set(bearer(platform)).send(body).expect(201);
    expect(res.body.company_id).toEqual(expect.any(String));
    await http().post('/v1/accounts').set(bearer(platform)).send({ kind: 'company', name: 'Sin empresa', admin_email: `z-${run}@example.org`, admin_name: 'Z' }).expect(400);
  });
});
