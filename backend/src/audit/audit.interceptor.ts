import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, mergeMap } from 'rxjs';
import { REQUEST_CONTEXT_KEY, REQUEST_USER_KEY, type RequestContext } from '../request-context';
import { AuditService } from './audit.service';

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** First segment of the route pattern after `v1`, e.g. "/v1/companies/:id" -> "companies". */
export function entityOf(pattern: string): string | null {
  const segments = pattern.split('/').filter(Boolean);
  if (segments[0] === 'v1') segments.shift();
  const first = segments[0];
  return first && !first.startsWith(':') ? first : null;
}

function idOf(params: Record<string, unknown> | undefined, body: unknown): string | null {
  const fromRoute = Object.values(params ?? {})[0];
  if (typeof fromRoute === 'string' || typeof fromRoute === 'number') return String(fromRoute);
  const created = (body as { id?: unknown } | null)?.id;
  return typeof created === 'string' || typeof created === 'number' ? String(created) : null;
}

/**
 * Logs every successful write by a signed-in user: who, which route, which entity, the allowlisted row before and
 * after, the redacted request body and the request id. Reads, public routes and failed requests are not logged.
 * The row is written after the handler succeeded. If that insert fails the response still goes out and the gap is
 * logged at error level ("AUDIT GAP").
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private audit: AuditService) {}

  async intercept(ctx: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (ctx.getType() !== 'http') return next.handle();
    const http = ctx.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const user = req[REQUEST_USER_KEY] as { id: string } | undefined;
    if (!WRITES.has(req.method) || !user) return next.handle();

    const rc = req[REQUEST_CONTEXT_KEY] as RequestContext | undefined;
    const pattern: string = req.route?.path ?? String(req.originalUrl ?? '').split('?')[0];
    const entity = entityOf(pattern);
    const routeId = idOf(req.params, null);
    const before = await this.audit.snapshot(entity, routeId);

    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        const entityId = routeId ?? idOf(undefined, body);
        const requestId = res?.getHeader?.('x-request-id');
        await this.audit.record({
          actorType: 'user',
          actorId: user.id,
          companyId: rc?.companyId ?? null,
          action: `${req.method} ${pattern}`,
          entity,
          entityId,
          before,
          after: await this.audit.snapshot(entity, entityId),
          detail: { body: req.body ?? null },
          requestId: typeof requestId === 'string' ? requestId : null,
        });
        return body;
      }),
    );
  }
}
