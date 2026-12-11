/**
 * Organisers' departures once people book: the overview, the bookings list, each departure's
 * traveller list (with money owed and payouts), CSV export, and the trip leader.
 */
import { and, asc, count, desc, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { bookingTravellers, bookings, departures, organisers, payments, privateRequests, reviews, trips, users } from '../db/schema.ts';
import { commissionRateFor, payoutDates, seatPayout } from '../domain/fees.ts';
import { addDaysIso, balanceDueDate } from '../domain/pricing.ts';
import { todayIso } from '../lib/clock.ts';
import { notFound } from '../lib/errors.ts';
import { mediaUrl } from './catalog.ts';
import { departureEnd } from './partner-trips.ts';

type DepartureRow = typeof departures.$inferSelect;

export type DepartureStatus = 'open' | 'full' | 'needs_more' | 'closed' | 'unpublished' | 'cancelled' | 'past';

function statusOf(d: DepartureRow, today: string): { status: DepartureStatus; needs?: number } {
  if (d.status === 'cancelled') return { status: 'cancelled' };
  if (d.startDate <= today) return { status: 'past' };
  if (!d.published) return { status: 'unpublished' };
  if (d.seatsTaken >= d.capacity) return { status: 'full' };
  if (d.minGroup && d.seatsTaken < d.minGroup) return { status: 'needs_more', needs: d.minGroup - d.seatsTaken };
  if (addDaysIso(d.startDate, -d.bookingsCloseDays) <= today) return { status: 'closed' };
  return { status: 'open' };
}

/** Departures of the organiser matching `where`, with booked value and payouts worked out. */
async function departureSummaries(ctx: AppContext, organiserId: string, where: SQL | undefined, order: 'asc' | 'desc' = 'asc') {
  const [org] = await ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1);
  if (!org) throw notFound('That organiser');
  const rows = await ctx.db
    .select({ departure: departures, trip: trips })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(and(eq(trips.organiserId, organiserId), where))
    .orderBy(order === 'asc' ? asc(departures.startDate) : desc(departures.startDate));
  const ids = rows.map((r) => r.departure.id);
  const confirmed = ids.length
    ? await ctx.db
        .select({ departureId: bookings.departureId, seats: bookings.seats, pricePerSeat: bookings.pricePerSeat, total: bookings.total })
        .from(bookings)
        .where(and(inArray(bookings.departureId, ids), eq(bookings.status, 'confirmed')))
    : [];
  const today = todayIso();

  return rows.map(({ departure: d, trip }) => {
    const mine = confirmed.filter((b) => b.departureId === d.id);
    const rate = commissionRateFor(d.startDate, org.commissionFreeUntil);
    const net = mine.reduce((sum, b) => sum + b.seats * seatPayout(b.pricePerSeat, rate).net, 0);
    const before = Math.round(net * 0.25);
    const dates = payoutDates(d.startDate, trip.days);
    return {
      id: d.id,
      tripId: trip.id,
      tripTitle: trip.title,
      start: d.startDate,
      end: departureEnd(d.startDate, trip.days),
      capacity: d.capacity,
      seatsBooked: d.seatsTaken,
      price: d.price,
      minGroup: d.minGroup ?? undefined,
      /** Total of confirmed bookings, before commission and fees. */
      bookedValue: mine.reduce((sum, b) => sum + b.total, 0),
      ...statusOf(d, today),
      payouts: {
        before: { date: dates.before, amount: before },
        after: { date: dates.after, amount: net - before },
      },
      _row: { departure: d, trip },
    };
  });
}

type Summary = Awaited<ReturnType<typeof departureSummaries>>[number];
const publicSummary = ({ _row, ...rest }: Summary) => ({
  ...rest,
  /** The next payout still to come for this departure. */
  nextPayout: rest.payouts.before.date >= todayIso() ? rest.payouts.before.date : rest.payouts.after.date,
});

/** Upcoming (from today) or past departures, for the Bookings page. */
export async function listPartnerDepartures(ctx: AppContext, organiserId: string, when: 'upcoming' | 'past') {
  const today = todayIso();
  const rows =
    when === 'upcoming'
      ? await departureSummaries(ctx, organiserId, gte(departures.startDate, today))
      : await departureSummaries(ctx, organiserId, lt(departures.startDate, today), 'desc');
  return rows.slice(0, 100).map(publicSummary);
}

export async function getOverview(ctx: AppContext, organiserId: string) {
  const today = todayIso();
  // Departures up to ~2 months back can still have their second payout ahead.
  const rows = await departureSummaries(ctx, organiserId, gte(departures.startDate, addDaysIso(today, -60)));
  const upcoming = rows.filter((r) => r.start >= today && r.status !== 'cancelled');

  const payouts = rows
    .filter((r) => r.status !== 'cancelled')
    .flatMap((r) => [
      { date: r.payouts.before.date, amount: r.payouts.before.amount, part: 'before' as const, departureId: r.id, tripTitle: r.tripTitle, start: r.start, end: r.end },
      { date: r.payouts.after.date, amount: r.payouts.after.amount, part: 'after' as const, departureId: r.id, tripTitle: r.tripTitle, start: r.start, end: r.end },
    ])
    .filter((p) => p.date >= today && p.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const [[org], [rating], [waiting]] = await Promise.all([
    ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1),
    ctx.db
      .select({ avg: sql<number>`avg(${reviews.rating})::float`, n: sql<number>`count(*)::int` })
      .from(reviews)
      .innerJoin(trips, eq(trips.id, reviews.tripId))
      .where(eq(trips.organiserId, organiserId)),
    ctx.db
      .select({ n: count() })
      .from(privateRequests)
      .where(and(eq(privateRequests.organiserId, organiserId), eq(privateRequests.status, 'awaiting'))),
  ]);

  // "What you receive from one seat", at the price of the next departure.
  const examplePrice = upcoming.find((r) => r.price > 0)?.price;
  return {
    organiserName: org!.name,
    enquiriesWaiting: waiting?.n ?? 0,
    stats: {
      upcomingDepartures: upcoming.length,
      nextLeaves: upcoming[0]?.start,
      seatsBooked: upcoming.reduce((sum, r) => sum + r.seatsBooked, 0),
      seatsTotal: upcoming.reduce((sum, r) => sum + r.capacity, 0),
      bookedValue: upcoming.reduce((sum, r) => sum + r.bookedValue, 0),
      rating: rating?.n ? Math.round(rating.avg * 10) / 10 : undefined,
      reviewCount: rating?.n ?? 0,
    },
    departures: upcoming.slice(0, 6).map(publicSummary),
    payouts: payouts.slice(0, 4),
    example: examplePrice ? seatPayout(examplePrice, commissionRateFor(today, org!.commissionFreeUntil)) : undefined,
  };
}

/* ───────────────────────────── One departure ───────────────────────────── */

async function loadManifest(ctx: AppContext, organiserId: string, departureId: string) {
  const [summary] = await departureSummaries(ctx, organiserId, eq(departures.id, departureId));
  if (!summary) throw notFound('That departure');
  const { departure: d, trip } = summary._row;

  const rows = await ctx.db
    .select({ booking: bookings, user: users })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(eq(bookings.departureId, d.id), eq(bookings.status, 'confirmed')))
    .orderBy(asc(bookings.createdAt));
  const codes = rows.map((r) => r.booking.id);
  const [people, paid] = codes.length
    ? await Promise.all([
        ctx.db.select().from(bookingTravellers).where(inArray(bookingTravellers.bookingId, codes)).orderBy(asc(bookingTravellers.position)),
        ctx.db
          .select({ bookingId: payments.bookingId, amount: sql<number>`sum(${payments.amount})::int` })
          .from(payments)
          .where(and(inArray(payments.bookingId, codes), eq(payments.status, 'paid')))
          .groupBy(payments.bookingId),
      ])
    : [[], []];

  const dueDate = balanceDueDate(d.startDate);
  let collected = 0;
  let balancePending = 0;
  let balanceTravellers = 0;
  const travellers = rows.flatMap(({ booking, user }) => {
    const paidTotal = paid.find((p) => p.bookingId === booking.id)?.amount ?? 0;
    const balance = Math.max(booking.total - paidTotal, 0);
    collected += paidTotal;
    balancePending += balance;
    const group = people.filter((p) => p.bookingId === booking.id);
    if (balance > 0) balanceTravellers += group.length;
    const booker = group.find((p) => p.isYou) ?? group[0];
    return group.map((p) => ({
      name: p.name,
      age: p.age,
      gender: p.gender,
      phone: p.phone,
      bookingId: booking.id,
      /** The booker's profile photo, to recognise them at pickup. */
      avatarUrl: p.isYou && user.avatarPath ? mediaUrl(ctx, user.avatarPath) : undefined,
      /** The booker's emergency contact; co-travellers are reached through the booker. */
      emergency: p.isYou && user.emergencyName && user.emergencyPhone ? { name: user.emergencyName, phone: user.emergencyPhone } : undefined,
      bookedBy: p.isYou ? undefined : { name: booker?.name ?? user.name ?? 'Booker', phone: user.phone },
      payment: balance > 0 ? { status: 'balance_due' as const, amount: Math.round(balance / group.length), dueDate } : { status: 'paid' as const },
    }));
  });

  return {
    departure: {
      ...publicSummary(summary),
      pickupCity: trip.pickupCity,
      pickupPoint: trip.pickupPoint,
      pickupTime: trip.pickupTime,
      bookingsCloseOn: addDaysIso(d.startDate, -d.bookingsCloseDays),
      published: d.published,
      leader: d.leaderName && d.leaderPhone ? { name: d.leaderName, phone: d.leaderPhone } : undefined,
      /** Travellers see the leader from this day, so add them before it. */
      leaderSharedFrom: addDaysIso(d.startDate, -2),
      groupChatUrl: d.groupChatUrl ?? undefined,
    },
    money: { collected, balancePending, balanceTravellers, balanceDueDate: dueDate },
    travellers,
    trip,
  };
}

export async function getManifest(ctx: AppContext, organiserId: string, departureId: string) {
  const { trip: _trip, ...manifest } = await loadManifest(ctx, organiserId, departureId);
  return manifest;
}

/** Spreadsheet-safe cell: quoted, and never read as a formula. */
function csvCell(value: string | number | undefined) {
  let text = value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const plus91 = (phone: string) => `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

export async function manifestCsv(ctx: AppContext, organiserId: string, departureId: string) {
  const { departure, travellers } = await loadManifest(ctx, organiserId, departureId);
  const header = ['Traveller', 'Age', 'Gender', 'Phone', 'Emergency contact', 'Emergency phone', 'Booked by', 'Booking', 'Payment'];
  const lines = travellers.map((t) =>
    [
      t.name,
      t.age,
      t.gender,
      plus91(t.phone),
      t.emergency?.name,
      t.emergency ? plus91(t.emergency.phone) : undefined,
      t.bookedBy ? `${t.bookedBy.name} (${plus91(t.bookedBy.phone)})` : undefined,
      t.bookingId,
      t.payment.status === 'paid' ? 'Paid in full' : `₹${t.payment.amount} due ${t.payment.dueDate}`,
    ]
      .map(csvCell)
      .join(','),
  );
  return {
    filename: `${departure.tripId}-${departure.start}-travellers.csv`,
    // Byte-order mark so Excel opens the rupee sign and names correctly.
    body: `﻿${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`,
  };
}

export async function setDepartureLeader(
  ctx: AppContext,
  organiserId: string,
  departureId: string,
  input: Partial<{ leaderName: string | null; leaderPhone: string | null; groupChatUrl: string | null }>,
) {
  const [row] = await ctx.db
    .select({ id: departures.id })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(and(eq(departures.id, departureId), eq(trips.organiserId, organiserId)))
    .limit(1);
  if (!row) throw notFound('That departure');
  await ctx.db.update(departures).set(input).where(eq(departures.id, departureId));
  return getManifest(ctx, organiserId, departureId);
}

