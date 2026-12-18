import { BadRequestException, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { AppError } from './app-error';
import { toErrorBody } from './error.filter';
import { ERRORS, messageFor } from './es-AR';
import { alertEmail, inviteEmail, resetPasswordEmail } from './mail-templates';

describe('error catalogue', () => {
  it('has a non-empty Spanish message for every code', () => {
    for (const [code, message] of Object.entries(ERRORS)) {
      expect(message.length).toBeGreaterThan(10);
      expect(message).toMatch(/[.]$/);
      expect(code).toMatch(/^[A-Z_]+$/);
    }
  });

  it('fills placeholders', () => {
    expect(messageFor('NOT_FOUND', { x: 1 })).toBe(ERRORS.NOT_FOUND);
  });
});

describe('toErrorBody', () => {
  it('keeps the code and Spanish message of an AppError', () => {
    expect(toErrorBody(new AppError('FIELD_WORK_DATES_INVALID', 400))).toEqual({
      statusCode: 400,
      code: 'FIELD_WORK_DATES_INVALID',
      message: ERRORS.FIELD_WORK_DATES_INVALID,
    });
  });

  it('replaces the English text of framework exceptions with the catalogue message', () => {
    expect(toErrorBody(new NotFoundException('Cannot GET /x'))).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', message: ERRORS.NOT_FOUND });
    expect(toErrorBody(new ForbiddenException())).toMatchObject({ code: 'FORBIDDEN', message: ERRORS.FORBIDDEN });
    expect(toErrorBody(new HttpException('x', 429))).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('puts class-validator lines in details, never in message', () => {
    const body = toErrorBody(new BadRequestException(['name must be a string']));
    expect(body).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR', message: ERRORS.VALIDATION_ERROR, details: ['name must be a string'] });
  });

  it('hides unexpected errors behind INTERNAL_ERROR', () => {
    const body = toErrorBody(new Error('connection refused to 10.0.0.5'));
    expect(body).toEqual({ statusCode: 500, code: 'INTERNAL_ERROR', message: ERRORS.INTERNAL_ERROR });
  });
});

describe('mail templates', () => {
  it('writes the invite in Spanish and escapes HTML', () => {
    const mail = inviteEmail({ name: '<b>Ana</b>', companyName: 'Obras SA', url: 'https://x.test/a?b=1&c=2', validHours: 72 });
    expect(mail.subject).toBe('Te invitaron a Safer: Obras SA');
    expect(mail.text).toContain('72 horas');
    expect(mail.html).not.toContain('<b>Ana</b>');
    expect(mail.html).toContain('&amp;c=2');
  });

  it('shows the logo from the admin address', () => {
    const saved = process.env.ADMIN_URL;
    process.env.ADMIN_URL = 'https://admin.safer.test/';
    try {
      expect(alertEmail({ title: 'x', detail: 'y' }).html).toContain('<img src="https://admin.safer.test/brand/logo.png" alt="Safer"');
    } finally {
      if (saved === undefined) delete process.env.ADMIN_URL;
      else process.env.ADMIN_URL = saved;
    }
  });

  it('writes reset and alert mails', () => {
    expect(resetPasswordEmail({ url: 'https://x.test', validMinutes: 30 }).text).toContain('30 minutos');
    expect(alertEmail({ title: 'Vence una capacitación', detail: 'Faltan 7 días.' }).subject).toBe('Alerta de Safer: Vence una capacitación');
  });
});
