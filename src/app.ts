import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppContext } from './context.ts';
import { errorHandler, notFoundHandler } from './lib/errors.ts';
import { adminRoutes } from './routes/admin.ts';
import { authRoutes } from './routes/auth.ts';
import { bookingRoutes } from './routes/bookings.ts';
import { catalogRoutes } from './routes/catalog.ts';
import { contentRoutes } from './routes/content.ts';
import { partnerRoutes } from './routes/partner.ts';
import { meRoutes } from './routes/me.ts';

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Behind one load balancer in production; needed for per-IP rate limits.

  app.use(helmet());
  app.use(
    cors({
      // Native apps send no Origin header; browsers must be on the list.
      origin: (origin, done) => done(null, !origin || ctx.config.CORS_ORIGINS.includes(origin)),
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(
    pinoHttp({
      logger: ctx.log,
      autoLogging: { ignore: (req) => req.url === '/health' },
      // One short line per request; never log headers (they carry tokens).
      serializers: {
        req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
        res: (res: { statusCode: number }) => ({ status: res.statusCode }),
      },
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Uploaded images. Browsers on another origin (the Expo web app) may show them, so relax the
  // same-origin policy helmet sets; nothing else is served from this folder.
  app.use(
    '/uploads',
    express.static(ctx.config.uploadsDir, {
      index: false,
      maxAge: ctx.config.isProd ? '7d' : 0,
      setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
    }),
  );

  app.use('/v1/auth', authRoutes(ctx));
  app.use('/v1/me', meRoutes(ctx));
  app.use('/v1/partner', partnerRoutes(ctx));
  app.use('/v1/admin', adminRoutes(ctx));
  app.use('/v1', catalogRoutes(ctx));
  app.use('/v1', contentRoutes(ctx));
  app.use('/v1', bookingRoutes(ctx));

  app.use(notFoundHandler);
  app.use(errorHandler(ctx.log));
  return app;
}
