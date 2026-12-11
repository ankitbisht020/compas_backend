import { desc, eq } from 'drizzle-orm';
import { nextval } from '../db/client.ts';
import type { AppContext } from '../context.ts';
import { organisers, privateRequests, requestCodeSeq } from '../db/schema.ts';
import { clock } from '../lib/clock.ts';
import { notFound } from '../lib/errors.ts';

type RequestRow = typeof privateRequests.$inferSelect;

function toRequestDto(r: RequestRow, organiser: { id: string; name: string }) {
  return {
    id: r.id,
    title: r.title,
    organiserId: r.organiserId,
    organiser: { id: organiser.id, name: organiser.name },
    dates: r.dates,
    groupSize: r.groupSize,
    notes: r.notes ?? undefined,
    status: r.status,
    quotePerPerson: r.quotePerPerson ?? undefined,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function listMyRequests(ctx: AppContext, userId: string) {
  const rows = await ctx.db
    .select({ request: privateRequests, organiser: { id: organisers.id, name: organisers.name } })
    .from(privateRequests)
    .innerJoin(organisers, eq(organisers.id, privateRequests.organiserId))
    .where(eq(privateRequests.userId, userId))
    .orderBy(desc(privateRequests.createdAt));
  return rows.map((row) => toRequestDto(row.request, row.organiser));
}

export async function createRequest(
  ctx: AppContext,
  userId: string,
  input: { organiserId: string; title: string; dates: string; groupSize: number; notes?: string },
) {
  const [organiser] = await ctx.db
    .select({ id: organisers.id, name: organisers.name })
    .from(organisers)
    .where(eq(organisers.id, input.organiserId))
    .limit(1);
  if (!organiser) throw notFound('That organiser');
  const [row] = await ctx.db
    .insert(privateRequests)
    .values({ id: `REQ-${await nextval(ctx.db, requestCodeSeq)}`, userId, ...input, createdAt: clock.now() })
    .returning();
  return toRequestDto(row!, organiser);
}
