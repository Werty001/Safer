import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ErrorCode, ERRORS, messageFor } from './es-AR';

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
};

export type ErrorBody = { statusCode: number; code: ErrorCode; message: string; details?: string[] };

/** Turns any exception into `{ statusCode, code, message }` with a Spanish message from the catalogue. */
export function toErrorBody(exception: unknown): ErrorBody {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const response = exception.getResponse();
    const body = typeof response === 'object' && response !== null ? (response as Record<string, unknown>) : {};
    const explicit = typeof body.code === 'string' && body.code in ERRORS ? (body.code as ErrorCode) : undefined;
    const code = explicit ?? CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR');
    // The message of a bare HttpException is English framework text. Only catalogue messages reach the client.
    const message = explicit && typeof body.message === 'string' ? body.message : messageFor(code);
    // class-validator reports one English line per broken rule. They go in `details` for developers.
    const details = !explicit && Array.isArray(body.message) ? (body.message as string[]) : undefined;
    return { statusCode: status, code, message, ...(details ? { details } : {}) };
  }
  return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, code: 'INTERNAL_ERROR', message: messageFor('INTERNAL_ERROR') };
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const body = toErrorBody(exception);
    if (body.statusCode >= 500) this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    host.switchToHttp().getResponse().status(body.statusCode).json(body);
  }
}
