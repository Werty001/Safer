import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public, RequirePermission } from '../auth/auth.guard';
import { AppError } from '../i18n/app-error';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { MAX_EVIDENCE_BYTES } from '../storage/evidence.service';
import { DocumentsQuery, VoidDocumentDto } from './documents.dto';
import { DocumentsService } from './documents.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });
/** The public verification page: 30 requests a minute per client address. */
const verifyLimit = () => Throttle({ default: { limit: 30, ttl: 60_000 } });

@Controller('v1')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('companies/:id/documents')
  @RequirePermission('documents.view')
  list(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() q: DocumentsQuery) {
    return this.documents.list(ctx, id, q);
  }

  @Get('documents/:id')
  @RequirePermission('documents.view')
  async download(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Res() res: Response) {
    const { body, filename } = await this.documents.pdf(ctx, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.send(body);
  }

  @Post('documents/:id/void')
  @RequirePermission('documents.issue')
  @HttpCode(200)
  voidDocument(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: VoidDocumentDto) {
    return this.documents.void(ctx, id, dto.reason);
  }

  @Public()
  @verifyLimit()
  @Get('verify/:code')
  verify(@Param('code') code: string) {
    return this.documents.verify(code);
  }

  @Public()
  @verifyLimit()
  @Post('verify/:code/check')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_EVIDENCE_BYTES, files: 1 } }))
  check(@Param('code') code: string, @UploadedFile() file: { buffer: Buffer } | undefined) {
    if (!file?.buffer?.length) throw new AppError('EVIDENCE_REQUIRED', 400);
    return this.documents.check(code, file.buffer);
  }
}
