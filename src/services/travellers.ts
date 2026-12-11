import { and, asc, count, eq } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { savedTravellers, type Gender } from '../db/schema.ts';
import { clock } from '../lib/clock.ts';
import { conflict, notFound } from '../lib/errors.ts';

/** Enough for a big family or a regular group of friends. */
export const MAX_SAVED_TRAVELLERS = 20;

export type TravellerFields = { name: string; gender: Gender; dob: string; phone: string };

type Row = typeof savedTravellers.$inferSelect;

export function toSavedTravellerDto(t: Row) {
  return { id: t.id, name: t.name, gender: t.gender, dob: t.dob, phone: t.phone };
}

export async function listSavedTravellers(ctx: AppContext, userId: string) {
  const rows = await ctx.db
    .select()
    .from(savedTravellers)
    .where(eq(savedTravellers.userId, userId))
    .orderBy(asc(savedTravellers.name));
  return rows.map(toSavedTravellerDto);
}

export async function addSavedTraveller(ctx: AppContext, userId: string, input: TravellerFields) {
  const [row] = await ctx.db.select({ n: count() }).from(savedTravellers).where(eq(savedTravellers.userId, userId));
  if ((row?.n ?? 0) >= MAX_SAVED_TRAVELLERS) {
    throw conflict('too_many_travellers', `You can save up to ${MAX_SAVED_TRAVELLERS} travellers. Remove one to add another.`);
  }
  const [created] = await ctx.db
    .insert(savedTravellers)
    .values({ ...input, userId, createdAt: clock.now() })
    .returning();
  return toSavedTravellerDto(created!);
}

export async function updateSavedTraveller(ctx: AppContext, userId: string, id: string, input: TravellerFields) {
  const [updated] = await ctx.db
    .update(savedTravellers)
    .set(input)
    .where(and(eq(savedTravellers.id, id), eq(savedTravellers.userId, userId)))
    .returning();
  if (!updated) throw notFound('That traveller');
  return toSavedTravellerDto(updated);
}

export async function removeSavedTraveller(ctx: AppContext, userId: string, id: string) {
  const deleted = await ctx.db
    .delete(savedTravellers)
    .where(and(eq(savedTravellers.id, id), eq(savedTravellers.userId, userId)))
    .returning({ id: savedTravellers.id });
  if (deleted.length === 0) throw notFound('That traveller');
}
