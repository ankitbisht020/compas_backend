import path from 'node:path';
import { z } from 'zod';

// Load ./.env when present (Node 24 built-in; no dotenv needed).
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment.
}

const DEV_JWT_SECRET = 'dev-only-secret-change-me-dev-only-secret-change-me';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().optional().transform((v) => v || undefined),
    PGLITE_DIR: z.string().default('.data/pglite'),
    /**
     * Base URL for image links in API responses. Defaults to "/uploads" (this server, relative,
     * so the app adds its own API address). Set to the CDN/bucket URL in production.
     */
    MEDIA_BASE_URL: z.string().optional().transform((v) => (v?.trim() || '/uploads').replace(/\/$/, '')),
    /** Where uploaded images are saved in development, served at /uploads. */
    UPLOADS_DIR: z.string().optional().transform((v) => v?.trim() || 'uploads'),
    /**
     * Private files (organisers' business documents). Never served publicly: only through
     * signed-in routes for the organiser and Compass admins. Use private cloud storage in production.
     */
    PRIVATE_DIR: z.string().optional().transform((v) => v?.trim() || '.data/private'),
    JWT_SECRET: z.string().optional().transform((v) => v || undefined),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:8081,http://localhost:3000')
      .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
    PAYMENT_PROVIDER: z.enum(['mock']).default('mock'),
    SMS_PROVIDER: z.enum(['console']).default('console'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .transform((env) => {
    const isProd = env.NODE_ENV === 'production';
    if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
      throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
    }
    if (isProd && !env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be set in production.');
    }
    return {
      ...env,
      isProd,
      jwtSecret: env.JWT_SECRET ?? DEV_JWT_SECRET,
      pgliteDir: path.resolve(env.PGLITE_DIR),
      uploadsDir: path.resolve(env.UPLOADS_DIR),
      privateDir: path.resolve(env.PRIVATE_DIR),
      /** OTP codes are returned in API responses outside production, to make app development easy. */
      exposeDevOtp: !isProd,
    };
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}
