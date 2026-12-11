import { and, arrayContains, asc, eq, gt, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import type { Db, Tx } from '../db/client.ts';
import { departures, organisers, seatHolds, trips, type Category } from '../db/schema.ts';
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

export function toOrganiserDto(o: OrganiserRow) {
  return { id: o.id, name: o.name, initials: o.initials, tripsRun: o.tripsRun, since: o.since, verified: o.verified };
}

export type DepartureDto = { id: string; start: string; seatsLeft: number };

export function toTripDto(trip: TripRow, organiser: OrganiserRow, deps: DepartureDto[]) {
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    organiserId: trip.organiserId,
    organiser: toOrganiserDto(organiser),
    categories: trip.categories,
    typeLabel: trip.typeLabel,
    difficulty: trip.difficulty,
    rating: trip.rating,
    reviewCount: trip.reviewCount,
    price: trip.price,
    days: trip.days,
    pickupCity: trip.pickupCity,
    pickupPoint: trip.pickupPoint,
    pickupTime: trip.pickupTime,
    maxGroup: trip.maxGroup,
    trekKm: trip.trekKm ?? undefined,
    palette: trip.palette,
    photoCount: trip.photoCount,
    highlight: trip.highlight ?? undefined,
    itinerary: trip.itinerary,
    included: trip.included,
    excluded: trip.excluded,
    departures: deps,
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

/** Open departures from today on, soonest first, grouped by trip. */
async function upcomingDepartures(db: Db, tripIds: string[]) {
  const byTrip = new Map<string, DepartureDto[]>();
  if (tripIds.length === 0) return byTrip;
  const held = activeHolds(db);
  const rows = await db
    .select({
      id: departures.id,
      tripId: departures.tripId,
      start: departures.startDate,
      seatsLeft: sql<number>`greatest(${departures.capacity} - ${departures.seatsTaken} - coalesce(${held.seats}, 0), 0)::int`,
    })
    .from(departures)
    .leftJoin(held, eq(held.departureId, departures.id))
    .where(
      and(
        inArray(departures.tripId, tripIds),
        eq(departures.status, 'open'),
        gte(departures.startDate, todayIso()),
      ),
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

  const rows = await ctx.db
    .select({ trip: trips, organiser: organisers })
    .from(trips)
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .where(and(...where));

  const deps = await upcomingDepartures(ctx.db, rows.map((r) => r.trip.id));
  const list = rows.map(({ trip, organiser }) => toTripDto(trip, organiser, deps.get(trip.id) ?? []));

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
  const deps = await upcomingDepartures(ctx.db, [tripId]);
  return toTripDto(row.trip, row.organiser, deps.get(tripId) ?? []);
}

export async function getOrganiser(ctx: AppContext, organiserId: string) {
  const [organiser] = await ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1);
  if (!organiser) throw notFound('That organiser');
  const list = await listTrips(ctx, { organiserId, sort: 'soonest' });
  return { ...toOrganiserDto(organiser), trips: list };
}
