import { randomInt } from 'node:crypto';
import { and, count, desc, eq, gt, isNull } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { otpChallenges, sessions, users } from '../db/schema.ts';
import {
  ACCESS_TOKEN_SECONDS,
  REFRESH_TOKEN_DAYS,
  hashOtp,
  newRefreshToken,
  safeEqualHex,
  sha256,
  signAccessToken,
} from '../lib/auth.ts';
import { clock, secondsFromNow } from '../lib/clock.ts';
import { ApiError, badRequest, unauthorized } from '../lib/errors.ts';
import type { OtpChannel } from './sms.ts';
import { toUserDto } from './users.ts';

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_RESEND_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;

export async function requestOtp(ctx: AppContext, phone: string, channel: OtpChannel) {
  const now = clock.now();
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);

  const [latest] = await ctx.db
    .select({ createdAt: otpChallenges.createdAt })
    .from(otpChallenges)
    .where(eq(otpChallenges.phone, phone))
    .orderBy(desc(otpChallenges.createdAt))
    .limit(1);
  if (latest) {
    const waited = (now.getTime() - latest.createdAt.getTime()) / 1000;
    if (waited < OTP_RESEND_SECONDS) {
      const retryAfter = Math.ceil(OTP_RESEND_SECONDS - waited);
      throw new ApiError(429, 'otp_too_soon', `Please wait ${retryAfter} seconds before asking for a new code.`, {
        retryAfterSeconds: retryAfter,
      });
    }
  }

  const [recent] = await ctx.db
    .select({ n: count() })
    .from(otpChallenges)
    .where(and(eq(otpChallenges.phone, phone), gt(otpChallenges.createdAt, hourAgo)));
  if ((recent?.n ?? 0) >= OTP_MAX_PER_HOUR) {
    throw new ApiError(429, 'otp_limit', 'Too many codes requested for this number. Please try again in an hour.');
  }

  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await ctx.db.insert(otpChallenges).values({
    phone,
    channel,
    codeHash: hashOtp(ctx.config.jwtSecret, phone, code),
    expiresAt: secondsFromNow(OTP_TTL_SECONDS),
    createdAt: now,
  });
  await ctx.sms.sendOtp(phone, code, channel);

  return {
    channel,
    resendAfterSeconds: OTP_RESEND_SECONDS,
    expiresInSeconds: OTP_TTL_SECONDS,
    ...(ctx.config.exposeDevOtp ? { devCode: code } : {}),
  };
}

export async function verifyOtp(ctx: AppContext, phone: string, code: string) {
  const now = clock.now();
  const [challenge] = await ctx.db
    .select()
    .from(otpChallenges)
    .where(and(eq(otpChallenges.phone, phone), isNull(otpChallenges.consumedAt), gt(otpChallenges.expiresAt, now)))
    .orderBy(desc(otpChallenges.createdAt))
    .limit(1);
  if (!challenge) {
    throw new ApiError(400, 'otp_expired', 'This code has expired. Please ask for a new one.');
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, 'otp_attempts', 'Too many wrong attempts. Please ask for a new code.');
  }
  if (!safeEqualHex(challenge.codeHash, hashOtp(ctx.config.jwtSecret, phone, code))) {
    await ctx.db
      .update(otpChallenges)
      .set({ attempts: challenge.attempts + 1 })
      .where(eq(otpChallenges.id, challenge.id));
    throw badRequest("That code isn't right. Check the SMS and try again.");
  }

  // Consume the code; the `consumedAt IS NULL` guard makes a double submit fail cleanly.
  const consumed = await ctx.db
    .update(otpChallenges)
    .set({ consumedAt: now })
    .where(and(eq(otpChallenges.id, challenge.id), isNull(otpChallenges.consumedAt)))
    .returning({ id: otpChallenges.id });
  if (consumed.length === 0) {
    throw new ApiError(400, 'otp_expired', 'This code has already been used. Please ask for a new one.');
  }

  const [user] = await ctx.db
    .insert(users)
    .values({ phone })
    .onConflictDoUpdate({ target: users.phone, set: { updatedAt: now } })
    .returning();
  const dto = toUserDto(ctx, user!);
  const tokens = await issueTokens(ctx, user!.id);
  return { isNew: !dto.profileComplete, user: dto, ...tokens };
}

async function issueTokens(ctx: AppContext, userId: string) {
  const refreshToken = newRefreshToken();
  await ctx.db.insert(sessions).values({
    userId,
    tokenHash: sha256(refreshToken),
    expiresAt: secondsFromNow(REFRESH_TOKEN_DAYS * 24 * 60 * 60),
    createdAt: clock.now(),
  });
  const accessToken = await signAccessToken(ctx.config.jwtSecret, userId);
  return { accessToken, refreshToken, expiresInSeconds: ACCESS_TOKEN_SECONDS };
}

/**
 * Swaps a refresh token for a new pair. Each refresh token works once; presenting a used
 * one again means it was copied, so every session of that user is signed out.
 */
export async function refreshSession(ctx: AppContext, refreshToken: string) {
  const now = clock.now();
  const [session] = await ctx.db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, sha256(refreshToken)))
    .limit(1);
  if (!session || session.expiresAt <= now) throw unauthorized();
  if (session.revokedAt) {
    await ctx.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, session.userId), isNull(sessions.revokedAt)));
    ctx.log.warn({ userId: session.userId }, 'Refresh token reused; all sessions revoked');
    throw unauthorized();
  }
  const revoked = await ctx.db
    .update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.id, session.id), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (revoked.length === 0) throw unauthorized();
  return issueTokens(ctx, session.userId);
}

export async function signOut(ctx: AppContext, refreshToken: string) {
  await ctx.db
    .update(sessions)
    .set({ revokedAt: clock.now() })
    .where(and(eq(sessions.tokenHash, sha256(refreshToken)), isNull(sessions.revokedAt)));
}
