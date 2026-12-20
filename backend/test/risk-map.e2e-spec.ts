import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('risk map (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let tenant: string;
  let company: string;
  let otherCompany: string;
  let hse: string;
  let viewer: string;
  let site: string;
  let area: string;
  let fieldWork: string;
  let hazards: { id: string; name_es: string }[];
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const h = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const base = () => `/v1/companies/${company}`;
  const create = async (body: Record<string, unknown>) => (await http().post(`${base()}/risk-assessments`).set(h(hse)).send(body).expect(201)).body;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('consultancy', 'Map Host') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Map Host SA', '30-80000011-1') RETURNING id", [tenant])).rows[0].id;
    otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Other Map SA', '30-80000012-1') RETURNING id", [tenant])).rows[0].id;
    site = (await admin.query("INSERT INTO sites (company_id, name) VALUES ($1, 'Planta Norte') RETURNING id", [company])).rows[0].id;
    area = (await admin.query("INSERT INTO areas (company_id, site_id, name) VALUES ($1, $2, 'Sala de válvulas') RETURNING id", [company, site])).rows[0].id;
    fieldWork = (await admin.query("INSERT INTO field_works (company_id, name, start_date, planned_end_date) VALUES ($1, 'Obra de red', '2026-01-01', '2026-12-31') RETURNING id", [company])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    const jwt = app.get(JwtService);
    const hseId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'HSE', 'active') RETURNING id", [`map-hse-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [hseId, tenant]);
    hse = jwt.sign({ sub: hseId });
    const viewerId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Viewer', 'active') RETURNING id", [`map-view-${run}@example.org`])).rows[0].id;
    await admin.query("INSERT INTO memberships (user_id, company_id, role_id) VALUES ($1, $2, 'viewer')", [viewerId, company]);
    viewer = jwt.sign({ sub: viewerId });
    await http().post(`${base()}/apply-pack`).set(h(hse)).send({ industry_code: 'gas_distribution' }).expect(201);
    hazards = (await http().get(`${base()}/hazards`).set(h(hse)).expect(200)).body;
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('scores on the server from the company method and ignores nothing the client could forge', async () => {
    const a = await create({ scope_type: 'site', scope_id: site, hazard_id: hazards[0].id, activity_es: 'Purga de líneas', factors: { probability: 4, severity: 5 }, residual_factors: { probability: 2, severity: 5 } });
    expect(a).toMatchObject({ status: 'draft', score: 20, version: 1, level: { key: 'critical', label_es: 'Crítico' }, residual_score: 10, residual_level: { key: 'high' } });
    await http().post(`${base()}/risk-assessments`).set(h(hse)).send({ scope_type: 'site', scope_id: site, hazard_id: hazards[0].id, factors: { probability: 1, severity: 1 }, score: 1, level_key: 'low' }).expect(400);
    await http().post(`${base()}/risk-assessments`).set(h(hse)).send({ scope_type: 'site', scope_id: site, hazard_id: hazards[0].id, factors: { probability: 9, severity: 1 } }).expect(400);
  });

  it('refuses a scope or hazard of another company and viewers writing', async () => {
    const foreignSite = (await admin.query("INSERT INTO sites (company_id, name) VALUES ($1, 'Ajena') RETURNING id", [otherCompany])).rows[0].id;
    await http().post(`${base()}/risk-assessments`).set(h(hse)).send({ scope_type: 'site', scope_id: foreignSite, hazard_id: hazards[0].id, factors: { probability: 1, severity: 1 } }).expect(404);
    await http().post(`${base()}/risk-assessments`).set(h(hse)).send({ scope_type: 'site', scope_id: site, hazard_id: '00000000-0000-4000-8000-000000000000', factors: { probability: 1, severity: 1 } }).expect(404);
    await http().post(`${base()}/risk-assessments`).set(h(viewer)).send({ scope_type: 'site', scope_id: site, hazard_id: hazards[0].id, factors: { probability: 1, severity: 1 } }).expect(403);
    await http().get(`${base()}/risk-assessments`).set(h(viewer)).expect(200);
  });

  it('approving writes a ledger event and editing an approved assessment supersedes it with a new version', async () => {
    const a = await create({ scope_type: 'area', scope_id: area, hazard_id: hazards[1].id, factors: { probability: 3, severity: 3 } });
    await http().post(`/v1/risk-assessments/${a.id}/controls`).set(h(hse)).send({ hierarchy: 'engineering', description_es: 'Ventilación forzada', verification_es: 'Medir el caudal' }).expect(201);
    const approved = (await http().post(`/v1/risk-assessments/${a.id}/approve`).set(h(hse)).expect(201)).body;
    expect(approved.status).toBe('approved');
    expect(approved.approved_at).toBeTruthy();
    const due = new Date(approved.review_due).getTime();
    expect(due).toBeGreaterThan(Date.now() + 360 * 86400000);
    const history = (await http().get(`/v1/records/risk_assessment/${a.id}/history`).set(h(hse)).expect(200)).body;
    expect(history.map((e: { action: string }) => e.action)).toEqual(['create']);
    await http().post(`/v1/risk-assessments/${a.id}/approve`).set(h(hse)).expect(409);
    await http().post(`/v1/risk-assessments/${a.id}/controls`).set(h(hse)).send({ hierarchy: 'ppe', description_es: 'Guantes' }).expect(409);

    const v2 = (await http().patch(`/v1/risk-assessments/${a.id}`).set(h(hse)).send({ factors: { probability: 4, severity: 3 } }).expect(200)).body;
    expect(v2).toMatchObject({ status: 'draft', version: 2, supersedes_id: a.id, score: 12, controls_count: 1 });
    expect((await http().get(`/v1/risk-assessments/${a.id}`).set(h(hse)).expect(200)).body.status).toBe('approved');
    await http().patch(`/v1/risk-assessments/${a.id}`).set(h(hse)).send({ activity_es: 'otra' }).expect(409);
    await http().post(`/v1/risk-assessments/${v2.id}/approve`).set(h(hse)).expect(201);
    expect((await http().get(`/v1/risk-assessments/${a.id}`).set(h(hse)).expect(200)).body.status).toBe('superseded');
    await http().patch(`/v1/risk-assessments/${a.id}`).set(h(hse)).send({ activity_es: 'otra' }).expect(409);
    const old = (await http().get(`/v1/records/risk_assessment/${a.id}/history`).set(h(hse)).expect(200)).body;
    expect(old.map((e: { action: string }) => e.action)).toEqual(['create', 'update']);

    const live = (await http().get(`${base()}/risk-assessments?scope_type=area&scope_id=${area}`).set(h(hse)).expect(200)).body;
    expect(live.map((r: { id: string }) => r.id)).toEqual([v2.id]);
    const all = (await http().get(`${base()}/risk-assessments?scope_type=area&scope_id=${area}&status=superseded`).set(h(hse)).expect(200)).body;
    expect(all.map((r: { id: string }) => r.id)).toEqual([a.id]);
  });

  it('follows up a control on an approved assessment without a new version, and keeps the content frozen', async () => {
    const a = await create({ scope_type: 'field_work', scope_id: fieldWork, hazard_id: hazards[2].id, factors: { probability: 2, severity: 4 } });
    const c = (await http().post(`/v1/risk-assessments/${a.id}/controls`).set(h(hse)).send({ hierarchy: 'ppe', description_es: 'Arnés', ppe_item_type_id: '11111111-1111-4111-8111-111111111111' }).expect(201)).body;
    expect(c.status).toBe('planned');
    await http().post(`/v1/risk-assessments/${a.id}/approve`).set(h(hse)).expect(201);
    await http().patch(`/v1/controls/${c.id}`).set(h(hse)).send({ description_es: 'Otro' }).expect(409);
    const done = (await http().patch(`/v1/controls/${c.id}`).set(h(hse)).send({ status: 'in_place', due_date: '2027-03-01' }).expect(200)).body;
    expect(done).toMatchObject({ status: 'in_place', due_date: '2027-03-01' });
    const history = (await http().get(`/v1/records/risk_assessment/${a.id}/history`).set(h(hse)).expect(200)).body;
    expect(history.map((e: { action: string }) => e.action)).toEqual(['create', 'update']);
    const got = (await http().get(`/v1/risk-assessments/${a.id}`).set(h(hse)).expect(200)).body;
    expect(got).toMatchObject({ controls_count: 1, controls_in_place: 1, controls_by_hierarchy: { ppe: 1 } });
  });

  it('filters the map by site (with its areas), area, field work and profile, counts levels and flags overdue reviews', async () => {
    const siteMap = (await http().get(`${base()}/risk-map?scope_type=site&scope_id=${site}`).set(h(hse)).expect(200)).body;
    expect(siteMap.total).toBe(2); // the site assessment plus the area's live version
    const areaMap = (await http().get(`${base()}/risk-map?scope_type=area&scope_id=${area}`).set(h(hse)).expect(200)).body;
    expect(areaMap.total).toBe(1);
    expect(areaMap.inherent).toEqual([{ key: 'high', label_es: 'Alto', color: '#e8782a', count: 1 }]);
    const workMap = (await http().get(`${base()}/risk-map?scope_type=field_work&scope_id=${fieldWork}`).set(h(hse)).expect(200)).body;
    expect(workMap.total).toBe(1);
    expect(workMap.heatmap.inherent).toEqual([{ x: 2, y: 4, count: 1 }]);
    expect(workMap.overdue).toBe(0);

    await admin.query("UPDATE risk_assessments SET review_due = current_date - 1 WHERE scope_id = $1 AND status = 'approved'", [fieldWork]);
    const late = (await http().get(`${base()}/risk-map?scope_type=field_work&scope_id=${fieldWork}`).set(h(hse)).expect(200)).body;
    expect(late.overdue).toBe(1);
    expect(late.assessments[0].review_overdue).toBe(true);

    const profile = (await http().post(`${base()}/risk-profiles`).set(h(hse)).send({ code: `tecnico_${run}`, name_es: 'Técnico de red' }).expect(201)).body;
    const pa = await create({ scope_type: 'risk_profile', scope_id: profile.id, hazard_id: hazards[3].id, factors: { probability: 1, severity: 2 } });
    const profileMap = (await http().get(`${base()}/risk-map?scope_type=risk_profile&scope_id=${profile.id}`).set(h(hse)).expect(200)).body;
    expect(profileMap.assessments.map((r: { id: string }) => r.id)).toEqual([pa.id]);
    const byLevel = (await http().get(`${base()}/risk-assessments?level=critical`).set(h(hse)).expect(200)).body;
    expect(byLevel.every((r: { level_key: string; residual_level_key: string | null }) => (r.residual_level_key ?? r.level_key) === 'critical')).toBe(true);
    const byHazard = (await http().get(`${base()}/risk-assessments?hazard_id=${hazards[3].id}`).set(h(hse)).expect(200)).body;
    expect(byHazard).toHaveLength(1);
  });

  it('colours places by their worst residual level', async () => {
    const places = (await http().get(`${base()}/risk-map/places`).set(h(hse)).expect(200)).body;
    const s = places.sites.find((x: { id: string }) => x.id === site);
    expect(s.assessments).toBe(2);
    expect(s.worst_level.key).toBe('high'); // residual 10 (site) and 12 (area) are both high
    const w = places.field_works.find((x: { id: string }) => x.id === fieldWork);
    expect(w).toMatchObject({ assessments: 1, overdue: 1, worst_level: { key: 'moderate' } });
  });

  it('manages risk profiles: unique code, hazards, holders and the PPE its controls ask for', async () => {
    const profile = (await http().post(`${base()}/risk-profiles`).set(h(hse)).send({ code: `soldador_${run}`, name_es: 'Soldador', description_es: 'Trabajos en caliente' }).expect(201)).body;
    await http().post(`${base()}/risk-profiles`).set(h(hse)).send({ code: `soldador_${run}`, name_es: 'Otro' }).expect(409);
    await http().post(`/v1/risk-profiles/${profile.id}/hazards`).set(h(hse)).send({ hazard_id: hazards[0].id, default_probability: 3, default_severity: 4 }).expect(201);
    const emp = (await admin.query("INSERT INTO employees (company_id, first_name, last_name, cuil) VALUES ($1, 'Ana', 'Pérez', '20123456780') RETURNING id", [company])).rows[0].id;
    await admin.query("INSERT INTO employee_risk_profiles (company_id, employee_id, risk_profile_id, assigned_from) VALUES ($1, $2, $3, current_date - 1)", [company, emp, profile.id]);
    const ppe = '22222222-2222-4222-8222-222222222222';
    const a = await create({ scope_type: 'risk_profile', scope_id: profile.id, hazard_id: hazards[0].id, factors: { probability: 3, severity: 4 } });
    await http().post(`/v1/risk-assessments/${a.id}/controls`).set(h(hse)).send({ hierarchy: 'ppe', description_es: 'Careta', ppe_item_type_id: ppe }).expect(201);
    await http().post(`/v1/risk-assessments/${a.id}/approve`).set(h(hse)).expect(201);
    const detail = (await http().get(`/v1/risk-profiles/${profile.id}`).set(h(hse)).expect(200)).body;
    expect(detail.hazards).toHaveLength(1);
    expect(detail.employees.map((e: { last_name: string }) => e.last_name)).toEqual(['Pérez']);
    expect(detail.ppe_item_type_ids).toEqual([ppe]);
    const archived = (await http().patch(`/v1/risk-profiles/${profile.id}`).set(h(hse)).send({ archived: true }).expect(200)).body;
    expect(archived.archived_at).toBeTruthy();
    const listed = (await http().get(`${base()}/risk-profiles`).set(h(hse)).expect(200)).body;
    expect(listed.find((p: { id: string }) => p.id === profile.id)).toBeUndefined();
  });

  it('cannot reach another company through an id', async () => {
    const other = (await admin.query("INSERT INTO risk_profiles (company_id, code, name_es) VALUES ($1, 'ajeno', 'Ajeno') RETURNING id", [otherCompany])).rows[0].id;
    await http().get(`/v1/risk-profiles/${other}`).set(h(hse)).expect(404);
    await http().get(`/v1/companies/${otherCompany}/risk-map`).set(h(hse)).expect(404);
  });
});
