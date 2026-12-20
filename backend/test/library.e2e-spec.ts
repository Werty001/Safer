import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('hazard library (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let tenant: string;
  let company: string;
  let hse: string;
  let platform: string;
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const asCompany = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Lib Host') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Lib Host SA', '30-70000001-1') RETURNING id", [tenant])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    const jwt = app.get(JwtService);
    const hseId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'HSE', 'active') RETURNING id", [`lib-hse-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [hseId, tenant]);
    hse = jwt.sign({ sub: hseId });
    const platId = (await admin.query("INSERT INTO users (email, display_name, status, platform_admin, totp_enabled_at) VALUES ($1, 'Plat', 'active', true, now()) RETURNING id", [`lib-plat-${run}@example.org`])).rows[0].id;
    platform = jwt.sign({ sub: platId });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('seeds the gas distribution pack: 12 roles, each with at least 3 hazards and controls', async () => {
    const pack = (await http().get('/v1/library/packs/gas_distribution').set(bearer(hse)).expect(200)).body;
    expect(pack.draft).toBe(true);
    expect(pack.roles).toHaveLength(12);
    for (const role of pack.roles) {
      expect(role.hazards.length).toBeGreaterThanOrEqual(3);
      for (const h of role.hazards) expect(h.controls).toBeGreaterThan(0);
    }
    const industries = (await http().get('/v1/library/industries').set(bearer(hse)).expect(200)).body;
    expect(industries.map((i: { code: string }) => i.code)).toContain('gas_distribution');
  });

  it('refuses a control with an unknown hierarchy level', async () => {
    const code = `bad_${run}`;
    await http().post('/v1/library/hazards').set(bearer(platform)).send({ code, category_code: 'physical', name_es: 'Prueba', controls: [{ hierarchy: 'magic', description_es: 'x' }] }).expect(400);
    const { rows } = await admin.query('SELECT 1 FROM control_templates WHERE hierarchy NOT IN (\'elimination\',\'substitution\',\'engineering\',\'administrative\',\'ppe\')');
    expect(rows).toHaveLength(0);
  });

  it('applies the pack once: dry run counts, apply creates, applying twice creates nothing', async () => {
    const dry = (await http().post(`/v1/companies/${company}/apply-pack`).set(asCompany(hse)).send({ industry_code: 'gas_distribution', dry_run: true }).expect(201)).body;
    expect(dry.risk_profiles).toBe(12);
    expect(dry.hazards).toBeGreaterThan(20);
    expect(Number((await admin.query('SELECT count(*) FROM risk_profiles WHERE company_id = $1', [company])).rows[0].count)).toBe(0);
    const first = (await http().post(`/v1/companies/${company}/apply-pack`).set(asCompany(hse)).send({ industry_code: 'gas_distribution' }).expect(201)).body;
    expect(first).toMatchObject({ risk_profiles: 12, hazards: dry.hazards, controls: dry.controls });
    const again = (await http().post(`/v1/companies/${company}/apply-pack`).set(asCompany(hse)).send({ industry_code: 'gas_distribution' }).expect(201)).body;
    expect(again).toMatchObject({ risk_profiles: 0, hazards: 0, controls: 0, links: 0 });
    const profiles = (await http().get(`/v1/companies/${company}/risk-profiles`).set(asCompany(hse)).expect(200)).body;
    expect(profiles).toHaveLength(12);
    for (const p of profiles) expect(p.hazards).toBeGreaterThanOrEqual(3);
    const hazards = (await http().get(`/v1/companies/${company}/hazards`).set(asCompany(hse)).expect(200)).body;
    expect(hazards.length).toBe(first.hazards);
    expect(hazards.every((h: { update_pending: boolean }) => !h.update_pending)).toBe(true);
    await http().post(`/v1/companies/${company}/apply-pack`).set(asCompany(hse)).send({ industry_code: 'nope_pack' }).expect(404);
  });

  it('a library edit does not change the company copy, which shows a pending update it can accept', async () => {
    const lib = (await http().get('/v1/library/hazards?q=Ruido').set(bearer(hse)).expect(200)).body[0];
    const mine = (await http().get(`/v1/companies/${company}/hazards`).set(asCompany(hse)).expect(200)).body.find((h: { source_hazard_id: string }) => h.source_hazard_id === lib.id);
    await http().patch(`/v1/library/hazards/${lib.id}`).set(bearer(platform)).send({ name_es: 'Ruido y vibraciones (revisado)' }).expect(200);
    await http().post(`/v1/library/hazards/${lib.id}/controls`).set(bearer(platform)).send({ hierarchy: 'engineering', description_es: 'Cabina insonorizada.' }).expect(201);
    const after = (await http().get(`/v1/companies/${company}/hazards`).set(asCompany(hse)).expect(200)).body.find((h: { id: string }) => h.id === mine.id);
    expect(after.name_es).toBe(mine.name_es);
    expect(after.update_pending).toBe(true);
    const diff = (await http().get(`/v1/companies/${company}/hazards/${mine.id}/library-update`).set(asCompany(hse)).expect(200)).body;
    expect(diff.changes).toEqual([{ field: 'name_es', current: mine.name_es, library: 'Ruido y vibraciones (revisado)' }]);
    expect(diff.new_controls).toHaveLength(1);
    await http().post(`/v1/companies/${company}/hazards/${mine.id}/accept-library-update`).set(asCompany(hse)).expect(201);
    const done = (await http().get(`/v1/companies/${company}/hazards`).set(asCompany(hse)).expect(200)).body.find((h: { id: string }) => h.id === mine.id);
    expect(done.name_es).toBe('Ruido y vibraciones (revisado)');
    expect(done.update_pending).toBe(false);
    expect(done.controls).toBe(mine.controls + 1);
  });

  it('only a platform administrator edits the library, and a company never reads another one\'s copies', async () => {
    const lib = (await http().get('/v1/library/hazards?q=Ruido').set(bearer(hse)).expect(200)).body[0];
    await http().patch(`/v1/library/hazards/${lib.id}`).set(bearer(hse)).send({ name_es: 'Hack' }).expect(403);
    const otherTenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Lib Else') RETURNING id")).rows[0].id;
    const otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Lib Else SA', '30-70000002-2') RETURNING id", [otherTenant])).rows[0].id;
    const jwt = app.get(JwtService);
    const uid = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Else', 'active') RETURNING id", [`lib-else-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [uid, otherTenant]);
    const token = jwt.sign({ sub: uid });
    const theirs = (await http().get(`/v1/companies/${otherCompany}/hazards`).set({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(200)).body;
    expect(theirs).toHaveLength(0);
    await http().get(`/v1/companies/${company}/hazards`).set({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(404);
  });
});
