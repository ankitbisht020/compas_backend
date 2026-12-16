/**
 * "Who's going": the people on confirmed bookings for one departure, for signed-in travellers deciding
 * whether to join. Shows only a short name, age, gender and, for account holders, their profile photo.
 * Phone numbers, emergency contacts and full names stay private.
 */
import { and, asc, eq } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { bookings, bookingTravellers, departures, trips, users } from '../db/schema.ts';
import { notFound } from '../lib/errors.ts';
import { shortName } from '../lib/names.ts';
import { mediaUrl } from './catalog.ts';

export async function listDepartureTravellers(ctx: AppContext, viewerId: string, departureId: string) {
  const [departure] = await ctx.db
    .select({ id: departures.id })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(and(eq(departures.id, departureId), eq(departures.published, true), eq(trips.status, 'published')))
    .limit(1);
  if (!departure) throw notFound('That departure');

  const rows = await ctx.db
    .select({
      id: bookingTravellers.id,
      name: bookingTravellers.name,
      age: bookingTravellers.age,
      gender: bookingTravellers.gender,
      isAccountHolder: bookingTravellers.isYou,
      bookedBy: bookings.userId,
      avatarPath: users.avatarPath,
    })
    .from(bookingTravellers)
    .innerJoin(bookings, eq(bookings.id, bookingTravellers.bookingId))
    .innerJoin(users, eq(users.id, bookings.userId))
    .where(and(eq(bookings.departureId, departureId), eq(bookings.status, 'confirmed')))
    .orderBy(asc(bookings.confirmedAt), asc(bookings.id), asc(bookingTravellers.position));

  const travellers = rows.map((r) => ({
    id: r.id,
    name: shortName(r.name),
    age: r.age,
    gender: r.gender,
    // Only the account holder chose a profile photo; friends they booked for have none.
    avatarUrl: r.isAccountHolder && r.avatarPath ? mediaUrl(ctx, r.avatarPath) : undefined,
    /** The viewer themself. */
    you: r.isAccountHolder && r.bookedBy === viewerId,
    /** Someone on the viewer's own booking. */
    withYou: r.bookedBy === viewerId,
  }));
  // The viewer's own group first, then everyone else in the order they booked.
  travellers.sort((a, b) => Number(b.withYou) - Number(a.withYou));
  return travellers;
}
