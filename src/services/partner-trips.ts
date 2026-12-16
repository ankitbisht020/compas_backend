/**
 * Organisers' trips: the itinerary (trip), its photos, dated departures and refund rules,
 * from draft to review to live.
 */
import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, gte, inArray, max, min, ne, sql } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import type { Tx } from '../db/client.ts';
import {
  bookings,
  departures,
  organisers,
  reviews,
  tripPhotos,
  trips,
  type Category,
  type ItineraryDay,
  type RefundRules,
} from '../db/schema.ts';
import { commissionRateFor, seatPayout } from '../domain/fees.ts';
import { addDaysIso, REFUND_PRESETS, refundRulesProblem, STANDARD_REFUND_RULES } from '../domain/pricing.ts';
import { clock, todayIso } from '../lib/clock.ts';
import { ApiError, badRequest, conflict, notFound } from '../lib/errors.ts';
import { removeUpload, saveJpeg } from '../lib/uploads.ts';
import { mediaUrl } from './catalog.ts';
import { slugify } from './partner-account.ts';

/** An organiser's first trips are checked by Compass before they go live. */
export const TRIPS_REVIEWED_BEFORE_AUTO_PUBLISH = 3;
export const MAX_PHOTOS_PER_TRIP = 10;

const TYPE_LABELS: Record<Category, string> = {
  trek: 'Trek',
  backpack: 'Backpacking',
  weekend: 'Weekend trip',
  snow: 'Snow trek',
  women: 'Women-only',
};
const PALETTES = ['sky', 'peach', 'snow', 'forest', 'meadow', 'lilac'];

type TripRow = typeof trips.$inferSelect;
type DepartureRow = typeof departures.$inferSelect;

export type TripInput = Partial<{
  title: string;
  destination: string;
  days: number;
  nights: number | null;
  pickupCity: string;
  pickupPoint: string;
  pickupTime: string;
  ageMin: number | null;
  ageMax: number | null;
  categories: Category[];
  difficulty: 'Easy' | 'Moderate' | 'Difficult';
  itinerary: ItineraryDay[];
  included: string[];
  excluded: string[];
}>;

/* ───────────────────────────── Reading ───────────────────────────── */

async function ownTrip(db: AppContext['db'] | Tx, organiserId: string, tripId: string) {
  const [trip] = await db
    .select()
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.organiserId, organiserId), ne(trips.status, 'archived')))
    .limit(1);
  if (!trip) throw notFound('That trip');
  return trip;
}

async function ownDeparture(db: AppContext['db'] | Tx, organiserId: string, departureId: string) {
  const [row] = await db
    .select({ departure: departures, trip: trips })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(and(eq(departures.id, departureId), eq(trips.organiserId, organiserId)))
    .limit(1);
  if (!row) throw notFound('That departure');
  return row;
}

async function getOrganiserRow(ctx: AppContext, organiserId: string) {
  const [org] = await ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1);
  if (!org) throw notFound('That organiser');
  return org;
}

/** Seats on bookings that still count (confirmed, or waiting for payment) per departure. */
async function bookedSeats(db: AppContext['db'] | Tx, departureIds: string[]) {
  if (departureIds.length === 0) return new Map<string, { confirmed: number; any: number }>();
  const rows = await db
    .select({
      departureId: bookings.departureId,
      confirmed: sql<number>`coalesce(sum(${bookings.seats}) filter (where ${bookings.status} = 'confirmed'), 0)::int`,
      any: sql<number>`count(*) filter (where ${bookings.status} in ('confirmed', 'pending_payment'))::int`,
    })
    .from(bookings)
    .where(inArray(bookings.departureId, departureIds))
    .groupBy(bookings.departureId);
  return new Map(rows.map((r) => [r.departureId, { confirmed: r.confirmed, any: r.any }]));
}

export function departureEnd(start: string, days: number) {
  return addDaysIso(start, days - 1);
}

function toPartnerDepartureDto(d: DepartureRow, days: number, booked?: { any: number }) {
  return {
    id: d.id,
    start: d.startDate,
    end: departureEnd(d.startDate, days),
    capacity: d.capacity,
    seatsBooked: d.seatsTaken,
    price: d.price,
    minGroup: d.minGroup ?? undefined,
    bookingsCloseDays: d.bookingsCloseDays,
    published: d.published,
    cancelled: d.status === 'cancelled',
    /** Bookings exist, so the date can't change and the departure can't be deleted. */
    hasBookings: (booked?.any ?? 0) > 0,
  };
}

/** The organiser's trips with their status, next departure and seats, plus counts per status. */
export async function listPartnerTrips(ctx: AppContext, organiserId: string) {
  const rows = await ctx.db
    .select()
    .from(trips)
    .where(and(eq(trips.organiserId, organiserId), ne(trips.status, 'archived')))
    .orderBy(desc(trips.updatedAt));
  const ids = rows.map((t) => t.id);
  const [deps, ratings, covers] = await Promise.all([
    ids.length
      ? ctx.db
          .select()
          .from(departures)
          .where(and(inArray(departures.tripId, ids), eq(departures.status, 'open'), gte(departures.startDate, todayIso())))
          .orderBy(asc(departures.startDate))
      : [],
    ids.length
      ? ctx.db
          .select({ tripId: reviews.tripId, avg: sql<number>`avg(${reviews.rating})::float`, n: sql<number>`count(*)::int` })
          .from(reviews)
          .where(inArray(reviews.tripId, ids))
          .groupBy(reviews.tripId)
      : [],
    ids.length
      ? ctx.db
          .select({ tripId: tripPhotos.tripId, path: tripPhotos.path })
          .from(tripPhotos)
          .where(and(inArray(tripPhotos.tripId, ids), eq(tripPhotos.position, 0)))
      : [],
  ]);

  const list = rows.map((t) => {
    const upcoming = deps.filter((d) => d.tripId === t.id);
    const next = upcoming[0];
    const rating = ratings.find((r) => r.tripId === t.id);
    const cover = covers.find((c) => c.tripId === t.id);
    return {
      id: t.id,
      title: t.title,
      days: t.days,
      /** Lowest departure price; undefined until a departure has a price. */
      fromPrice: t.price > 0 ? t.price : undefined,
      status: t.status,
      reviewNote: t.reviewNote ?? undefined,
      palette: t.palette,
      photo: cover ? mediaUrl(ctx, cover.path) : undefined,
      nextDeparture: next ? { start: next.startDate, end: departureEnd(next.startDate, t.days) } : undefined,
      upcomingDepartures: upcoming.length,
      seatsBooked: upcoming.reduce((sum, d) => sum + d.seatsTaken, 0),
      seatsTotal: upcoming.reduce((sum, d) => sum + d.capacity, 0),
      rating: rating ? Math.round(rating.avg * 10) / 10 : undefined,
      reviewCount: rating?.n ?? 0,
    };
  });
  const countOf = (status: TripRow['status']) => list.filter((t) => t.status === status).length;
  return {
    trips: list,
    counts: { all: list.length, published: countOf('published'), in_review: countOf('in_review'), draft: countOf('draft') },
  };
}

/** Everything the trip editor needs. */
export async function getPartnerTrip(ctx: AppContext, organiserId: string, tripId: string) {
  const [trip, org] = await Promise.all([ownTrip(ctx.db, organiserId, tripId), getOrganiserRow(ctx, organiserId)]);
  const [photos, deps] = await Promise.all([
    ctx.db.select().from(tripPhotos).where(eq(tripPhotos.tripId, tripId)).orderBy(asc(tripPhotos.position)),
    ctx.db.select().from(departures).where(eq(departures.tripId, tripId)).orderBy(asc(departures.startDate)),
  ]);
  const booked = await bookedSeats(ctx.db, deps.map((d) => d.id));
  return {
    trip: {
      id: trip.id,
      status: trip.status,
      reviewNote: trip.reviewNote ?? undefined,
      title: trip.title,
      destination: trip.destination,
      days: trip.days,
      nights: trip.nights,
      pickupCity: trip.pickupCity,
      pickupPoint: trip.pickupPoint,
      pickupTime: trip.pickupTime,
      ageMin: trip.ageMin,
      ageMax: trip.ageMax,
      categories: trip.categories,
      difficulty: trip.difficulty,
      itinerary: trip.itinerary,
      included: trip.included,
      excluded: trip.excluded,
      palette: trip.palette,
      photos: photos.map((p) => ({ id: p.id, url: mediaUrl(ctx, p.path) })),
      /** null: the standard Compass rules apply. */
      refundRules: trip.refundRules,
    },
    departures: deps.map((d) => toPartnerDepartureDto(d, trip.days, booked.get(d.id))),
    cancellation: {
      /** Only organisers a Compass admin has allowed can change the rules. */
      customAllowed: org.customCancellation,
      standard: STANDARD_REFUND_RULES,
      presets: REFUND_PRESETS,
    },
    missing: missingForSubmit(trip, photos.length, deps),
  };
}

/** What still has to be filled in before the trip can go for review. */
function missingForSubmit(trip: TripRow, photoCount: number, deps: DepartureRow[]) {
  const missing: string[] = [];
  if (!trip.destination) missing.push('Destination');
  if (!trip.pickupCity || !trip.pickupPoint || !trip.pickupTime) missing.push('Pickup city, point and time');
  if (trip.categories.length === 0) missing.push('At least one trip style');
  if (trip.itinerary.length === 0 || trip.itinerary.some((d) => !d.title)) missing.push('A title for each day of the itinerary');
  if (photoCount === 0) missing.push('At least one photo');
  if (!deps.some((d) => d.status === 'open' && d.published && d.startDate > todayIso())) {
    missing.push('At least one published departure');
  }
  return missing;
}

/* ───────────────────────────── Trip details ───────────────────────────── */

function typeLabelFor(categories: Category[]) {
  const main = categories.find((c) => c !== 'women') ?? categories[0];
  return main ? TYPE_LABELS[main] : 'Trip';
}

export async function createTrip(ctx: AppContext, organiserId: string, input: TripInput & { title: string }) {
  const base = slugify(input.title);
  const taken = new Set((await ctx.db.select({ id: trips.id }).from(trips)).map((r) => r.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;

  const categories = input.categories ?? [];
  await ctx.db.insert(trips).values({
    id,
    organiserId,
    status: 'draft',
    title: input.title,
    destination: input.destination ?? '',
    categories,
    typeLabel: typeLabelFor(categories),
    difficulty: input.difficulty ?? 'Moderate',
    price: 0,
    days: input.days ?? 1,
    nights: input.nights ?? null,
    ageMin: input.ageMin ?? null,
    ageMax: input.ageMax ?? null,
    pickupCity: input.pickupCity ?? '',
    pickupPoint: input.pickupPoint ?? '',
    pickupTime: input.pickupTime ?? '',
    maxGroup: 0,
    palette: PALETTES[taken.size % PALETTES.length]!,
    itinerary: input.itinerary ?? [],
    included: input.included ?? [],
    excluded: input.excluded ?? [],
  });
  return getPartnerTrip(ctx, organiserId, id);
}

export async function updateTrip(ctx: AppContext, organiserId: string, tripId: string, input: TripInput) {
  const trip = await ownTrip(ctx.db, organiserId, tripId);
  const update: Partial<TripRow> = { ...input, updatedAt: clock.now() };
  if (input.categories) update.typeLabel = typeLabelFor(input.categories);
  // A live trip can't be emptied out: the same checks as submitting apply.
  if (trip.status === 'published') {
    const next = { ...trip, ...update } as TripRow;
    const [photos] = await ctx.db.select({ n: count() }).from(tripPhotos).where(eq(tripPhotos.tripId, tripId));
    const deps = await ctx.db.select().from(departures).where(eq(departures.tripId, tripId));
    const missing = missingForSubmit(next, photos?.n ?? 0, deps);
    if (missing.length > 0) throw badRequest(`A live trip needs: ${missing.join(', ').toLowerCase()}.`, { missing });
  }
  await ctx.db.update(trips).set(update).where(eq(trips.id, tripId));
  return getPartnerTrip(ctx, organiserId, tripId);
}

/** Sends a trip for review, or publishes it straight away once the organiser has enough live trips. */
export async function submitTrip(ctx: AppContext, organiserId: string, tripId: string) {
  const trip = await ownTrip(ctx.db, organiserId, tripId);
  if (trip.status === 'published') return getPartnerTrip(ctx, organiserId, tripId);
  const org = await getOrganiserRow(ctx, organiserId);
  if (org.applicationStatus !== 'approved') {
    throw new ApiError(
      403,
      'application_not_approved',
      org.applicationStatus === 'submitted'
        ? 'Compass is still checking your business documents. You can submit trips once your application is approved.'
        : 'Add your business documents and submit your application first. Trips go live once Compass approves it.',
    );
  }
  const [photos] = await ctx.db.select({ n: count() }).from(tripPhotos).where(eq(tripPhotos.tripId, tripId));
  const deps = await ctx.db.select().from(departures).where(eq(departures.tripId, tripId));
  const missing = missingForSubmit(trip, photos?.n ?? 0, deps);
  if (missing.length > 0) {
    throw new ApiError(400, 'trip_incomplete', `Before submitting, add: ${missing.join(', ').toLowerCase()}.`, { missing });
  }
  const [live] = await ctx.db
    .select({ n: count() })
    .from(trips)
    .where(and(eq(trips.organiserId, organiserId), eq(trips.status, 'published')));
  const status = (live?.n ?? 0) >= TRIPS_REVIEWED_BEFORE_AUTO_PUBLISH ? 'published' : 'in_review';
  await ctx.db
    .update(trips)
    .set({ status, submittedAt: clock.now(), reviewNote: null, updatedAt: clock.now() })
    .where(eq(trips.id, tripId));
  return getPartnerTrip(ctx, organiserId, tripId);
}

/** Admin: put a trip in review live. */
export async function approveTrip(ctx: AppContext, tripId: string) {
  const [row] = await ctx.db
    .update(trips)
    .set({ status: 'published', reviewNote: null, updatedAt: clock.now() })
    .where(and(eq(trips.id, tripId), eq(trips.status, 'in_review')))
    .returning({ id: trips.id, organiserId: trips.organiserId });
  if (!row) throw notFound('A trip waiting for review with that id');
  await ctx.db.transaction((tx) => refreshTripSummary(tx, tripId));
  return row;
}

/** Admin: send a trip back to draft with a note for the organiser. */
export async function rejectTrip(ctx: AppContext, tripId: string, note: string) {
  const [row] = await ctx.db
    .update(trips)
    .set({ status: 'draft', reviewNote: note, updatedAt: clock.now() })
    .where(and(eq(trips.id, tripId), eq(trips.status, 'in_review')))
    .returning({ id: trips.id });
  if (!row) throw notFound('A trip waiting for review with that id');
  return row;
}

/* ───────────────────────────── Refund rules ───────────────────────────── */

export async function setRefundRules(ctx: AppContext, organiserId: string, tripId: string, rules: RefundRules | null) {
  const org = await getOrganiserRow(ctx, organiserId);
  if (!org.customCancellation) {
    throw new ApiError(
      403,
      'custom_cancellation_disabled',
      'Your trips use the standard Compass refund rules. Contact Compass if you need different rules.',
    );
  }
  await ownTrip(ctx.db, organiserId, tripId);
  if (rules) {
    const problem = refundRulesProblem(rules);
    if (problem) throw badRequest(problem);
  }
  await ctx.db.update(trips).set({ refundRules: rules, updatedAt: clock.now() }).where(eq(trips.id, tripId));
  return getPartnerTrip(ctx, organiserId, tripId);
}

/* ───────────────────────────── Photos ───────────────────────────── */

export type UploadedImage = { buffer: Buffer; mimetype: string };

/**
 * Saves uploaded photos as JPEGs at most 1600 px wide. Re-encoding drops EXIF data,
 * including any GPS location, and turns the image the right way up first.
 */
export async function addTripPhotos(ctx: AppContext, organiserId: string, tripId: string, files: UploadedImage[]) {
  if (files.length === 0) throw badRequest('Choose at least one photo.');
  await ownTrip(ctx.db, organiserId, tripId);
  const [existing] = await ctx.db
    .select({ n: count(), last: max(tripPhotos.position) })
    .from(tripPhotos)
    .where(eq(tripPhotos.tripId, tripId));
  const have = existing?.n ?? 0;
  if (have + files.length > MAX_PHOTOS_PER_TRIP) {
    throw badRequest(`A trip can have up to ${MAX_PHOTOS_PER_TRIP} photos; you can add ${MAX_PHOTOS_PER_TRIP - have} more.`);
  }

  const saved: { path: string; position: number }[] = [];
  let position = have === 0 ? 0 : (existing?.last ?? have - 1) + 1;
  try {
    for (const file of files) {
      const path = `trips/${tripId}-${randomUUID().slice(0, 8)}.jpg`;
      await saveJpeg(ctx, file.buffer, path, { width: 1600 });
      saved.push({ path, position: position++ });
    }
  } catch (err) {
    // All or nothing: don't leave half of a batch behind.
    await Promise.all(saved.map((s) => removeUpload(ctx, s.path)));
    throw err;
  }
  await ctx.db.insert(tripPhotos).values(saved.map((s) => ({ tripId, ...s })));
  return getPartnerTrip(ctx, organiserId, tripId);
}

export async function removeTripPhoto(ctx: AppContext, organiserId: string, tripId: string, photoId: string) {
  const trip = await ownTrip(ctx.db, organiserId, tripId);
  const photos = await ctx.db.select().from(tripPhotos).where(eq(tripPhotos.tripId, tripId)).orderBy(asc(tripPhotos.position));
  const photo = photos.find((p) => p.id === photoId);
  if (!photo) throw notFound('That photo');
  if (trip.status === 'published' && photos.length === 1) throw conflict('last_photo', 'A live trip needs at least one photo.');
  await ctx.db.transaction(async (tx) => {
    await tx.delete(tripPhotos).where(eq(tripPhotos.id, photoId));
    const rest = photos.filter((p) => p.id !== photoId);
    for (const [i, p] of rest.entries()) {
      if (p.position !== i) await tx.update(tripPhotos).set({ position: i }).where(eq(tripPhotos.id, p.id));
    }
  });
  // Demo photos are shared seed files; only remove files uploaded through the portal.
  if (/^trips\/.+-[0-9a-f]{8}\.jpg$/.test(photo.path)) {
    await removeUpload(ctx, photo.path);
  }
  return getPartnerTrip(ctx, organiserId, tripId);
}

/** Puts the photos in the given order; the first becomes the cover. */
export async function reorderTripPhotos(ctx: AppContext, organiserId: string, tripId: string, ids: string[]) {
  await ownTrip(ctx.db, organiserId, tripId);
  const photos = await ctx.db.select({ id: tripPhotos.id }).from(tripPhotos).where(eq(tripPhotos.tripId, tripId));
  const known = new Set(photos.map((p) => p.id));
  if (ids.length !== photos.length || !ids.every((id) => known.has(id)) || new Set(ids).size !== ids.length) {
    throw badRequest('Send every photo of the trip exactly once.');
  }
  await ctx.db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) await tx.update(tripPhotos).set({ position: i }).where(eq(tripPhotos.id, id));
  });
  return getPartnerTrip(ctx, organiserId, tripId);
}

/* ───────────────────────────── Departures ───────────────────────────── */

/** Keeps the trip's "from" price and largest group in step with its departures. */
export async function refreshTripSummary(tx: Tx, tripId: string) {
  const [upcoming] = await tx
    .select({ price: min(departures.price), group: max(departures.capacity) })
    .from(departures)
    .where(
      and(
        eq(departures.tripId, tripId),
        eq(departures.status, 'open'),
        eq(departures.published, true),
        gte(departures.startDate, todayIso()),
      ),
    );
  const [any] = await tx
    .select({ price: min(departures.price), group: max(departures.capacity) })
    .from(departures)
    .where(eq(departures.tripId, tripId));
  const price = upcoming?.price ?? any?.price ?? 0;
  const group = upcoming?.group ?? any?.group ?? 0;
  await tx.update(trips).set({ price, maxGroup: group }).where(eq(trips.id, tripId));
}

/** One departure per date per trip: a second one on the same day is almost always a double click. Cancelled ones don't count. */
async function assertDateFree(tx: Tx, tripId: string, start: string, exceptId?: string) {
  const [clash] = await tx
    .select({ id: departures.id })
    .from(departures)
    .where(
      and(
        eq(departures.tripId, tripId),
        eq(departures.startDate, start),
        ne(departures.status, 'cancelled'),
        exceptId ? ne(departures.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (clash) {
    throw conflict('date_taken', 'This trip already has a departure on that date. Change its seats instead of adding another.');
  }
}

export async function addDeparture(
  ctx: AppContext,
  organiserId: string,
  tripId: string,
  input: { start: string; capacity: number; price: number; minGroup?: number | null; bookingsCloseDays?: number; published?: boolean },
) {
  await ownTrip(ctx.db, organiserId, tripId);
  await ctx.db.transaction(async (tx) => {
    await assertDateFree(tx, tripId, input.start);
    const base = `${tripId}-${input.start}`;
    const taken = new Set(
      (await tx.select({ id: departures.id }).from(departures).where(eq(departures.tripId, tripId))).map((d) => d.id),
    );
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    await tx.insert(departures).values({
      id,
      tripId,
      startDate: input.start,
      capacity: input.capacity,
      price: input.price,
      minGroup: input.minGroup ?? null,
      bookingsCloseDays: input.bookingsCloseDays ?? 2,
      published: input.published ?? true,
    });
    await refreshTripSummary(tx, tripId);
  });
  return getPartnerTrip(ctx, organiserId, tripId);
}

export async function updateDeparture(
  ctx: AppContext,
  organiserId: string,
  departureId: string,
  input: Partial<{ start: string; capacity: number; price: number; minGroup: number | null; bookingsCloseDays: number; published: boolean }>,
) {
  const { departure, trip } = await ownDeparture(ctx.db, organiserId, departureId);
  if (departure.status === 'cancelled') throw conflict('departure_cancelled', 'This departure was cancelled.');
  const booked = (await bookedSeats(ctx.db, [departureId])).get(departureId);
  if (input.start && input.start !== departure.startDate && (booked?.any ?? 0) > 0) {
    throw conflict('has_bookings', 'Travellers have booked this departure, so its date can’t change. Contact Compass to move it.');
  }
  await ctx.db.transaction(async (tx) => {
    const [locked] = await tx.select().from(departures).where(eq(departures.id, departureId)).for('update');
    const capacity = input.capacity ?? locked!.capacity;
    if (capacity < locked!.seatsTaken) {
      throw conflict('below_booked', `${locked!.seatsTaken} seats are already booked, so there must be at least that many.`);
    }
    const minGroup = input.minGroup === undefined ? locked!.minGroup : input.minGroup;
    if (minGroup != null && minGroup > capacity) throw badRequest('The minimum group can’t be more than the seats.');
    const { start, ...rest } = input;
    if (start && start !== locked!.startDate) await assertDateFree(tx, trip.id, start, departureId);
    await tx
      .update(departures)
      .set({ ...rest, startDate: start ?? locked!.startDate })
      .where(eq(departures.id, departureId));
    await refreshTripSummary(tx, trip.id);
  });
  return getPartnerTrip(ctx, organiserId, trip.id);
}

export async function deleteDeparture(ctx: AppContext, organiserId: string, departureId: string) {
  const { trip } = await ownDeparture(ctx.db, organiserId, departureId);
  const booked = (await bookedSeats(ctx.db, [departureId])).get(departureId);
  if ((booked?.any ?? 0) > 0) {
    throw conflict('has_bookings', 'Travellers have booked this departure, so it can’t be deleted. Unpublish it to stop new bookings.');
  }
  await ctx.db.transaction(async (tx) => {
    await tx.delete(departures).where(eq(departures.id, departureId));
    await refreshTripSummary(tx, trip.id);
  });
  return getPartnerTrip(ctx, organiserId, trip.id);
}

/* ───────────────────────────── Money preview ───────────────────────────── */

/** What the organiser receives from one seat at `price`, at their commission rate today. */
export async function payoutPreview(ctx: AppContext, organiserId: string, price: number) {
  const org = await getOrganiserRow(ctx, organiserId);
  return seatPayout(price, commissionRateFor(todayIso(), org.commissionFreeUntil));
}
