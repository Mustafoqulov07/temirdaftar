import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

/**
 * Render terminates TLS at its reverse proxy and appends the client address to
 * X-Forwarded-For. Trust exactly one proxy hop so Express derives req.ip from
 * the address added by Render, not from a client-supplied leftmost value.
 * Never use `trust proxy = true`: Render does not strip incoming
 * X-Forwarded-For headers, so `true` would let clients spoof their IP.
 */
export const TRUST_PROXY_HOPS = 1;

export function configureApp(app: NestExpressApplication): void {
  // Trust exactly one reverse proxy (the Render edge directly in front of us).
  app.set('trust proxy', TRUST_PROXY_HOPS);

  // Cookie parser
  app.use(cookieParser());

  // HTTP Security Headers (XSS, Clickjacking, MIME-sniffing himoyasi)
  app.use(helmet());

  // Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // CORS konfiguratsiyasi - httpOnly cookies uchun
  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client-Platform'],
    exposedHeaders: ['X-Refresh-Token'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  // Global prefix '/api', root '/' ni exclude qilamiz
  app.setGlobalPrefix('api', {
    exclude: ['/'],
  });
}
