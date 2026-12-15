import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/auth/mail.service';
import { LedgerService } from '../src/ledger/ledger.service';

describe('contractors (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let mail: MailService;
  let tenant: string;
  let company: string;
  let otherTenant: string;
  let otherCompany: string;
  let hse: string; // tenant administrator of the host
  let otherAdmin: string;
  let jwt: JwtService;
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const host = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const create = async (name: string, taxId: string, extra: object = {}) =>
    (await http().post(`/v1/companies/${company}/contractors`).set(host(hse)).send({ legal_name: name, tax_id: taxId, ...extra }).expect(201)).body;

  async function contractorAdmin(contractorId: string, name: string) {
    const email = `ca-${name}-${run}@example.org`;
    const res = await http().post(`/v1/contractors/${contractorId}/invite-admin`).set(host(hse)).send({ email, display_name: `Admin ${name}` }).expect(201);
    expect(mail.outbox.some((m) => m.to === email)).toBe(true);
    await admin.query("UPDATE users SET status = 'active' WHERE id = $1", [res.body.user_id]);
    return jwt.sign({ sub: res.body.user_id });
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Host') RETURNING id")).rows[0].id;
    otherTenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Elsewhere') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Host SA', '30-80000001-1') RETURNING id", [tenant])).rows[0].id;
    otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Else SA', '30-80000002-2') RETURNING id", [otherTenant])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    mail = app.get(MailService);
    jwt = app.get(JwtService);
    const mk = async (email: string, tenantId: string) => {
      const id = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Admin', 'active') RETURNING id", [email])).rows[0].id;
      await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [id, tenantId]);
      return jwt.sign({ sub: id });
    };
    hse = await mk(`ct-host-${run}@example.org`, tenant);
    otherAdmin = await mk(`ct-other-${run}@example.org`, otherTenant);
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('creates contractors, refuses a duplicate CUIT and reports the ART policy status', async () => {
    const expired = await create('Vencida SRL', '30-70000001-1', { art_insurer: 'ART Uno', art_policy_number: '123', art_policy_valid_until: '2020-01-31' });
    expect(expired).toMatchObject({ status: 'pending', art_status: 'expired', art_policy_valid_until: '2020-01-31' });
    const valid = await create('Vigente SRL', '30-70000002-2', { art_policy_valid_until: '2099-12-31' });
    expect(valid.art_status).toBe('valid');
    expect((await create('Sin dato SRL', '30-70000003-3')).art_status).toBe('missing');
    await http().post(`/v1/companies/${company}/contractors`).set(host(hse)).send({ legal_name: 'Otra', tax_id: '30-70000001-1' }).expect(409);
    const list = await http().get(`/v1/companies/${company}/contractors`).set(host(hse)).expect(200);
    expect(list.body.length).toBeGreaterThanOrEqual(3);
    const patched = await http().patch(`/v1/contractors/${expired.id}`).set(host(hse)).send({ art_policy_valid_until: '2099-01-01' }).expect(200);
    expect(patched.body.art_status).toBe('valid');
  });

  it('blocks only with a reason, records it in the ledger and can approve again', async () => {
    const c = await create('Bloqueable SA', '30-70000004-4');
    await http().post(`/v1/contractors/${c.id}/block`).set(host(hse)).send({}).expect(400);
    await http().post(`/v1/contractors/${c.id}/block`).set(host(hse)).send({ reason: '   ' }).expect(400);
    const blocked = await http().post(`/v1/contractors/${c.id}/block`).set(host(hse)).send({ reason: 'Póliza ART vencida' }).expect(201);
    expect(blocked.body.status).toBe('blocked');
    await http().post(`/v1/contractors/${c.id}/block`).set(host(hse)).send({ reason: 'otra vez' }).expect(409);
    await http().post(`/v1/contractors/${c.id}/approve`).set(host(hse)).send({}).expect(201);
    const history = await http().get(`/v1/records/contractor/${c.id}/history`).set(host(hse)).expect(200);
    expect(history.body.map((e: { action: string }) => e.action)).toEqual(['create', 'update', 'update']);
    expect(history.body[1].reason).toBe('Póliza ART vencida');
    expect(history.body[1].payload.status).toBe('blocked');
    expect(await app.get(LedgerService).verifyChain(company)).toMatchObject({ ok: true });
  });

  it('keeps a contractor administrator inside their own contractor', async () => {
    const a = await create('Contratista A', '30-70000005-5');
    const b = await create('Contratista B', '30-70000006-6');
    const tokenA = await contractorAdmin(a.id, 'a');
    const asA = { Authorization: `Bearer ${tokenA}`, 'X-Company-Id': company };
    const list = await http().get(`/v1/companies/${company}/contractors`).set(asA).expect(200);
    expect(list.body.map((x: { id: string }) => x.id)).toEqual([a.id]);
    await http().get(`/v1/contractors/${a.id}`).set(asA).expect(200);
    await http().get(`/v1/contractors/${b.id}`).set(asA).expect(404);
    await http().post(`/v1/companies/${company}/contractors`).set(asA).send({ legal_name: 'X', tax_id: '30-1' }).expect(403);
    await http().post(`/v1/contractors/${a.id}/block`).set(asA).send({ reason: 'x' }).expect(403);
    await http().post(`/v1/contractors/${b.id}/invite-admin`).set(asA).send({ email: `x-${run}@example.org`, display_name: 'X' }).expect(403);
    await http().get(`/v1/records/contractor/${b.id}/history`).set(asA).expect(403);
    // Asking for the same person twice is refused.
    await http().post(`/v1/contractors/${a.id}/invite-admin`).set(host(hse)).send({ email: `ca-a-${run}@example.org`, display_name: 'Admin a' }).expect(409);
  });

  it('shows nothing to a contractor administrator who is tied to no contractor', async () => {
    await create('Contratista C', '30-70000007-7');
    const id = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Suelto', 'active') RETURNING id", [`loose-${run}@example.org`])).rows[0].id;
    await admin.query("INSERT INTO memberships (user_id, company_id, role_id) VALUES ($1, $2, 'contractor_admin')", [id, company]);
    const list = await http().get(`/v1/companies/${company}/contractors`).set({ Authorization: `Bearer ${jwt.sign({ sub: id })}`, 'X-Company-Id': company }).expect(200);
    expect(list.body).toEqual([]);
  });

  it('does not let the generic user routes hand out the contractor role', async () => {
    await http().post(`/v1/companies/${company}/users`).set(host(hse)).send({ email: `gen-${run}@example.org`, display_name: 'Gen', role_id: 'contractor_admin' }).expect(403);
  });

  it('isolates hosts', async () => {
    const c = await create('Aislada SA', '30-70000008-8');
    const other = { Authorization: `Bearer ${otherAdmin}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany };
    await http().get(`/v1/contractors/${c.id}`).set(other).expect(404);
    await http().post(`/v1/contractors/${c.id}/block`).set(other).send({ reason: 'x' }).expect(404);
    await http().get(`/v1/companies/${company}/contractors`).set(other).expect(404);
    expect((await http().get(`/v1/companies/${otherCompany}/contractors`).set(other).expect(200)).body).toEqual([]);
  });
});
