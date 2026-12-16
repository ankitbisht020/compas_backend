import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { nextval, type Tx } from '../db/client.ts';
import {
  bookingCodeSeq,
  bookingTravellers,
  bookings,
  cancellationRequests,
  departures,
  organisers,
  payments,
  reviews,
  seatHolds,
  trips,
  users,
  type Gender,
} from '../db/schema.ts';
import {
  HOLD_SECONDS,
  STANDARD_REFUND_RULES,
  addDaysIso,
  balanceDueDate,
  depositAllowed,
  noRefundFrom,
  quote,
  refundAmount,
  refundTierOn,
  type PayMode,
} from '../domain/pricing.ts';
import { clock, secondsFromNow, todayIso } from '../lib/clock.ts';
import { ApiError, badRequest, conflict, notFound } from '../lib/errors.ts';
import { coverPhotos, seatsLeft, toReviewDto } from './catalog.ts';

type BookingRow = typeof bookings.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;

export type TravellerInput = { name: string; age: number; gender: Gender; phone: string; isYou?: boolean };

const IST_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

/* ───────────────────────────── Reading ───────────────────────────── */

async function loadBookingDtos(ctx: AppContext, rows: BookingRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((b) => b.id);
  const tripIds = [...new Set(rows.map((b) => b.tripId))];
  const [tripRows, depRows, travellerRows, paymentRows, reviewRows, covers, requestRows] = await Promise.all([
    ctx.db
      .select({ trip: trips, organiser: organisers })
      .from(trips)
      .innerJoin(organisers, eq(organisers.id, trips.organiserId))
      .where(inArray(trips.id, tripIds)),
    ctx.db.select().from(departures).where(inArray(departures.id, [...new Set(rows.map((b) => b.departureId))])),
    ctx.db.select().from(bookingTravellers).where(inArray(bookingTravellers.bookingId, ids)).orderBy(asc(bookingTravellers.position)),
    ctx.db
      .select()
      .from(payments)
      .where(and(inArray(payments.bookingId, ids), inArray(payments.status, ['paid', 'refunded'])))
      .orderBy(asc(payments.paidAt)),
    ctx.db.select().from(reviews).where(inArray(reviews.bookingId, ids)),
    coverPhotos(ctx, tripIds),
    ctx.db
      .select()
      .from(cancellationRequests)
      .where(inArray(cancellationRequests.bookingId, ids))
      .orderBy(desc(cancellationRequests.createdAt)),
  ]);
  const tripById = new Map(tripRows.map((r) => [r.trip.id, r]));
  const depById = new Map(depRows.map((d) => [d.id, d]));
  const today = todayIso();

  return rows.map((b) => {
    const { trip, organiser } = tripById.get(b.tripId)!;
    const dep = depById.get(b.departureId)!;
    const paid = paymentRows.filter((p) => p.bookingId === b.id);
    const paidTotal = paid.reduce((sum, p) => sum + p.amount, 0);
    const start = dep.startDate;
    const end = addDaysIso(start, trip.days - 1);
    const rules = b.refundRules ?? STANDARD_REFUND_RULES;
    const tier = refundTierOn(start, today, rules);
    const confirmed = b.status === 'confirmed';
    const isPast = end < today;
    // The organiser names the leader any time; travellers see them 48 hours before departure.
    const leaderFrom = addDaysIso(start, -2);
    const review = reviewRows.find((r) => r.bookingId === b.id);
    // The newest request; withdrawn ones no longer matter to the traveller.
    const request = requestRows.find((r) => r.bookingId === b.id && r.status !== 'withdrawn');
    return {
      id: b.id,
      status: b.status,
      tripId: b.tripId,
      departureId: b.departureId,
      seats: b.seats,
      pricePerSeat: b.pricePerSeat,
      total: b.total,
      payMode: b.payMode,
      refund: b.refundAmount ?? undefined,
      cancelledBy: b.cancelledBy ?? undefined,
      travellers: travellerRows
        .filter((t) => t.bookingId === b.id)
        .map((t) => ({ name: t.name, age: t.age, gender: t.gender, phone: t.phone, isYou: t.isYou })),
      payments: paid.map((p) => ({
        id: p.id,
        kind: p.kind,
        amount: p.amount,
        method: p.method,
        /** "YYYY-MM-DD" in India */
        date: IST_DATE.format(p.paidAt ?? p.createdAt),
      })),
      trip: {
        id: trip.id,
        title: trip.title,
        destination: trip.destination,
        days: trip.days,
        palette: trip.palette,
        photo: covers.get(trip.id),
        pickupCity: trip.pickupCity,
        pickupPoint: trip.pickupPoint,
        pickupTime: trip.pickupTime,
        organiser: { id: organiser.id, name: organiser.name, initials: organiser.initials },
      },
      departure: {
        id: dep.id,
        start,
        end,
        /** "YYYY-MM-DD" from which the trip leader's details are shared. */
        leaderFrom,
        leader:
          confirmed && dep.leaderName && dep.leaderPhone && today >= leaderFrom
            ? { name: dep.leaderName, phone: dep.leaderPhone }
            : undefined,
        groupChatUrl: confirmed && !isPast ? (dep.groupChatUrl ?? undefined) : undefined,
      },
      review: review ? toReviewDto(review) : undefined,
      /** The traveller's latest cancellation request, waiting for or decided by Compass. */
      cancellationRequest: request ? toCancellationRequestDto(request) : undefined,
      /** The refund rules this booking follows (the trip's when it was booked). */
      cancellation: rules,
      summary: {
        paid: paidTotal,
        balance: b.status === 'confirmed' ? Math.max(b.total - paidTotal, 0) : 0,
        balanceDueDate: balanceDueDate(start),
        noRefundFrom: noRefundFrom(start, rules),
        refundPercentNow: tier.percent,
        refundIfCancelledNow: refundAmount(paidTotal, tier.percent),
        isPast,
        canReview: confirmed && isPast && !review,
        canRequestCancellation: confirmed && start > today && request?.status !== 'pending',
      },
    };
  });
}

export type BookingDto = Awaited<ReturnType<typeof loadBookingDtos>>[number];

type CancellationRequestRow = typeof cancellationRequests.$inferSelect;

export function toCancellationRequestDto(r: CancellationRequestRow) {
  return {
    id: r.id,
    status: r.status,
    reason: r.reason ?? undefined,
    requestedAt: r.createdAt.toISOString(),
    paidAtRequest: r.paidAtRequest,
    refundPercent: r.refundPercent,
    /** What the booking's refund rules give on the day of the request. */
    refundQuote: r.refundQuote,
    /** What Compass approved, once approved. */
    refundAmount: r.refundAmount ?? undefined,
    adminNote: r.adminNote ?? undefined,
    decidedAt: r.decidedAt?.toISOString(),
  };
}

export async function listMyBookings(ctx: AppContext, userId: string) {
  const rows = await ctx.db
    .select()
    .from(bookings)
    .where(and(eq(bookings.userId, userId), inArray(bookings.status, ['confirmed', 'cancelled'])))
    .orderBy(desc(bookings.createdAt));
  return loadBookingDtos(ctx, rows);
}

async function ownBookingRow(ctx: AppContext, userId: string, code: string) {
  const [row] = await ctx.db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, code), eq(bookings.userId, userId)))
    .limit(1);
  if (!row) throw notFound('That booking');
  return row;
}

export async function getMyBooking(ctx: AppContext, userId: string, code: string) {
  const row = await ownBookingRow(ctx, userId, code);
  const [dto] = await loadBookingDtos(ctx, [row]);
  return dto!;
}

/* ───────────────────────────── Seat holds ───────────────────────────── */

/** Locks the departure row so seat counts can't change under us until the transaction ends. */
async function lockDeparture(tx: Tx, departureId: string) {
  const [row] = await tx
    .select({ departure: departures, trip: trips })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(eq(departures.id, departureId))
    .for('update', { of: departures });
  if (!row) throw notFound('That departure');
  return row;
}

function assertBookable(departure: typeof departures.$inferSelect, trip: typeof trips.$inferSelect) {
  if (trip.status !== 'published' || departure.status !== 'open' || !departure.published) {
    throw conflict('departure_closed', 'This departure is no longer taking bookings.');
  }
  if (departure.startDate <= todayIso()) {
    throw conflict('departure_started', 'This departure has already left. Please pick another date.');
  }
  if (addDaysIso(departure.startDate, -departure.bookingsCloseDays) <= todayIso()) {
    throw conflict('bookings_closed', 'Bookings for this departure have closed. Please pick another date.');
  }
}

export async function createHold(ctx: AppContext, userId: string, input: { departureId: string; seats: number }) {
  return ctx.db.transaction(async (tx) => {
    const { departure, trip } = await lockDeparture(tx, input.departureId);
    assertBookable(departure, trip);

    // One live hold per traveller per departure: changing the seat count replaces it.
    await tx
      .update(seatHolds)
      .set({ releasedAt: clock.now() })
      .where(
        and(
          eq(seatHolds.userId, userId),
          eq(seatHolds.departureId, departure.id),
          isNull(seatHolds.releasedAt),
        ),
      );

    const left = (await seatsLeft(tx, [departure.id])).get(departure.id) ?? 0;
    if (input.seats > left) {
      throw conflict(
        'not_enough_seats',
        left === 0 ? 'This departure just sold out.' : `Only ${left} ${left === 1 ? 'seat is' : 'seats are'} left on this departure.`,
      );
    }
    const [hold] = await tx
      .insert(seatHolds)
      .values({
        departureId: departure.id,
        userId,
        seats: input.seats,
        expiresAt: secondsFromNow(HOLD_SECONDS),
        createdAt: clock.now(),
      })
      .returning();
    return {
      id: hold!.id,
      departureId: hold!.departureId,
      seats: hold!.seats,
      expiresAt: hold!.expiresAt.toISOString(),
      seatsLeft: left - input.seats,
    };
  });
}

export async function releaseHold(ctx: AppContext, userId: string, holdId: string) {
  await ctx.db
    .update(seatHolds)
    .set({ releasedAt: clock.now() })
    .where(and(eq(seatHolds.id, holdId), eq(seatHolds.userId, userId), isNull(seatHolds.releasedAt)));
}

/* ───────────────────────────── Booking and paying ───────────────────────────── */

export async function createBooking(
  ctx: AppContext,
  userId: string,
  input: { holdId: string; payMode: PayMode; travellers: TravellerInput[] },
) {
  const code = await ctx.db.transaction(async (tx) => {
    const [hold] = await tx
      .select()
      .from(seatHolds)
      .where(and(eq(seatHolds.id, input.holdId), eq(seatHolds.userId, userId)))
      .limit(1);
    if (!hold) throw notFound('That seat hold');
    if (hold.releasedAt || hold.expiresAt <= clock.now()) {
      throw conflict('hold_expired', 'Your seats were released after 10 minutes. Please start again.');
    }
    const { departure, trip } = await lockDeparture(tx, hold.departureId);
    assertBookable(departure, trip);

    if (input.travellers.length !== hold.seats) {
      throw badRequest(`Add details for all ${hold.seats} travellers.`);
    }
    if (input.travellers.filter((t) => t.isYou).length > 1) {
      throw badRequest('Only one traveller can be you.');
    }
    if (input.payMode === 'deposit' && !depositAllowed(departure.startDate, todayIso())) {
      throw conflict('full_payment_required', 'This trip leaves within 7 days, so the full amount is due now.');
    }

    // A retry for the same hold replaces the earlier unpaid attempt.
    const stale = await tx
      .update(bookings)
      .set({ status: 'expired' })
      .where(and(eq(bookings.holdId, hold.id), eq(bookings.status, 'pending_payment')))
      .returning({ id: bookings.id });
    if (stale.length > 0) {
      await tx
        .update(payments)
        .set({ status: 'failed' })
        .where(and(inArray(payments.bookingId, stale.map((s) => s.id)), eq(payments.status, 'created')));
    }

    const id = `CMP-${await nextval(tx, bookingCodeSeq)}`;
    const amounts = quote(departure.price, hold.seats, input.payMode);
    await tx.insert(bookings).values({
      id,
      userId,
      tripId: trip.id,
      departureId: departure.id,
      holdId: hold.id,
      seats: hold.seats,
      pricePerSeat: departure.price,
      total: amounts.total,
      payMode: input.payMode,
      refundRules: trip.refundRules,
      status: 'pending_payment',
      createdAt: clock.now(),
    });
    await tx.insert(bookingTravellers).values(
      input.travellers.map((t, position) => ({
        bookingId: id,
        position,
        name: t.name,
        age: t.age,
        gender: t.gender,
        phone: t.phone,
        isYou: Boolean(t.isYou),
      })),
    );
    return id;
  });

  const payment = await startPayment(ctx, userId, code);
  return { booking: await getMyBooking(ctx, userId, code), payment };
}

/** Amount due now on a booking, and what kind of payment that is. */
function amountDue(booking: BookingRow, paidSoFar: number) {
  if (booking.status === 'pending_payment') {
    const { payNow } = quote(booking.pricePerSeat, booking.seats, booking.payMode);
    return { kind: booking.payMode, amount: payNow };
  }
  if (booking.status === 'confirmed') {
    return { kind: 'balance' as const, amount: Math.max(booking.total - paidSoFar, 0) };
  }
  return null;
}

async function paidSoFar(db: AppContext['db'] | Tx, bookingId: string) {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)::int` })
    .from(payments)
    .where(and(eq(payments.bookingId, bookingId), eq(payments.status, 'paid')));
  return row?.total ?? 0;
}

/**
 * Opens a payment order for whatever is due: the deposit or full amount on a new booking,
 * or the balance on a confirmed one. The app passes the order to the gateway's checkout.
 */
export async function startPayment(ctx: AppContext, userId: string, code: string) {
  const booking = await ownBookingRow(ctx, userId, code);
  const due = amountDue(booking, await paidSoFar(ctx.db, booking.id));
  if (!due) throw conflict('booking_closed', 'This booking is no longer active.');
  if (due.amount === 0) throw conflict('nothing_due', 'This booking is fully paid.');
  if (await pendingRequest(ctx.db, booking.id)) {
    throw conflict('cancellation_pending', 'You asked to cancel this booking, so no more payments are needed while Compass reviews it.');
  }
  if (booking.status === 'confirmed') {
    const [dep] = await ctx.db.select().from(departures).where(eq(departures.id, booking.departureId)).limit(1);
    if (dep && dep.startDate <= todayIso()) {
      throw conflict('departure_started', 'This trip has already started; please pay the organiser directly.');
    }
  }

  const order = await ctx.payments.createOrder({ amount: due.amount, receipt: booking.id });
  // Only the newest order for a booking can be paid.
  await ctx.db
    .update(payments)
    .set({ status: 'failed' })
    .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'created')));
  const [payment] = await ctx.db
    .insert(payments)
    .values({
      bookingId: booking.id,
      kind: due.kind,
      amount: due.amount,
      provider: ctx.payments.name,
      providerOrderId: order.orderId,
      createdAt: clock.now(),
    })
    .returning();
  return {
    id: payment!.id,
    kind: payment!.kind,
    amount: payment!.amount,
    provider: payment!.provider,
    orderId: payment!.providerOrderId,
  };
}

/**
 * Called after the gateway's checkout succeeds. Verifies the payment, then confirms the
 * booking (turning the hold into taken seats) or records the balance.
 */
export async function confirmPayment(ctx: AppContext, userId: string, paymentId: string, payload: unknown) {
  const [row] = await ctx.db
    .select({ payment: payments, booking: bookings })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(eq(payments.id, paymentId), eq(bookings.userId, userId)))
    .limit(1);
  if (!row) throw notFound('That payment');
  if (row.payment.status === 'paid') return getMyBooking(ctx, userId, row.booking.id);
  if (row.payment.status !== 'created') {
    throw conflict('payment_closed', 'This payment link has expired. Please try paying again.');
  }

  const result = await ctx.payments.verify({
    orderId: row.payment.providerOrderId,
    amount: row.payment.amount,
    payload,
  });
  if (!result.ok) {
    await ctx.db.update(payments).set({ status: 'failed' }).where(eq(payments.id, paymentId));
    throw new ApiError(402, 'payment_failed', "The payment didn't go through, and you haven't been charged. Please try again.");
  }

  const outcome = await ctx.db.transaction(async (tx) => {
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, row.booking.id)).for('update');
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update');
    if (!booking || !payment) throw notFound('That payment');
    if (payment.status === 'paid') return 'ok' as const;

    await tx
      .update(payments)
      .set({ status: 'paid', providerPaymentId: result.paymentId, method: result.method, paidAt: clock.now() })
      .where(eq(payments.id, payment.id));

    if (booking.status !== 'pending_payment') return 'ok' as const; // Balance payment.

    const { departure } = await lockDeparture(tx, booking.departureId);
    const [hold] = booking.holdId
      ? await tx.select().from(seatHolds).where(eq(seatHolds.id, booking.holdId)).limit(1)
      : [];
    const holdLive = hold && !hold.releasedAt && hold.expiresAt > clock.now();
    // The hold covers our seats; if it lapsed while paying, they must still be free.
    const free = holdLive ? booking.seats : ((await seatsLeft(tx, [departure.id])).get(departure.id) ?? 0);

    if (departure.status !== 'open' || free < booking.seats) {
      await tx.update(bookings).set({ status: 'expired' }).where(eq(bookings.id, booking.id));
      return { refund: payment } as const;
    }
    if (hold && !hold.releasedAt) {
      await tx.update(seatHolds).set({ releasedAt: clock.now() }).where(eq(seatHolds.id, hold.id));
    }
    await tx
      .update(departures)
      .set({ seatsTaken: sql`${departures.seatsTaken} + ${booking.seats}` })
      .where(eq(departures.id, departure.id));
    await tx
      .update(bookings)
      .set({ status: 'confirmed', confirmedAt: clock.now() })
      .where(eq(bookings.id, booking.id));
    return 'ok' as const;
  });

  if (outcome !== 'ok') {
    await refundPayments(ctx, [{ ...outcome.refund, providerPaymentId: result.paymentId }], outcome.refund.amount);
    throw conflict(
      'seats_gone',
      `Sorry, the seats sold out while you were paying. Your ₹${outcome.refund.amount} will be refunded in 5–7 working days.`,
    );
  }
  return getMyBooking(ctx, userId, row.booking.id);
}

/** Refunds `amount` across paid payments, newest first (gateways refund per payment). */
async function refundPayments(ctx: AppContext, paid: PaymentRow[], amount: number) {
  let remaining = amount;
  for (const payment of [...paid].sort((a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0))) {
    if (remaining <= 0) break;
    if (!payment.providerPaymentId) continue;
    const part = Math.min(remaining, payment.amount);
    try {
      await ctx.payments.refund({ paymentId: payment.providerPaymentId, amount: part });
      await ctx.db.update(payments).set({ status: 'refunded' }).where(eq(payments.id, payment.id));
    } catch (err) {
      // The booking is already cancelled; finance retries failed refunds from the log.
      ctx.log.error({ err, paymentId: payment.id, amount: part }, 'Refund failed');
    }
    remaining -= part;
  }
}

async function pendingRequest(db: AppContext['db'] | Tx, bookingId: string) {
  const [row] = await db
    .select()
    .from(cancellationRequests)
    .where(and(eq(cancellationRequests.bookingId, bookingId), eq(cancellationRequests.status, 'pending')))
    .limit(1);
  return row;
}

/**
 * The traveller asks to cancel. Nothing is cancelled or refunded yet: the refund is quoted from
 * the booking's rules today, and a Compass admin approves or rejects the request.
 */
export async function requestCancellation(ctx: AppContext, userId: string, code: string, reason?: string) {
  await ctx.db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, code), eq(bookings.userId, userId)))
      .for('update');
    if (!booking) throw notFound('That booking');
    if (booking.status !== 'confirmed') throw conflict('booking_closed', 'This booking is already cancelled.');
    const [departure] = await tx.select().from(departures).where(eq(departures.id, booking.departureId)).limit(1);
    if (!departure || departure.startDate <= todayIso()) {
      throw conflict('departure_started', 'This trip has already started. Contact Compass support for help.');
    }
    if (await pendingRequest(tx, booking.id)) {
      throw conflict('cancellation_pending', 'You have already asked to cancel this booking. Compass will get back to you soon.');
    }
    const paidTotal = await paidSoFar(tx, booking.id);
    const rules = booking.refundRules ?? STANDARD_REFUND_RULES;
    const percent = refundTierOn(departure.startDate, todayIso(), rules).percent;
    await tx.insert(cancellationRequests).values({
      bookingId: booking.id,
      userId,
      reason: reason || null,
      paidAtRequest: paidTotal,
      refundPercent: percent,
      refundQuote: refundAmount(paidTotal, percent),
      createdAt: clock.now(),
    });
  });
  return getMyBooking(ctx, userId, code);
}

/** The traveller changes their mind before Compass decides. */
export async function withdrawCancellation(ctx: AppContext, userId: string, code: string) {
  const booking = await ownBookingRow(ctx, userId, code);
  const request = await pendingRequest(ctx.db, booking.id);
  if (!request) throw conflict('no_pending_request', 'There is no cancellation request to withdraw.');
  await ctx.db
    .update(cancellationRequests)
    .set({ status: 'withdrawn', decidedAt: clock.now() })
    .where(and(eq(cancellationRequests.id, request.id), eq(cancellationRequests.status, 'pending')));
  return getMyBooking(ctx, userId, code);
}

/**
 * Admin: approve a cancellation request. Cancels the booking, frees its seats and refunds
 * `refundAmount` (the quote unless the admin chose another amount, never more than was paid).
 */
export async function approveCancellation(
  ctx: AppContext,
  adminId: string,
  requestId: string,
  input: { refundAmount?: number; note?: string },
) {
  const { refund, paid } = await ctx.db.transaction(async (tx) => {
    const [request] = await tx.select().from(cancellationRequests).where(eq(cancellationRequests.id, requestId)).for('update');
    if (!request) throw notFound('That cancellation request');
    if (request.status !== 'pending') throw conflict('request_decided', 'This request has already been dealt with.');
    const [booking] = await tx.select().from(bookings).where(eq(bookings.id, request.bookingId)).for('update');
    if (!booking || booking.status !== 'confirmed') throw conflict('booking_closed', 'This booking is no longer active.');

    const { departure } = await lockDeparture(tx, booking.departureId);
    const paidRows = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.bookingId, booking.id), eq(payments.status, 'paid')));
    const paidTotal = paidRows.reduce((sum, p) => sum + p.amount, 0);
    const amount = input.refundAmount ?? Math.min(request.refundQuote, paidTotal);
    if (amount > paidTotal) throw badRequest(`The refund can’t be more than the ₹${paidTotal} paid.`);

    await tx
      .update(bookings)
      .set({ status: 'cancelled', cancelledBy: 'traveller', cancelledAt: clock.now(), refundAmount: amount })
      .where(eq(bookings.id, booking.id));
    await tx
      .update(departures)
      .set({ seatsTaken: sql`greatest(${departures.seatsTaken} - ${booking.seats}, 0)` })
      .where(eq(departures.id, departure.id));
    await tx
      .update(cancellationRequests)
      .set({ status: 'approved', refundAmount: amount, adminNote: input.note || null, decidedBy: adminId, decidedAt: clock.now() })
      .where(eq(cancellationRequests.id, request.id));
    return { refund: amount, paid: paidRows };
  });

  if (refund > 0) await refundPayments(ctx, paid, refund);
}

/** Admin: keep the booking, and tell the traveller why. */
export async function rejectCancellation(ctx: AppContext, adminId: string, requestId: string, note: string) {
  const [row] = await ctx.db
    .update(cancellationRequests)
    .set({ status: 'rejected', adminNote: note, decidedBy: adminId, decidedAt: clock.now() })
    .where(and(eq(cancellationRequests.id, requestId), eq(cancellationRequests.status, 'pending')))
    .returning({ id: cancellationRequests.id });
  if (!row) throw conflict('request_decided', 'This request has already been dealt with, or doesn’t exist.');
}

/* ───────────────────────────── Reviews ───────────────────────────── */

/** "Aarav Mehta" → "Aarav M." */
function shortName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first!;
}

/** A traveller rates a trip they finished. One review per booking. */
export async function reviewBooking(ctx: AppContext, userId: string, code: string, input: { rating: number; body?: string }) {
  const booking = await ownBookingRow(ctx, userId, code);
  if (booking.status !== 'confirmed') throw conflict('not_reviewable', 'Only trips you went on can be reviewed.');
  const [dep] = await ctx.db.select().from(departures).where(eq(departures.id, booking.departureId)).limit(1);
  const [trip] = await ctx.db.select({ days: trips.days }).from(trips).where(eq(trips.id, booking.tripId)).limit(1);
  if (!dep || !trip) throw notFound('That booking');
  if (addDaysIso(dep.startDate, trip.days - 1) >= todayIso()) {
    throw conflict('trip_not_finished', 'You can review this trip once it has finished.');
  }
  const [author] = await ctx.db.select({ name: users.name, city: users.city }).from(users).where(eq(users.id, userId)).limit(1);
  const inserted = await ctx.db
    .insert(reviews)
    .values({
      tripId: booking.tripId,
      bookingId: booking.id,
      userId,
      authorName: shortName(author?.name ?? 'Compass traveller'),
      authorCity: author?.city,
      rating: input.rating,
      body: input.body,
      tripDate: dep.startDate,
      createdAt: clock.now(),
    })
    .onConflictDoNothing({ target: reviews.bookingId })
    .returning({ id: reviews.id });
  if (inserted.length === 0) throw conflict('already_reviewed', 'You have already reviewed this trip.');
  return getMyBooking(ctx, userId, code);
}
