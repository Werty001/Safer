import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { assertRuntimeConfig, corsOrigins, requestPath, CORS_ALLOWED_HEADERS } from './config';

async function bootstrap() {
  assertRuntimeConfig();
  const prod = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: prod ? new ConsoleLogger({ json: true, logLevels: ['log', 'warn', 'error', 'fatal'] }) : undefined,
  });
  // Caddy (or another reverse proxy) is the only hop. req.ip is then the client.
  app.set('trust proxy', 1);
  app.enableShutdownHooks();
  app.use(
    helmet({
      contentSecurityPolicy: false,
      // Caddy sends HSTS on the public HTTPS site. Don't pin localhost to HTTPS.
      strictTransportSecurity: prod ? undefined : false,
    }),
  );

  const logger = new Logger('HTTP');
  app.use((req: { method?: string; originalUrl?: string }, res: { setHeader: (name: string, value: string) => void; statusCode: number; on: (event: string, cb: () => void) => void }, next: () => void) => {
    const requestId = randomUUID();
    const start = Date.now();
    res.setHeader('x-request-id', requestId);
    res.on('finish', () => {
      logger.log(JSON.stringify({ requestId, method: req.method, path: requestPath(req.originalUrl), status: res.statusCode, ms: Date.now() - start }));
    });
    next();
  });

  app.enableCors({ origin: corsOrigins(), credentials: true, allowedHeaders: CORS_ALLOWED_HEADERS, maxAge: 600 });

  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
