import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import type { AppContext } from '../context.ts';
import { clock } from './clock.ts';
import { unauthorized } from './errors.ts';

export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const REFRESH_TOKEN_DAYS = 30;

const encoder = new TextEncoder();
const ISSUER = 'compass-api';

export function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

/** Keyed hash for OTP codes, so a leaked table doesn't reveal live codes. */
export function hashOtp(secret: string, phone: string, code: string) {
  return sha256(`${secret}:${phone}:${code}`);
}

export function safeEqualHex(a: string, b: string) {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

export function newRefreshToken() {
  return randomBytes(32).toString('base64url');
}

export async function signAccessToken(secret: string, userId: string) {
  const now = Math.floor(clock.now().getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TOKEN_SECONDS)
    .sign(encoder.encode(secret));
}

async function verifyAccessToken(secret: string, token: string) {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(secret), {
      issuer: ISSUER,
      algorithms: ['HS256'],
      currentDate: clock.now(),
    });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

/** Rejects the request with 401 unless it carries a valid `Authorization: Bearer <access token>`. */
export function requireAuth(ctx: AppContext): RequestHandler {
  return async (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const userId = token ? await verifyAccessToken(ctx.config.jwtSecret, token) : null;
    if (!userId) return next(unauthorized());
    res.locals.userId = userId;
    next();
  };
}

/** The signed-in user's id; only valid on routes behind `requireAuth`. */
export function currentUserId(res: Response): string {
  const id = res.locals.userId;
  if (typeof id !== 'string') throw unauthorized();
  return id;
}
