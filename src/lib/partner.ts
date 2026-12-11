import type { RequestHandler, Response } from 'express';
import { eq } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { organiserMembers } from '../db/schema.ts';
import { ApiError } from './errors.ts';
import { currentUserId } from './auth.ts';

/** After requireAuth: rejects with 403 unless the user belongs to an organiser. */
export function requirePartner(ctx: AppContext): RequestHandler {
  return async (_req, res, next) => {
    const [member] = await ctx.db
      .select({ organiserId: organiserMembers.organiserId, role: organiserMembers.role })
      .from(organiserMembers)
      .where(eq(organiserMembers.userId, currentUserId(res)))
      .limit(1);
    if (!member) return next(new ApiError(403, 'not_a_partner', 'This account isn’t set up as an organiser yet.'));
    res.locals.organiserId = member.organiserId;
    next();
  };
}

/** The organiser the signed-in user works for; only valid behind requirePartner. */
export function currentOrganiserId(res: Response): string {
  const id = res.locals.organiserId;
  if (typeof id !== 'string') throw new ApiError(403, 'not_a_partner', 'This account isn’t set up as an organiser yet.');
  return id;
}
