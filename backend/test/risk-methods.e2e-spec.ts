import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { currentMethod } from '../src/risk-methods/risk-methods.service';
import { DbService } from '../src/db.service';

describe('risk methods (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let tenant: string;
  let company: string;
  let hse: string;
  let viewer: string;
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const h = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const list = async () => (await http().get('/v1/risk-methods').set(h(hse)).expect(200)).body as { id: string; code: string; built_in: boolean; current: boolean; version: number; definition: { levels: { key: string; label_es: string; min: number; max: number | null }[] } }[];
  const builtIn = async (code: string) => (await list()).find((m) => m.code === code)!;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Method Host') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Method Host SA', '30-80000001-1') RETURNING id", [tenant])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    const jwt = app.get(JwtService);
    const hseId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'HSE', 'active') RETURNING id", [`meth-hse-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [hseId, tenant]);
    hse = jwt.sign({ sub: hseId });
    const viewerId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Viewer', 'active') RETURNING id", [`meth-view-${run}@example.org`])).rows[0].id;
    await admin.query("INSERT INTO memberships (user_id, company_id, role_id) VALUES ($1, $2, 'viewer')", [viewerId, company]);
    viewer = jwt.sign({ sub: viewerId });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('offers the three built-in methods and defaults to the 5x5 matrix', async () => {
    const methods = await list();
    expect(methods.filter((m) => m.built_in).map((m) => m.code).sort()).toEqual(['iper_3x3', 'matrix_5x5', 'william_fine']);
    expect(methods.find((m) => m.current)!.code).toBe('matrix_5x5');
  });

  it('scores on the server from the method', async () => {
    const m5 = await builtIn('matrix_5x5');
    const r = await http().post(`/v1/risk-methods/${m5.id}/score`).set(h(viewer)).send({ factors: { probability: 4, severity: 5 } }).expect(201);
    expect(r.body).toMatchObject({ score: 20, version: 1, level: { label_es: 'Crítico' } });
    const fine = await builtIn('william_fine');
    const f = await http().post(`/v1/risk-methods/${fine.id}/score`).set(h(viewer)).send({ factors: { consequence: 50, exposure: 6, probability: 3 } }).expect(201);
    expect(f.body).toMatchObject({ score: 900, level: { label_es: 'Crítico' } });
    await http().post(`/v1/risk-methods/${m5.id}/score`).set(h(viewer)).send({ factors: { probability: 9, severity: 5 } }).expect(400);
  });

  it('copies a built-in into a custom method, rejects bad levels, and keeps old versions on edit', async () => {
    const m5 = await builtIn('matrix_5x5');
    const created = (await http().post(`/v1/companies/${company}/risk-methods`).set(h(hse)).send({ name_es: 'Nuestra matriz', copy_from: m5.id }).expect(201)).body;
    expect(created.version).toBe(1);
    const gap = JSON.parse(JSON.stringify(created.definition));
    gap.levels[1].min = 6;
    const bad = await http().patch(`/v1/risk-methods/${created.id}`).set(h(hse)).send({ definition: gap }).expect(400);
    expect(bad.body.code).toBe('RISK_LEVELS_INVALID');
    const next = JSON.parse(JSON.stringify(created.definition));
    next.levels[3].min = 15;
    next.levels[2].max = 15;
    const v2 = (await http().patch(`/v1/risk-methods/${created.id}`).set(h(hse)).send({ definition: next }).expect(200)).body;
    expect(v2.version).toBe(2);
    expect((await http().post(`/v1/risk-methods/${created.id}/score`).set(h(hse)).send({ factors: { probability: 3, severity: 5 } }).expect(201)).body).toMatchObject({ score: 15, version: 2, level: { label_es: 'Crítico' } });
    expect((await http().post(`/v1/risk-methods/${created.id}/score`).set(h(hse)).send({ factors: { probability: 3, severity: 5 }, version: 1 }).expect(201)).body).toMatchObject({ score: 15, version: 1, level: { label_es: 'Alto' } });
    expect(Number((await admin.query('SELECT count(*) FROM risk_method_versions WHERE method_id = $1', [created.id])).rows[0].count)).toBe(2);
    await http().patch(`/v1/risk-methods/${m5.id}`).set(h(hse)).send({ definition: next }).expect(409);
  });

  it('switches the company method without touching other methods, and only a manager can', async () => {
    const fine = await builtIn('william_fine');
    await http().put(`/v1/companies/${company}/risk-method`).set(h(viewer)).send({ risk_method_id: fine.id }).expect(403);
    await http().put(`/v1/companies/${company}/risk-method`).set(h(hse)).send({ risk_method_id: fine.id }).expect(200);
    expect((await list()).find((m) => m.current)!.code).toBe('william_fine');
    const db = app.get(DbService);
    const cur = await db.withContext({ tenantId: tenant, companyId: company }, (tx) => currentMethod(tx, company));
    expect(cur).toMatchObject({ id: fine.id, version: 1 });
    await http().put(`/v1/companies/${company}/risk-method`).set(h(hse)).send({ risk_method_id: '00000000-0000-4000-8000-000000000000' }).expect(404);
  });

  it('keeps one company\'s custom methods from another', async () => {
    const otherTenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Method Else') RETURNING id")).rows[0].id;
    const otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Method Else SA', '30-80000002-2') RETURNING id", [otherTenant])).rows[0].id;
    const uid = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Else', 'active') RETURNING id", [`meth-else-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [uid, otherTenant]);
    const token = app.get(JwtService).sign({ sub: uid });
    const theirs = (await http().get('/v1/risk-methods').set({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(200)).body;
    expect(theirs.filter((m: { built_in: boolean }) => !m.built_in)).toHaveLength(0);
    const mine = (await list()).find((m) => !m.built_in)!;
    await http().post(`/v1/risk-methods/${mine.id}/score`).set({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).send({ factors: {} }).expect(404);
  });
});
