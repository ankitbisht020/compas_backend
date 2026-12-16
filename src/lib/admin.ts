import type { RequestHandler } from 'express';
import { eq } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { users } from '../db/schema.ts';
import { currentUserId } from './auth.ts';
import { ApiError } from './errors.ts';

/** After requireAuth: rejects with 403 unless the signed-in user is a Compass admin. */
export function requireAdmin(ctx: AppContext): RequestHandler {
  return async (_req, res, next) => {
    const [user] = await ctx.db.select({ role: users.role }).from(users).where(eq(users.id, currentUserId(res))).limit(1);
    if (user?.role !== 'admin') return next(new ApiError(403, 'not_admin', 'Only the Compass team can open this.'));
    next();
  };
}
