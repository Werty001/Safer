import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { registerRecordEntity } from '../ledger/entities';
import { LedgerService } from '../ledger/ledger.service';
import type { RequestContext } from '../request-context';
import { EvidenceService } from '../storage/evidence.service';
import { hashPayload } from './payload-hash';
import { DrawnSignatureProvider, FirmaDigitalProvider } from './signature-provider';
import type { SignatureMethod, SignatureProvider, StrokeData } from './signature-provider';
import type { SignDto } from './signatures.dto';

registerRecordEntity('signature', 'documents.view');

const COLUMNS = `s.id, s.subject_type, s.subject_id, s.signer_type, s.signer_employee_id, s.signer_user_id, s.signer_name, s.signer_national_id, s.signer_professional_reg,
  s.method, s.image_evidence_file_id, encode(s.signed_payload_sha256, 'hex') AS signed_payload_sha256, s.statement_es, s.device_id, s.app_version, s.client_signed_at, s.signed_at,
  ST_Y(s.geo::geometry) AS lat, ST_X(s.geo::geometry) AS lng, s.geo_accuracy_m, s.provider_ref`;

@Injectable()
export class SignaturesService {
  private readonly providers = new Map<SignatureMethod, SignatureProvider>();

  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly evidence: EvidenceService,
  ) {
    this.register(new DrawnSignatureProvider());
    this.register(new FirmaDigitalProvider());
  }

  /** Adds or replaces the provider of its methods. A new provider needs no change in the modules that ask for signatures. */
  register(provider: SignatureProvider) {
    for (const m of provider.methods) this.providers.set(m, provider);
  }

  private scoped<T>(ctx: RequestContext, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  /** Who signs: the signed-in person for `user`, an employee of this company for `employee`. */
  private async signer(ctx: RequestContext, dto: SignDto) {
    if (dto.signer_type === 'user') {
      const { rows } = await this.db.query('SELECT id, display_name, national_id, professional_registration FROM users WHERE id = $1', [ctx.userId]);
      return { employeeId: null, userId: ctx.userId, name: rows[0].display_name as string, nationalId: (rows[0].national_id as string | null) ?? null, registration: (rows[0].professional_registration as string | null) ?? null };
    }
    if (!dto.employee_id) throw new AppError('SIGNER_REQUIRED', 400);
    const emp = await this.scoped(ctx, async (tx) => (await tx.query('SELECT id, first_name, last_name, national_id, cuil FROM employees WHERE id = $1 AND company_id = $2', [dto.employee_id, ctx.companyId])).rows[0]);
    if (!emp) throw new AppError('SIGNER_NOT_FOUND', 404);
    return { employeeId: emp.id as string, userId: null, name: `${emp.first_name} ${emp.last_name}`, nationalId: (emp.national_id ?? emp.cuil) as string, registration: null };
  }

  async sign(ctx: RequestContext, dto: SignDto, ip: string | null) {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    const provider = this.providers.get(dto.method);
    if (!provider) throw new AppError('SIGNATURE_METHOD_UNSUPPORTED', 501);
    const who = await this.signer(ctx, dto);
    const prepared = await provider.prepare({
      method: dto.method,
      strokeData: dto.stroke_data as StrokeData | undefined,
      imagePng: dto.image_png_base64 ? Buffer.from(dto.image_png_base64, 'base64') : undefined,
    });
    const image = prepared.imagePng ? await this.evidence.upload({ companyId: ctx.companyId, tenantId: ctx.tenantId, userId: ctx.userId, body: prepared.imagePng }) : null;
    const clientAt = dto.client_signed_at ? new Date(dto.client_signed_at) : new Date();
    if (Number.isNaN(clientAt.getTime())) throw new AppError('SIGNATURE_DATE_INVALID', 400);
    const geo = dto.geo ? `SRID=4326;POINT(${dto.geo.lng.toFixed(7)} ${dto.geo.lat.toFixed(7)})` : null;
    return this.scoped(ctx, async (tx) => {
      const id = randomUUID();
      await tx.query(
        `INSERT INTO signatures (id, company_id, subject_type, subject_id, signer_type, signer_employee_id, signer_user_id, signer_name, signer_national_id, signer_professional_reg, method,
           image_evidence_file_id, stroke_data, signed_payload_sha256, statement_es, device_id, app_version, client_signed_at, geo, geo_accuracy_m, ip, provider_ref)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
        [id, ctx.companyId, dto.subject_type ?? null, dto.subject_id ?? null, dto.signer_type, who.employeeId, who.userId, who.name, who.nationalId, who.registration, dto.method,
          image?.id ?? null, prepared.strokeData ? JSON.stringify(prepared.strokeData) : null, hashPayload(dto.payload), dto.statement_es, dto.device_id ?? null, dto.app_version ?? null,
          clientAt, geo, dto.geo?.accuracy_m ?? null, ip, prepared.providerRef],
      );
      const view = await this.row(tx, id);
      await this.ledger.append(tx, { companyId: ctx.companyId!, entity: 'signature', entityId: id, action: 'create', payload: view, actor: { type: 'user', userId: ctx.userId }, deviceId: dto.device_id ?? null, geo: dto.geo ? { lng: dto.geo.lng, lat: dto.geo.lat, accuracyM: dto.geo.accuracy_m ?? null } : null, clientCreatedAt: clientAt });
      return view;
    });
  }

  private async row(tx: PoolClient, id: string) {
    const { rows } = await tx.query(`SELECT ${COLUMNS} FROM signatures s WHERE s.id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  get(ctx: RequestContext, id: string) {
    return this.scoped(ctx, async (tx) => {
      const view = await this.row(tx, id);
      const { rows } = await tx.query('SELECT stroke_data FROM signatures WHERE id = $1', [id]);
      return { ...view, stroke_data: rows[0].stroke_data };
    });
  }

  listFor(ctx: RequestContext, subjectType: string, subjectId: string) {
    return this.scoped(ctx, async (tx) => (await tx.query(`SELECT ${COLUMNS} FROM signatures s WHERE s.company_id = $1 AND s.subject_type = $2 AND s.subject_id = $3 ORDER BY s.signed_at`, [ctx.companyId, subjectType, subjectId])).rows);
  }

  /** Does the record as it is now still match what the person signed? If not, the UI shows "Firma no corresponde a esta versión". */
  verifyPayload(ctx: RequestContext, id: string, payload: unknown) {
    return this.scoped(ctx, async (tx) => {
      const { rows } = await tx.query('SELECT signed_payload_sha256 FROM signatures WHERE id = $1', [id]);
      if (!rows[0]) throw new NotFoundException();
      return { matches: Buffer.compare(rows[0].signed_payload_sha256, hashPayload(payload)) === 0 };
    });
  }

  /** What a document (SF-016) prints next to a signature: image, name, DNI, matrícula, statement and time. */
  async forDocument(ctx: RequestContext, subjectType: string, subjectId: string) {
    const rows = await this.listFor(ctx, subjectType, subjectId);
    const blocks = [];
    for (const r of rows) {
      const file = r.image_evidence_file_id ? await this.evidence.download({ tenantId: ctx.tenantId, companyId: ctx.companyId! }, r.image_evidence_file_id) : null;
      blocks.push({ id: r.id as string, name: r.signer_name as string, national_id: r.signer_national_id as string | null, professional_registration: r.signer_professional_reg as string | null, statement: r.statement_es as string, signed_at: r.client_signed_at as Date, image_png: file?.body ?? null });
    }
    return blocks;
  }

  async setProfessionalRegistration(userId: string, registration: string) {
    await this.db.query('UPDATE users SET professional_registration = $2 WHERE id = $1', [userId, registration.trim() || null]);
    return { professional_registration: registration.trim() || null };
  }
}
