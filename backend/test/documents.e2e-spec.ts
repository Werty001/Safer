import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DocumentsService } from '../src/documents/documents.service';
import { publicPerson } from '../src/documents/mask';
import type { RequestContext } from '../src/request-context';

describe('documents (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let tenant: string;
  let company: string;
  let userId: string;
  let hse: string;
  let ctx: RequestContext;
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const h = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const subject = '33333333-3333-4333-8333-333333333333';
  const body = (n = 1) => ({ title: 'Constancia de prueba', sections: [{ heading: 'Datos', rows: [['Trabajador', 'Juan Pérez'], ['Entrega', String(n)]] as [string, string][], paragraphs: ['Texto de la constancia con acentos: áéíóú ñ.'] }] });
  const pdf = async (id: string) => (await http().get(`/v1/documents/${id}`).set(h(hse)).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200)).body as Buffer;

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Doc Host') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Doc Host SA', '30-90000001-1') RETURNING id", [tenant])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    userId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'HSE', 'active') RETURNING id", [`doc-hse-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [userId, tenant]);
    hse = app.get(JwtService).sign({ sub: userId });
    ctx = { userId, tenantId: tenant, companyId: company, permissions: new Set(), platformAdmin: false, tenantWide: true, roleId: null, contractorCompanyId: null } as unknown as RequestContext;
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('issues a PDF with its own verification code and a ledger event', async () => {
    const doc = await app.get(DocumentsService).issue(ctx, { kind: 'generic', subjectType: 'test', subjectId: subject, publicSubject: publicPerson('Juan Pérez', '30123456'), body: body() });
    expect(doc.verification_code).toMatch(/^[2-9A-HJKMNP-Z]{10}$/);
    expect(doc.version).toBe(1);
    expect(doc.url).toContain(doc.verification_code);
    const file = await pdf(doc.id);
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
    expect(doc.sha256).toBe(require('node:crypto').createHash('sha256').update(file).digest('hex'));
    const history = (await http().get(`/v1/records/document/${doc.id}/history`).set(h(hse)).expect(200)).body;
    expect(history).toHaveLength(1);
  });

  it('the public page confirms the exact PDF, rejects one changed by one byte, and shows nothing private', async () => {
    const doc = await app.get(DocumentsService).issue(ctx, { kind: 'generic', subjectType: 'test', subjectId: '44444444-4444-4444-8444-444444444444', publicSubject: publicPerson('Juan Pérez', '30123456'), body: body() });
    const page = (await http().get(`/v1/verify/${doc.verification_code}`).expect(200)).body;
    expect(page).toMatchObject({ kind: 'generic', company_name: 'Doc Host SA', subject: 'J*** P*** · DNI ***456', version: 1, status: 'valid' });
    const text = JSON.stringify(page);
    expect(text).not.toMatch(/@|30123456|Juan|Pérez/);
    const file = await pdf(doc.id);
    const ok = await http().post(`/v1/verify/${doc.verification_code.toLowerCase()}/check`).attach('file', file, 'a.pdf').expect(200);
    expect(ok.body.match).toBe(true);
    const tampered = Buffer.from(file);
    tampered[tampered.length - 10] ^= 1;
    const bad = await http().post(`/v1/verify/${doc.verification_code}/check`).attach('file', tampered, 'a.pdf').expect(200);
    expect(bad.body.match).toBe(false);
    await http().get('/v1/verify/AAAAAAAAAA').expect(404);
    await http().get('/v1/verify/xyz').expect(404);
  });

  it('a new version supersedes the old one, which stays verifiable and shows "superseded"', async () => {
    const svc = app.get(DocumentsService);
    const subj = '55555555-5555-4555-8555-555555555555';
    const v1 = await svc.issue(ctx, { kind: 'generic', subjectType: 'test', subjectId: subj, publicSubject: 'A*** B***', body: body(1) });
    const v2 = await svc.issue(ctx, { kind: 'generic', subjectType: 'test', subjectId: subj, publicSubject: 'A*** B***', body: body(2) });
    expect(v2.version).toBe(2);
    const old = (await http().get(`/v1/verify/${v1.verification_code}`).expect(200)).body;
    expect(old).toMatchObject({ status: 'superseded', superseded_by_version: 2 });
    expect(JSON.stringify(old)).not.toContain(v2.verification_code);
    expect((await http().get(`/v1/verify/${v2.verification_code}`).expect(200)).body.status).toBe('valid');
    const match = await http().post(`/v1/verify/${v1.verification_code}/check`).attach('file', await pdf(v1.id), 'a.pdf').expect(200);
    expect(match.body.match).toBe(true);
  });

  it('voiding writes a ledger event and shows "voided"; it needs a reason', async () => {
    const doc = await app.get(DocumentsService).issue(ctx, { kind: 'generic', subjectType: 'test', subjectId: '66666666-6666-4666-8666-666666666666', publicSubject: 'X*** Y***', body: body() });
    await http().post(`/v1/documents/${doc.id}/void`).set(h(hse)).send({}).expect(400);
    await http().post(`/v1/documents/${doc.id}/void`).set(h(hse)).send({ reason: 'Emitido por error' }).expect(200);
    expect((await http().get(`/v1/verify/${doc.verification_code}`).expect(200)).body.status).toBe('voided');
    await http().post(`/v1/documents/${doc.id}/void`).set(h(hse)).send({ reason: 'Otra vez' }).expect(409);
    const history = (await http().get(`/v1/records/document/${doc.id}/history`).set(h(hse)).expect(200)).body;
    expect(history.map((e: { action: string }) => e.action)).toEqual(['create', 'void']);
  });

  it('lists documents of the company only, and refuses an unknown kind', async () => {
    const list = (await http().get(`/v1/companies/${company}/documents?kind=generic`).set(h(hse)).expect(200)).body;
    expect(list.length).toBeGreaterThanOrEqual(4);
    await expect(app.get(DocumentsService).issue(ctx, { kind: 'nope', subjectType: 't', subjectId: subject, publicSubject: 'x', body: body() })).rejects.toThrow();
  });

  it('answers 429 after 30 verification requests a minute from one address', async () => {
    process.env.DISABLE_THROTTLE = 'false';
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 32; i++) statuses.push((await http().get('/v1/verify/BBBBBBBBBB')).status);
      expect(statuses.slice(0, 30).every((s) => s === 404)).toBe(true);
      expect(statuses.slice(30)).toEqual([429, 429]);
    } finally {
      process.env.DISABLE_THROTTLE = 'true';
    }
  });
});
