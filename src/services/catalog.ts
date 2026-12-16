import { and, arrayContains, asc, countDistinct, desc, eq, gt, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import type { Db, Tx } from '../db/client.ts';
import { departures, organisers, reviews, seatHolds, tripPhotos, trips, type Category } from '../db/schema.ts';
import { STANDARD_REFUND_RULES } from '../domain/pricing.ts';
import { clock, todayIso } from '../lib/clock.ts';
import { notFound } from '../lib/errors.ts';

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'trek', label: 'Treks' },
  { id: 'weekend', label: 'Weekend' },
  { id: 'snow', label: 'Snow' },
  { id: 'women', label: 'Women' },
  { id: 'backpack', label: 'Backpack' },
];

type TripRow = typeof trips.$inferSelect;
type OrganiserRow = typeof organisers.$inferSelect;

/** Public link for a file in the uploads folder (or the CDN in production). */
export function mediaUrl(ctx: AppContext, path: string) {
  return `${ctx.config.MEDIA_BASE_URL}/${path}`;
}

export function toOrganiserDto(o: OrganiserRow) {
  return {
    id: o.id,
    name: o.name,
    initials: o.initials,
    tripsRun: o.tripsRun,
    since: o.since,
    verified: o.verified,
    basedIn: o.basedIn ?? undefined,
    about: o.about ?? undefined,
  };
}

/** `going`: seats on confirmed bookings, shown to everyone; who they are needs sign-in. */
export type DepartureDto = { id: string; start: string; seatsLeft: number; going: number; price: number };
export type PhotoDto = { url: string; caption?: string; credit?: string };
type TripExtras = { photos: PhotoDto[]; rating: number; reviewCount: number };

/** Average of 1–5 stars to one decimal place; 0 when there are no reviews. */
const roundRating = (avg: number | null) => (avg ? Math.round(avg * 10) / 10 : 0);

/** Photos and review totals for several trips at once. */
async function tripExtras(ctx: AppContext, tripIds: string[]) {
  const extras = new Map<string, TripExtras>(tripIds.map((id) => [id, { photos: [], rating: 0, reviewCount: 0 }]));
  if (tripIds.length === 0) return extras;
  const [photoRows, ratingRows] = await Promise.all([
    ctx.db
      .select()
      .from(tripPhotos)
      .where(inArray(tripPhotos.tripId, tripIds))
      .orderBy(asc(tripPhotos.tripId), asc(tripPhotos.position)),
    ctx.db
      .select({
        tripId: reviews.tripId,
        avg: sql<number>`avg(${reviews.rating})::float`,
        count: sql<number>`count(*)::int`,
      })
      .from(reviews)
      .where(inArray(reviews.tripId, tripIds))
      .groupBy(reviews.tripId),
  ]);
  for (const p of photoRows) {
    extras.get(p.tripId)!.photos.push({
      url: mediaUrl(ctx, p.path),
      caption: p.caption ?? undefined,
      credit: p.credit ?? undefined,
    });
  }
  for (const r of ratingRows) {
    const e = extras.get(r.tripId)!;
    e.rating = roundRating(r.avg);
    e.reviewCount = r.count;
  }
  return extras;
}

/** Cover photo link per trip (first photo), for booking cards. */
export async function coverPhotos(ctx: AppContext, tripIds: string[]) {
  const covers = new Map<string, string>();
  if (tripIds.length === 0) return covers;
  const rows = await ctx.db
    .select({ tripId: tripPhotos.tripId, path: tripPhotos.path })
    .from(tripPhotos)
    .where(and(inArray(tripPhotos.tripId, tripIds), eq(tripPhotos.position, 0)));
  for (const r of rows) covers.set(r.tripId, mediaUrl(ctx, r.path));
  return covers;
}

export function toTripDto(trip: TripRow, organiser: OrganiserRow, deps: DepartureDto[], extras: TripExtras) {
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    organiserId: trip.organiserId,
    organiser: toOrganiserDto(organiser),
    categories: trip.categories,
    typeLabel: trip.typeLabel,
    difficulty: trip.difficulty,
    rating: extras.rating,
    reviewCount: extras.reviewCount,
    price: trip.price,
    days: trip.days,
    nights: trip.nights ?? undefined,
    ageMin: trip.ageMin ?? undefined,
    ageMax: trip.ageMax ?? undefined,
    pickupCity: trip.pickupCity,
    pickupPoint: trip.pickupPoint,
    pickupTime: trip.pickupTime,
    maxGroup: trip.maxGroup,
    trekKm: trip.trekKm ?? undefined,
    palette: trip.palette,
    photos: extras.photos,
    highlight: trip.highlight ?? undefined,
    itinerary: trip.itinerary,
    included: trip.included,
    excluded: trip.excluded,
    departures: deps,
    /** Refund rules for bookings made now. */
    cancellation: trip.refundRules ?? STANDARD_REFUND_RULES,
  };
}

export type TripDto = ReturnType<typeof toTripDto>;

/** Seats held by people currently on the Review and pay screen, per departure. */
function activeHolds(db: Db | Tx) {
  return db
    .select({
      departureId: seatHolds.departureId,
      seats: sql<number>`sum(${seatHolds.seats})::int`.as('held_seats'),
    })
    .from(seatHolds)
    .where(and(isNull(seatHolds.releasedAt), gt(seatHolds.expiresAt, clock.now())))
    .groupBy(seatHolds.departureId)
    .as('held');
}

/** Seats still bookable: capacity minus confirmed seats minus live holds. */
export async function seatsLeft(db: Db | Tx, departureIds: string[]) {
  if (departureIds.length === 0) return new Map<string, number>();
  const held = activeHolds(db);
  const rows = await db
    .select({
      id: departures.id,
      left: sql<number>`greatest(${departures.capacity} - ${departures.seatsTaken} - coalesce(${held.seats}, 0), 0)::int`,
    })
    .from(departures)
    .leftJoin(held, eq(held.departureId, departures.id))
    .where(inArray(departures.id, departureIds));
  return new Map(rows.map((row) => [row.id, row.left]));
}

/** Departures travellers can book: open, published and before their bookings close. */
export function bookableDeparture() {
  return and(
    eq(departures.status, 'open'),
    eq(departures.published, true),
    sql`${departures.startDate} - ${departures.bookingsCloseDays} > ${todayIso()}::date`,
  )!;
}

/** Bookable departures, soonest first, grouped by trip. */
async function upcomingDepartures(db: Db, tripIds: string[]) {
  const byTrip = new Map<string, DepartureDto[]>();
  if (tripIds.length === 0) return byTrip;
  const held = activeHolds(db);
  const rows = await db
    .select({
      id: departures.id,
      tripId: departures.tripId,
      start: departures.startDate,
      price: departures.price,
      seatsLeft: sql<number>`greatest(${departures.capacity} - ${departures.seatsTaken} - coalesce(${held.seats}, 0), 0)::int`,
      going: departures.seatsTaken,
    })
    .from(departures)
    .leftJoin(held, eq(held.departureId, departures.id))
    .where(
      and(inArray(departures.tripId, tripIds), bookableDeparture()),
    )
    .orderBy(asc(departures.startDate));
  for (const { tripId, ...dep } of rows) {
    const list = byTrip.get(tripId) ?? [];
    list.push(dep);
    byTrip.set(tripId, list);
  }
  return byTrip;
}

export const TRIP_SORTS = ['recommended', 'soonest', 'price_low', 'price_high', 'rating'] as const;
export type TripSort = (typeof TRIP_SORTS)[number];

export type TripFilters = {
  q?: string;
  categories?: Category[];
  maxPrice?: number;
  organiserId?: string;
  /** Pickup city, e.g. "Delhi" (any case). */
  from?: string;
  sort?: TripSort;
  limit?: number;
};

/** Escape % and _ so a search for "50%" isn't a wildcard. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function listTrips(ctx: AppContext, filters: TripFilters = {}) {
  const where: SQL[] = [eq(trips.status, 'published')];
  if (filters.q?.trim()) {
    const pattern = likePattern(filters.q.trim());
    where.push(
      or(
        ilike(trips.title, pattern),
        ilike(trips.destination, pattern),
        ilike(trips.pickupCity, pattern),
        ilike(organisers.name, pattern),
      )!,
    );
  }
  if (filters.categories?.length) where.push(arrayContains(trips.categories, filters.categories));
  if (filters.maxPrice !== undefined) where.push(lte(trips.price, filters.maxPrice));
  if (filters.organiserId) where.push(eq(trips.organiserId, filters.organiserId));
  if (filters.from?.trim()) where.push(ilike(trips.pickupCity, likePattern(filters.from.trim()).slice(1, -1)));

  const rows = await ctx.db
    .select({ trip: trips, organiser: organisers })
    .from(trips)
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .where(and(...where));

  const ids = rows.map((r) => r.trip.id);
  const [deps, extras] = await Promise.all([upcomingDepartures(ctx.db, ids), tripExtras(ctx, ids)]);
  const list = rows.map(({ trip, organiser }) => toTripDto(trip, organiser, deps.get(trip.id) ?? [], extras.get(trip.id)!));

  const nextStart = (t: TripDto) => t.departures.find((d) => d.seatsLeft > 0)?.start ?? t.departures[0]?.start ?? '9999';
  // Rating weighted by how many reviews back it, so 4.9 from 3 reviews doesn't top 4.8 from 200.
  const score = (t: TripDto) => (t.reviewCount === 0 ? 0 : t.rating * Math.log10(t.reviewCount + 1));
  const sorters: Record<TripSort, (a: TripDto, b: TripDto) => number> = {
    recommended: (a, b) => score(b) - score(a),
    soonest: (a, b) => nextStart(a).localeCompare(nextStart(b)),
    price_low: (a, b) => a.price - b.price,
    price_high: (a, b) => b.price - a.price,
    rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
  };
  list.sort(sorters[filters.sort ?? 'recommended']);
  return list.slice(0, filters.limit ?? 50);
}

export async function getTrip(ctx: AppContext, tripId: string) {
  const [row] = await ctx.db
    .select({ trip: trips, organiser: organisers })
    .from(trips)
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .where(and(eq(trips.id, tripId), eq(trips.status, 'published')))
    .limit(1);
  if (!row) throw notFound('That trip');
  const [deps, extras] = await Promise.all([upcomingDepartures(ctx.db, [tripId]), tripExtras(ctx, [tripId])]);
  return toTripDto(row.trip, row.organiser, deps.get(tripId) ?? [], extras.get(tripId)!);
}

export async function getOrganiser(ctx: AppContext, organiserId: string) {
  const [organiser] = await ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1);
  if (!organiser) throw notFound('That organiser');
  const [list, [totals]] = await Promise.all([
    listTrips(ctx, { organiserId, sort: 'soonest' }),
    ctx.db
      .select({ avg: sql<number>`avg(${reviews.rating})::float`, count: sql<number>`count(*)::int` })
      .from(reviews)
      .innerJoin(trips, eq(trips.id, reviews.tripId))
      .where(eq(trips.organiserId, organiserId)),
  ]);
  return {
    ...toOrganiserDto(organiser),
    rating: roundRating(totals?.avg ?? null),
    reviewCount: totals?.count ?? 0,
    trips: list,
  };
}

/** Pickup cities with at least one bookable trip, busiest first. */
export async function listCities(ctx: AppContext) {
  const rows = await ctx.db
    .select({ name: trips.pickupCity, trips: countDistinct(trips.id) })
    .from(trips)
    .innerJoin(departures, eq(departures.tripId, trips.id))
    .where(and(eq(trips.status, 'published'), bookableDeparture()))
    .groupBy(trips.pickupCity)
    .orderBy(desc(countDistinct(trips.id)), asc(trips.pickupCity));
  return rows;
}

/* ───────────────────────────── Reviews ───────────────────────────── */

export async function listTripReviews(ctx: AppContext, tripId: string, limit = 20) {
  const [trip] = await ctx.db
    .select({ id: trips.id })
    .from(trips)
    .where(and(eq(trips.id, tripId), eq(trips.status, 'published')))
    .limit(1);
  if (!trip) throw notFound('That trip');
  const [rows, stars] = await Promise.all([
    ctx.db.select().from(reviews).where(eq(reviews.tripId, tripId)).orderBy(desc(reviews.createdAt)).limit(limit),
    ctx.db
      .select({ rating: reviews.rating, count: sql<number>`count(*)::int` })
      .from(reviews)
      .where(eq(reviews.tripId, tripId))
      .groupBy(reviews.rating),
  ]);
  const reviewCount = stars.reduce((sum, s) => sum + s.count, 0);
  const total = stars.reduce((sum, s) => sum + s.rating * s.count, 0);
  return {
    rating: roundRating(reviewCount ? total / reviewCount : null),
    reviewCount,
    /** How many reviews gave each number of stars, 5 first. */
    stars: [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: stars.find((s) => s.rating === n)?.count ?? 0 })),
    reviews: rows.map(toReviewDto),
  };
}

export function toReviewDto(r: typeof reviews.$inferSelect) {
  return {
    id: r.id,
    authorName: r.authorName,
    authorCity: r.authorCity ?? undefined,
    rating: r.rating,
    body: r.body ?? undefined,
    tripDate: r.tripDate ?? undefined,
    /** "YYYY-MM-DD" */
    date: r.createdAt.toISOString().slice(0, 10),
  };
}
