import { HttpException } from '@nestjs/common';
import { ErrorCode, messageFor } from './es-AR';

/** A domain error with a stable code and its Spanish message. Throw this instead of a bare HttpException. */
export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    status: number,
    readonly params: Record<string, string | number> = {},
  ) {
    super({ code, message: messageFor(code, params) }, status);
  }
}
