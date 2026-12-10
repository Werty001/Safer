import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';

// Needs the database built by test/global-setup.js (safer_test, PostGIS, all migrations).
describe('organisation (e2e)', () => {
  let app: INestApplication;
  let admin: Client; // superuser connection: seeds data and bypasses row-level security

  const ids = {} as Record<'tenantA' | 'tenantB' | 'tenantC' | 'companyA' | 'companyB' | 'companyC1' | 'companyC2' | 'siteB' | 'fieldWorkB', string>;

  // One person per tenant who administers it (a tenant administrator reaches every company of the tenant), and one platform administrator.
  const tokens = {} as Record<string, string>;
  const as = (tenant: string, company?: string) => {
    const headers: Record<string, string> = { Authorization: `Bearer ${tokens[tenant]}`, 'X-Tenant-Id': tenant };
    if (company) headers['X-Company-Id'] = company;
    return headers;
  };
  const asPlatform = (tenant: string) => ({ Authorization: `Bearer ${tokens.platform}`, 'X-Tenant-Id': tenant });
  const http = () => request(app.getHttpServer());
  const point = (lng: number, lat: number) => ({ type: 'Point', coordinates: [lng, lat] });
  const square = (lng: number, lat: number, d = 0.01) => ({
    type: 'Polygon',
    coordinates: [[[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d], [lng, lat]]],
  });

  async function insertTenant(kind: string, name: string) {
    return (await admin.query('INSERT INTO tenants (kind, name) VALUES ($1, $2) RETURNING id', [kind, name])).rows[0].id as string;
  }
  async function insertCompany(tenant: string, name: string, taxId: string) {
    return (await admin.query('INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, $2, $3) RETURNING id', [tenant, name, taxId])).rows[0].id as string;
  }

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    ids.tenantA = await insertTenant('company', 'Tenant A');
    ids.tenantB = await insertTenant('company', 'Tenant B');
    ids.tenantC = await insertTenant('consultancy', 'Consultora C');
    ids.companyA = await insertCompany(ids.tenantA, 'Empresa A', '30-00000001-1');
    ids.companyB = await insertCompany(ids.tenantB, 'Empresa B', '30-00000002-2');
    ids.companyC1 = await insertCompany(ids.tenantC, 'Cliente C1', '30-00000003-3');
    ids.companyC2 = await insertCompany(ids.tenantC, 'Cliente C2', '30-00000004-4');
    ids.siteB = (await admin.query("INSERT INTO sites (company_id, name) VALUES ($1, 'Planta B') RETURNING id", [ids.companyB])).rows[0].id;
    await admin.query("INSERT INTO areas (company_id, site_id, name) VALUES ($1, $2, 'Sector B')", [ids.companyB, ids.siteB]);
    ids.fieldWorkB = (
      await admin.query(
        "INSERT INTO field_works (company_id, name, start_date, planned_end_date) VALUES ($1, 'Obra B', '2026-01-01', '2026-12-31') RETURNING id",
        [ids.companyB],
      )
    ).rows[0].id;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const jwt = app.get(JwtService);
    for (const tenant of [ids.tenantA, ids.tenantB, ids.tenantC]) {
      const user = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Admin', 'active') RETURNING id", [`admin-${tenant}@example.org`])).rows[0].id;
      await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [user, tenant]);
      tokens[tenant] = jwt.sign({ sub: user });
    }
    const platform = (await admin.query("INSERT INTO users (email, display_name, status, platform_admin, totp_enabled_at) VALUES ('platform@example.org', 'Plataforma', 'active', true, now()) RETURNING id")).rows[0].id;
    tokens.platform = jwt.sign({ sub: platform });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  describe('authentication stub', () => {
    it('refuses a request without a tenant', async () => {
      await http().get('/v1/companies').expect(401);
    });
  });

  describe('isolation between companies', () => {
    it('answers 404 for every route of another company', async () => {
      const a = as(ids.tenantA, ids.companyA);
      await http().get(`/v1/sites/${ids.siteB}`).set(a).expect(404);
      await http().patch(`/v1/sites/${ids.siteB}`).set(a).send({ name: 'x' }).expect(404);
      await http().delete(`/v1/sites/${ids.siteB}`).set(a).expect(404);
      await http().get(`/v1/sites/${ids.siteB}/areas`).set(a).expect(404);
      await http().post(`/v1/sites/${ids.siteB}/areas`).set(a).send({ name: 'x' }).expect(404);
      await http().get(`/v1/field-works/${ids.fieldWorkB}`).set(a).expect(404);
      await http().patch(`/v1/field-works/${ids.fieldWorkB}`).set(a).send({ name: 'x' }).expect(404);
      await http().post(`/v1/field-works/${ids.fieldWorkB}/close`).set(a).send({}).expect(404);
      await http().get(`/v1/companies/${ids.companyB}`).set(a).expect(404);
      await http().patch(`/v1/companies/${ids.companyB}`).set(a).send({ legal_name: 'x' }).expect(404);
      await http().get(`/v1/companies/${ids.companyB}/sites`).set(a).expect(404);
      await http().post(`/v1/companies/${ids.companyB}/sites`).set(a).send({ name: 'x' }).expect(404);
      await http().get(`/v1/companies/${ids.companyB}/field-works`).set(a).expect(404);
      await http().post(`/v1/companies/${ids.companyB}/field-works`).set(a).send({ name: 'x', start_date: '2026-01-01', planned_end_date: '2026-02-01' }).expect(404);
    });

    it('answers 404 when the acting company belongs to another tenant', async () => {
      await http().get(`/v1/companies/${ids.companyB}/sites`).set(as(ids.tenantA, ids.companyB)).expect(404);
      await http().get(`/v1/sites/${ids.siteB}`).set(as(ids.tenantA, ids.companyB)).expect(404);
    });

    it('answers 404 for a malformed id', async () => {
      await http().get('/v1/sites/not-a-uuid').set(as(ids.tenantA, ids.companyA)).expect(404);
    });

    it('lists only the companies of the caller tenant', async () => {
      const a = await http().get('/v1/companies').set(as(ids.tenantA)).expect(200);
      expect(a.body.map((c: { id: string }) => c.id)).toEqual([ids.companyA]);
      const c = await http().get('/v1/companies').set(as(ids.tenantC)).expect(200);
      expect(c.body.map((x: { id: string }) => x.id).sort()).toEqual([ids.companyC1, ids.companyC2].sort());
    });

    it('lets a consultancy user switch between its companies and no others', async () => {
      await http().post(`/v1/companies/${ids.companyC1}/sites`).set(as(ids.tenantC, ids.companyC1)).send({ name: 'Sede C1' }).expect(201);
      await http().post(`/v1/companies/${ids.companyC2}/sites`).set(as(ids.tenantC, ids.companyC2)).send({ name: 'Sede C2' }).expect(201);
      const c1 = await http().get(`/v1/companies/${ids.companyC1}/sites`).set(as(ids.tenantC, ids.companyC1)).expect(200);
      expect(c1.body.map((s: { name: string }) => s.name)).toEqual(['Sede C1']);
      await http().get(`/v1/companies/${ids.companyA}/sites`).set(as(ids.tenantC, ids.companyA)).expect(404);
    });

    it('enforces row-level security in the database itself', async () => {
      const probe = async (tenant: string, company: string) => {
        await admin.query('BEGIN');
        try {
          await admin.query('SET LOCAL ROLE safer_app');
          await admin.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.company_id', $2, true)", [tenant, company]);
          return {
            sites: (await admin.query('SELECT company_id FROM sites')).rows.map((r) => r.company_id as string),
            areas: (await admin.query('SELECT company_id FROM areas')).rowCount,
            fieldWorks: (await admin.query('SELECT company_id FROM field_works')).rowCount,
            companies: (await admin.query('SELECT id FROM companies')).rows.map((r) => r.id as string),
          };
        } finally {
          await admin.query('ROLLBACK');
        }
      };
      const none = await probe('', '');
      expect(none).toEqual({ sites: [], areas: 0, fieldWorks: 0, companies: [] });
      const asA = await probe(ids.tenantA, ids.companyA);
      expect(asA.sites).not.toContain(ids.companyB);
      expect(asA.companies).toEqual([ids.companyA]);
      expect(asA.fieldWorks).toBe(0);
      const asB = await probe(ids.tenantB, ids.companyB);
      expect(asB.areas).toBe(1);
      expect(asB.fieldWorks).toBe(1);
    });

    it('blocks writes into another company and any delete', async () => {
      await admin.query('BEGIN');
      try {
        await admin.query('SET LOCAL ROLE safer_app');
        await admin.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.company_id', $2, true)", [ids.tenantA, ids.companyA]);
        await expect(admin.query("INSERT INTO sites (company_id, name) VALUES ($1, 'intruso')", [ids.companyB])).rejects.toThrow(/row-level security/);
      } finally {
        await admin.query('ROLLBACK');
      }
      await admin.query('BEGIN');
      try {
        await admin.query('SET LOCAL ROLE safer_app');
        await expect(admin.query('DELETE FROM sites')).rejects.toThrow(/permission denied/);
      } finally {
        await admin.query('ROLLBACK');
      }
    });
  });

  describe('companies', () => {
    it('requires X-Company-Id on company-scoped routes', async () => {
      const res = await http().get(`/v1/companies/${ids.companyA}/sites`).set(as(ids.tenantA)).expect(400);
      expect(res.body.code).toBe('COMPANY_REQUIRED');
    });

    it('lets only consultancies (or a platform admin) create companies', async () => {
      await http().post('/v1/companies').set(as(ids.tenantA)).send({ legal_name: 'Otra SA', tax_id: '30-99999999-9' }).expect(403);
      const created = await http().post('/v1/companies').set(as(ids.tenantC)).send({ legal_name: 'Cliente C3', tax_id: '30-00000005-5' }).expect(201);
      expect(created.body).toMatchObject({ legal_name: 'Cliente C3', country: 'AR', tenant_id: ids.tenantC });
      const dup = await http().post('/v1/companies').set(as(ids.tenantC)).send({ legal_name: 'Repetida', tax_id: '30-00000005-5' }).expect(409);
      expect(dup.body.code).toBe('COMPANY_TAX_ID_DUPLICATE');
      const admin2 = await http().post('/v1/companies').set(asPlatform(ids.tenantB)).send({ legal_name: 'Segunda B', tax_id: '30-00000006-6' }).expect(409);
      expect(admin2.body.code).toBe('TENANT_SINGLE_COMPANY');
    });

    it('rejects unknown fields and bad input with a Spanish message', async () => {
      const res = await http().post('/v1/companies').set(as(ids.tenantC)).send({ legal_name: '', tax_id: 'x', nope: 1 }).expect(400);
      expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', message: 'Los datos enviados no son válidos.' });
    });
  });

  describe('sites and areas', () => {
    const a = () => as(ids.tenantA, ids.companyA);
    let siteId: string;

    it('creates a site with GeoJSON and reads it back', async () => {
      const res = await http()
        .post(`/v1/companies/${ids.companyA}/sites`)
        .set(a())
        .send({ name: 'Planta Norte', code: 'PN', location: point(-58.38, -34.6), boundary: square(-58.39, -34.61) })
        .expect(201);
      siteId = res.body.id;
      expect(res.body.location).toEqual(point(-58.38, -34.6));
      expect(res.body.boundary.type).toBe('Polygon');
      const got = await http().get(`/v1/sites/${siteId}`).set(a()).expect(200);
      expect(got.body.name).toBe('Planta Norte');
    });

    it('rejects a location that is not a valid point', async () => {
      await http().post(`/v1/companies/${ids.companyA}/sites`).set(a()).send({ name: 'Mal', location: { type: 'Point', coordinates: [500, 0] } }).expect(400);
      await http().post(`/v1/companies/${ids.companyA}/sites`).set(a()).send({ name: 'Mal', location: square(0, 0) }).expect(400);
    });

    it('updates a site and clears its boundary', async () => {
      const res = await http().patch(`/v1/sites/${siteId}`).set(a()).send({ name: 'Planta Norte 2', boundary: null }).expect(200);
      expect(res.body).toMatchObject({ name: 'Planta Norte 2', boundary: null });
      expect(res.body.location).toEqual(point(-58.38, -34.6));
    });

    it('returns areas as a nested tree', async () => {
      const root = await http().post(`/v1/sites/${siteId}/areas`).set(a()).send({ name: 'Taller' }).expect(201);
      const child = await http().post(`/v1/sites/${siteId}/areas`).set(a()).send({ name: 'Soldadura', parent_area_id: root.body.id }).expect(201);
      await http().post(`/v1/sites/${siteId}/areas`).set(a()).send({ name: 'Grandchild', parent_area_id: child.body.id }).expect(201);
      const tree = await http().get(`/v1/sites/${siteId}/areas`).set(a()).expect(200);
      expect(tree.body).toHaveLength(1);
      expect(tree.body[0].children[0].children[0].name).toBe('Grandchild');
      const bad = await http().post(`/v1/sites/${siteId}/areas`).set(a()).send({ name: 'x', parent_area_id: '00000000-0000-4000-8000-000000000000' }).expect(400);
      expect(bad.body.code).toBe('PARENT_AREA_INVALID');
    });

    it('archives on DELETE and hides the site unless include_archived=true', async () => {
      await http().delete(`/v1/sites/${siteId}`).set(a()).expect(204);
      const list = await http().get(`/v1/companies/${ids.companyA}/sites`).set(a()).expect(200);
      expect(list.body.map((s: { id: string }) => s.id)).not.toContain(siteId);
      const all = await http().get(`/v1/companies/${ids.companyA}/sites?include_archived=true`).set(a()).expect(200);
      const archived = all.body.find((s: { id: string }) => s.id === siteId);
      expect(archived.archived_at).not.toBeNull();
      const row = await admin.query('SELECT 1 FROM sites WHERE id = $1', [siteId]);
      expect(row.rowCount).toBe(1); // never hard-deleted
    });
  });

  describe('field works', () => {
    const a = () => as(ids.tenantA, ids.companyA);
    const url = () => `/v1/companies/${ids.companyA}/field-works`;
    const make = (over: Record<string, unknown> = {}) =>
      http().post(url()).set(a()).send({ name: 'Obra', start_date: '2026-03-01', planned_end_date: '2026-06-30', status: 'active', ...over });

    it('rejects a planned end before the start with a stable code', async () => {
      const res = await make({ planned_end_date: '2026-02-28' }).expect(400);
      expect(res.body).toMatchObject({ code: 'FIELD_WORK_DATES_INVALID', message: 'La fecha de fin prevista no puede ser anterior a la fecha de inicio.' });
      await make({ start_date: '2026-02-30' }).expect(400);
    });

    it('filters by status, site, bbox and active_on', async () => {
      await make({ name: 'Temprana', start_date: '2026-01-01', planned_end_date: '2026-01-31', location: point(-58.4, -34.6) }).expect(201);
      await make({ name: 'Tardía', start_date: '2026-11-01', planned_end_date: '2026-12-31', status: 'planned', location: point(-60, -30) }).expect(201);
      const overrun = (await make({ name: 'Atrasada', start_date: '2026-01-01', planned_end_date: '2026-01-31' }).expect(201)).body;
      await http().post(`/v1/field-works/${overrun.id}/close`).set(a()).send({ actual_end_date: '2026-12-15' }).expect(200);

      const ids_ = async (qs: string) => (await http().get(`${url()}?${qs}`).set(a()).expect(200)).body.map((f: { name: string }) => f.name).sort();
      expect(await ids_('status=planned')).toEqual(['Tardía']);
      expect(await ids_('active_on=2026-01-15')).toEqual(['Atrasada', 'Temprana']);
      expect(await ids_('active_on=2026-02-01')).toEqual(['Atrasada']); // Temprana ended 31 Jan; Atrasada's actual end is 15 Dec
      expect(await ids_('active_on=2026-12-20')).toEqual(['Tardía']); // Atrasada closed on the 15th
      expect(await ids_('bbox=-59,-35,-58,-34')).toEqual(['Temprana']);
      expect(await ids_('bbox=-61,-31,-59,-29')).toEqual(['Tardía']);
      await http().get(`${url()}?bbox=1,2,3`).set(a()).expect(400);
      await http().get(`${url()}?active_on=2026-02-30`).set(a()).expect(400);
    });

    it('closes with today as default, and a closed field work is locked except for reopening', async () => {
      const fw = (await make({ name: 'Cierre' }).expect(201)).body;
      const closed = await http().post(`/v1/field-works/${fw.id}/close`).set(a()).send({}).expect(200);
      expect(closed.body.status).toBe('closed');
      expect(closed.body.actual_end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const again = await http().post(`/v1/field-works/${fw.id}/close`).set(a()).send({}).expect(409);
      expect(again.body.code).toBe('FIELD_WORK_ALREADY_CLOSED');
      const edit = await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ name: 'Otro nombre' }).expect(409);
      expect(edit.body.code).toBe('FIELD_WORK_CLOSED');
      await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ status: 'closed' }).expect(400);
      const reopened = await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ status: 'active' }).expect(200);
      expect(reopened.body).toMatchObject({ status: 'active', actual_end_date: null });
      await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ name: 'Ahora sí' }).expect(200);
    });

    it('rejects a close date before the start and a site of another company', async () => {
      const fw = (await make({ name: 'Fechas' }).expect(201)).body;
      const res = await http().post(`/v1/field-works/${fw.id}/close`).set(a()).send({ actual_end_date: '2026-01-01' }).expect(400);
      expect(res.body.code).toBe('FIELD_WORK_END_BEFORE_START');
      const bad = await make({ site_id: ids.siteB }).expect(400);
      expect(bad.body.code).toBe('SITE_INVALID');
    });

    it('validates date changes against the stored dates', async () => {
      const fw = (await make({ name: 'Cambios' }).expect(201)).body;
      await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ planned_end_date: '2026-01-01' }).expect(400);
      await http().patch(`/v1/field-works/${fw.id}`).set(a()).send({ planned_end_date: '2026-09-01', status: 'suspended' }).expect(200);
    });
  });
});
