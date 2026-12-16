/**
 * Help requests: a traveller writes to the Compass team from the app and the team answers from
 * the admin panel. Each request is a short thread of messages.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { nextval } from '../db/client.ts';
import { bookings, departures, supportMessages, supportTicketSeq, supportTickets, trips, users, type SUPPORT_TOPICS } from '../db/schema.ts';
import { clock } from '../lib/clock.ts';
import { conflict, notFound } from '../lib/errors.ts';

type TicketRow = typeof supportTickets.$inferSelect;
type MessageRow = typeof supportMessages.$inferSelect;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export function toTicketDto(t: TicketRow, last?: MessageRow) {
  return {
    id: t.id,
    topic: t.topic,
    subject: t.subject,
    status: t.status,
    bookingId: t.bookingId ?? undefined,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    lastMessage: last ? { body: last.body.slice(0, 160), fromStaff: last.fromStaff, at: last.createdAt.toISOString() } : undefined,
  };
}

export function toMessageDto(m: MessageRow) {
  return { id: m.id, body: m.body, fromStaff: m.fromStaff, at: m.createdAt.toISOString() };
}

/** The newest message of each ticket. */
export async function lastMessages(db: AppContext['db'], ticketIds: string[]) {
  if (ticketIds.length === 0) return new Map<string, MessageRow>();
  const rows = await db
    .select()
    .from(supportMessages)
    .where(inArray(supportMessages.ticketId, ticketIds))
    .orderBy(desc(supportMessages.createdAt));
  const map = new Map<string, MessageRow>();
  for (const m of rows) if (!map.has(m.ticketId)) map.set(m.ticketId, m);
  return map;
}

export async function listMyTickets(ctx: AppContext, userId: string) {
  const rows = await ctx.db.select().from(supportTickets).where(eq(supportTickets.userId, userId)).orderBy(desc(supportTickets.updatedAt));
  const last = await lastMessages(ctx.db, rows.map((t) => t.id));
  return rows.map((t) => toTicketDto(t, last.get(t.id)));
}

export async function ticketThread(ctx: AppContext, ticket: TicketRow) {
  const messages = await ctx.db
    .select()
    .from(supportMessages)
    .where(eq(supportMessages.ticketId, ticket.id))
    .orderBy(asc(supportMessages.createdAt));
  return { ...toTicketDto(ticket, messages.at(-1)), messages: messages.map(toMessageDto) };
}

async function ownTicket(ctx: AppContext, userId: string, id: string) {
  const [row] = await ctx.db
    .select()
    .from(supportTickets)
    .where(and(eq(supportTickets.id, id), eq(supportTickets.userId, userId)))
    .limit(1);
  if (!row) throw notFound('That help request');
  return row;
}

export async function getMyTicket(ctx: AppContext, userId: string, id: string) {
  return ticketThread(ctx, await ownTicket(ctx, userId, id));
}

export async function createTicket(
  ctx: AppContext,
  userId: string,
  input: { topic: SupportTopic; subject: string; message: string; bookingId?: string },
) {
  if (input.bookingId) {
    const [booking] = await ctx.db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.id, input.bookingId), eq(bookings.userId, userId)))
      .limit(1);
    if (!booking) throw notFound('That booking');
  }
  const id = await ctx.db.transaction(async (tx) => {
    const code = `HELP-${await nextval(tx, supportTicketSeq)}`;
    const now = clock.now();
    await tx.insert(supportTickets).values({
      id: code,
      userId,
      bookingId: input.bookingId ?? null,
      topic: input.topic,
      subject: input.subject,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(supportMessages).values({ ticketId: code, authorId: userId, body: input.message, createdAt: now });
    return code;
  });
  return getMyTicket(ctx, userId, id);
}

/** The traveller adds to their request. Writing again reopens a closed request. */
export async function replyToMyTicket(ctx: AppContext, userId: string, id: string, body: string) {
  const ticket = await ownTicket(ctx, userId, id);
  const now = clock.now();
  await ctx.db.insert(supportMessages).values({ ticketId: ticket.id, authorId: userId, body, createdAt: now });
  await ctx.db.update(supportTickets).set({ status: 'open', updatedAt: now }).where(eq(supportTickets.id, ticket.id));
  return getMyTicket(ctx, userId, id);
}

/* ───────────────────────────── Admin ───────────────────────────── */

async function ticketRow(ctx: AppContext, id: string) {
  const [row] = await ctx.db.select().from(supportTickets).where(eq(supportTickets.id, id)).limit(1);
  if (!row) throw notFound('That help request');
  return row;
}

/** Admin: one request with its thread and who wrote it. */
export async function adminTicket(ctx: AppContext, id: string) {
  const ticket = await ticketRow(ctx, id);
  const [user] = await ctx.db
    .select({ name: users.name, phone: users.phone, email: users.email })
    .from(users)
    .where(eq(users.id, ticket.userId))
    .limit(1);
  const [booking] = ticket.bookingId
    ? await ctx.db
        .select({ id: bookings.id, status: bookings.status, seats: bookings.seats, total: bookings.total, trip: trips.title, start: departures.startDate })
        .from(bookings)
        .innerJoin(trips, eq(trips.id, bookings.tripId))
        .innerJoin(departures, eq(departures.id, bookings.departureId))
        .where(eq(bookings.id, ticket.bookingId))
        .limit(1)
    : [];
  return {
    ...(await ticketThread(ctx, ticket)),
    user: { name: user?.name ?? undefined, phone: user?.phone ?? '', email: user?.email ?? undefined },
    booking,
  };
}

export async function staffReply(ctx: AppContext, adminId: string, id: string, body: string) {
  const ticket = await ticketRow(ctx, id);
  const now = clock.now();
  await ctx.db.insert(supportMessages).values({ ticketId: ticket.id, authorId: adminId, fromStaff: true, body, createdAt: now });
  await ctx.db.update(supportTickets).set({ status: 'answered', updatedAt: now }).where(eq(supportTickets.id, ticket.id));
  return adminTicket(ctx, id);
}

export async function closeTicket(ctx: AppContext, id: string) {
  const ticket = await ticketRow(ctx, id);
  if (ticket.status === 'closed') throw conflict('already_closed', 'This request is already closed.');
  await ctx.db.update(supportTickets).set({ status: 'closed', updatedAt: clock.now() }).where(eq(supportTickets.id, ticket.id));
  return adminTicket(ctx, id);
}
