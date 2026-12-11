import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AppContext } from '../context.ts';
import { refreshSession, requestOtp, signOut, verifyOtp } from '../services/auth.ts';
import { otpRequestBody, otpVerifyBody, refreshBody } from '../lib/validation.ts';

export function authRoutes(ctx: AppContext) {
  const router = Router();
  // Per-IP limits on top of the per-phone limits in the auth service.
  const limiter = (limit: number) =>
    rateLimit({
      windowMs: 10 * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => ctx.config.NODE_ENV === 'test',
      message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } },
    });

  router.post('/otp', limiter(20), async (req, res) => {
    const { phone, channel } = otpRequestBody.parse(req.body);
    res.json(await requestOtp(ctx, phone, channel));
  });

  router.post('/verify', limiter(40), async (req, res) => {
    const { phone, code } = otpVerifyBody.parse(req.body);
    res.json(await verifyOtp(ctx, phone, code));
  });

  router.post('/refresh', limiter(120), async (req, res) => {
    const { refreshToken } = refreshBody.parse(req.body);
    res.json(await refreshSession(ctx, refreshToken));
  });

  router.post('/logout', async (req, res) => {
    const { refreshToken } = refreshBody.parse(req.body);
    await signOut(ctx, refreshToken);
    res.status(204).end();
  });

  return router;
}
