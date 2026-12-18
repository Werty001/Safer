import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequirePermission } from '../auth/auth.guard';
import { AppError } from '../i18n/app-error';
import { Ctx } from '../request-context';
import type { RequestContext } from '../request-context';
import { AddWorkplaceDto, AssignRiskProfileDto, CreateEmployeeDto, EmployeeQuery, EndRiskProfileDto, TerminateEmployeeDto, UpdateEmployeeDto } from './employees.dto';
import { EmployeesService } from './employees.service';

const uuid = () => new ParseUUIDPipe({ exceptionFactory: () => new NotFoundException() });

@Controller('v1')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get('companies/:id/employees')
  @RequirePermission('employees.view')
  list(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Query() query: EmployeeQuery) {
    return this.employees.list(ctx, id, query);
  }

  @Post('companies/:id/employees')
  @RequirePermission('employees.manage')
  create(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: CreateEmployeeDto) {
    return this.employees.create(ctx, id, dto);
  }

  /** multipart: `file` (CSV, UTF-8) and `mode` = dry-run (default) or commit. */
  @Post('companies/:id/employees/import')
  @RequirePermission('employees.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }))
  import(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @UploadedFile() file: { buffer: Buffer; originalname?: string } | undefined, @Body() body: { mode?: string }) {
    if (!file || file.buffer.length === 0) throw new AppError('IMPORT_FILE_INVALID', 400);
    if (/\.xlsx?$/i.test(file.originalname ?? '')) throw new AppError('IMPORT_XLSX_UNSUPPORTED', 415);
    const mode = body?.mode === 'commit' ? 'commit' : 'dry-run';
    return this.employees.importCsv(ctx, id, file.buffer.toString('utf8'), mode);
  }

  @Get('employees/:id')
  @RequirePermission('employees.view')
  get(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string) {
    return this.employees.get(ctx, id);
  }

  @Patch('employees/:id')
  @RequirePermission('employees.manage')
  update(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(ctx, id, dto);
  }

  @Post('employees/:id/risk-profiles')
  @RequirePermission('risks.manage')
  assign(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: AssignRiskProfileDto) {
    return this.employees.assignRiskProfile(ctx, id, dto);
  }

  @Post('employees/:id/risk-profiles/:rpId/end')
  @RequirePermission('risks.manage')
  end(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Param('rpId', uuid()) rpId: string, @Body() dto: EndRiskProfileDto) {
    return this.employees.endRiskProfile(ctx, id, rpId, dto.to);
  }

  @Post('employees/:id/workplaces')
  @RequirePermission('employees.manage')
  addWorkplace(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: AddWorkplaceDto) {
    return this.employees.addWorkplace(ctx, id, dto);
  }

  @Post('employees/:id/terminate')
  @RequirePermission('employees.manage')
  terminate(@Ctx() ctx: RequestContext, @Param('id', uuid()) id: string, @Body() dto: TerminateEmployeeDto) {
    return this.employees.terminate(ctx, id, dto.termination_date);
  }
}
