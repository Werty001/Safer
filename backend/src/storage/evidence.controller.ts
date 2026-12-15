import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { RequireCompany } from '../auth/auth.guard';
import { AppError } from '../i18n/app-error';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { EvidenceService, MAX_EVIDENCE_BYTES } from './evidence.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

function num(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

@Controller('v1/evidence')
export class EvidenceController {
  constructor(private readonly evidence: EvidenceService) {}

  /** multipart: `file` plus optional `captured_at`, `lat`, `lng`. Any member of the company may attach evidence. */
  @Post()
  @RequireCompany()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_EVIDENCE_BYTES, files: 1 } }))
  async upload(@Ctx() ctx: RequestContext, @UploadedFile() file: { buffer: Buffer } | undefined, @Body() fields: Record<string, string>) {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    if (!file) throw new AppError('EVIDENCE_REQUIRED', 400);
    const lat = num(fields?.lat);
    const lng = num(fields?.lng);
    if ((lat !== null && (lat < -90 || lat > 90)) || (lng !== null && (lng < -180 || lng > 180))) throw new AppError('EVIDENCE_INVALID', 400);
    const captured = fields?.captured_at ? new Date(fields.captured_at) : null;
    if (captured && Number.isNaN(captured.getTime())) throw new AppError('EVIDENCE_INVALID', 400);
    return this.evidence.upload({ companyId: ctx.companyId, tenantId: ctx.tenantId, userId: ctx.userId, body: file.buffer, capturedAt: captured, lat, lng });
  }

  @Get(':id')
  @RequireCompany()
  async get(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Res() res: Response) {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    const found = await this.evidence.download({ tenantId: ctx.tenantId, companyId: ctx.companyId }, id);
    if (!found) throw new NotFoundException();
    res.setHeader('Content-Type', found.contentType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(found.body);
  }
}
