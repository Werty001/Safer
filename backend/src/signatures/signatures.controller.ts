import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { RequirePermission } from '../auth/auth.guard';
import { AppError } from '../i18n/app-error';
import { CurrentUser, Ctx } from '../request-context';
import type { AuthUser, RequestContext } from '../request-context';
import { ProfessionalRegistrationDto, SignDto, VerifyPayloadDto } from './signatures.dto';
import { SignaturesService } from './signatures.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class SignaturesController {
  constructor(private readonly signatures: SignaturesService) {}

  @Post('signatures')
  @RequirePermission('self.sign')
  sign(@Ctx() ctx: RequestContext, @Body() dto: SignDto, @Req() req: { ip?: string }) {
    return this.signatures.sign(ctx, dto, req.ip ?? null);
  }

  @Get('signatures')
  @RequirePermission('documents.view')
  list(@Ctx() ctx: RequestContext, @Query('subject_type') type?: string, @Query('subject_id') id?: string) {
    if (!type || !id) throw new AppError('VALIDATION_ERROR', 400);
    return this.signatures.listFor(ctx, type, id);
  }

  @Get('signatures/:id')
  @RequirePermission('documents.view')
  get(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.signatures.get(ctx, id);
  }

  @Post('signatures/:id/verify')
  @RequirePermission('documents.view')
  @HttpCode(200)
  verify(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: VerifyPayloadDto) {
    return this.signatures.verifyPayload(ctx, id, dto.payload);
  }

  @Put('me/professional-registration')
  setRegistration(@CurrentUser() user: AuthUser, @Body() dto: ProfessionalRegistrationDto) {
    return this.signatures.setProfessionalRegistration(user.id, dto.registration);
  }
}
