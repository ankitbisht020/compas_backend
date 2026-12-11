import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { AppContext } from '../context.ts';
import {
  bookings,
  departures,
  otpChallenges,
  reviews,
  savedTravellers,
  savedTrips,
  sessions,
  trips,
  users,
  type Gender,
} from '../db/schema.ts';
import { clock, todayIso } from '../lib/clock.ts';
import { ApiError, conflict, notFound } from '../lib/errors.ts';
import { removeUpload, saveJpeg } from '../lib/uploads.ts';
import { mediaUrl } from './catalog.ts';

type UserRow = typeof users.$inferSelect;

export function toUserDto(ctx: AppContext, user: UserRow) {
  return {
    id: user.id,
    /** Profile picture link; undefined until the traveller adds one. */
    avatarUrl: user.avatarPath ? mediaUrl(ctx, user.avatarPath) : undefined,
    phone: user.phone,
    name: user.name,
    email: user.email,
    gender: user.gender,
    /** "YYYY-MM-DD" */
    dob: user.dob,
    city: user.city,
    emergencyName: user.emergencyName,
    emergencyPhone: user.emergencyPhone,
    whatsappOptIn: user.whatsappOptIn,
    /** False until the "Your details" step is done; apps send the traveller there. */
    profileComplete: Boolean(user.name && user.email && user.gender && user.dob && user.city && user.emergencyName && user.emergencyPhone),
  };
}

export type UserDto = ReturnType<typeof toUserDto>;

export async function getUser(ctx: AppContext, userId: string) {
  const [user] = await ctx.db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw notFound('Your account');
  return user;
}

export type ProfileUpdate = Partial<{
  name: string;
  email: string;
  gender: Gender;
  dob: string;
  city: string;
  emergencyName: string;
  emergencyPhone: string;
  whatsappOptIn: boolean;
}>;

export async function updateProfile(ctx: AppContext, userId: string, update: ProfileUpdate) {
  if (update.emergencyPhone) {
    const [own] = await ctx.db.select({ phone: users.phone }).from(users).where(eq(users.id, userId)).limit(1);
    if (own?.phone === update.emergencyPhone) {
      // Same shape as a validation error, so the app can show it next to the field.
      throw new ApiError(400, 'invalid_input', 'Your emergency contact needs a different number from your own.', {
        emergencyPhone: ['Use someone else’s number, not your own.'],
      });
    }
  }
  const [user] = await ctx.db
    .update(users)
    .set({ ...update, updatedAt: clock.now() })
    .where(eq(users.id, userId))
    .returning();
  if (!user) throw notFound('Your account');
  return toUserDto(ctx, user);
}

/** Saves a new profile picture (a 512 px square) and removes the old one. */
export async function setAvatar(ctx: AppContext, userId: string, image: Buffer) {
  const current = await getUser(ctx, userId);
  // A new random name each time, so apps never show a cached old picture.
  const path = `users/${randomUUID()}.jpg`;
  await saveJpeg(ctx, image, path, { width: 512, height: 512 });
  const [user] = await ctx.db.update(users).set({ avatarPath: path, updatedAt: clock.now() }).where(eq(users.id, userId)).returning();
  if (current.avatarPath) await removeUpload(ctx, current.avatarPath);
  return toUserDto(ctx, user!);
}

export async function removeAvatar(ctx: AppContext, userId: string) {
  const current = await getUser(ctx, userId);
  const [user] = await ctx.db.update(users).set({ avatarPath: null, updatedAt: clock.now() }).where(eq(users.id, userId)).returning();
  if (current.avatarPath) await removeUpload(ctx, current.avatarPath);
  return toUserDto(ctx, user!);
}

export async function savedTripIds(ctx: AppContext, userId: string) {
  const rows = await ctx.db
    .select({ tripId: savedTrips.tripId })
    .from(savedTrips)
    .where(eq(savedTrips.userId, userId))
    .orderBy(desc(savedTrips.createdAt));
  return rows.map((row) => row.tripId);
}

export async function saveTrip(ctx: AppContext, userId: string, tripId: string) {
  const [trip] = await ctx.db.select({ id: trips.id }).from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) throw notFound('That trip');
  await ctx.db.insert(savedTrips).values({ userId, tripId, createdAt: clock.now() }).onConflictDoNothing();
}

export async function unsaveTrip(ctx: AppContext, userId: string, tripId: string) {
  await ctx.db.delete(savedTrips).where(and(eq(savedTrips.userId, userId), eq(savedTrips.tripId, tripId)));
}

/**
 * Deletes the traveller's personal data and signs them out everywhere. Booking and payment
 * records stay (tax law requires them) but no longer point to a person. Refused while a
 * confirmed trip hasn't finished, since the organiser still needs the traveller's details.
 */
export async function deleteAccount(ctx: AppContext, userId: string) {
  const avatar = await ctx.db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
    if (!user) throw notFound('Your account');

    const [active] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .innerJoin(departures, eq(departures.id, bookings.departureId))
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .where(
        and(
          eq(bookings.userId, userId),
          eq(bookings.status, 'confirmed'),
          sql`${departures.startDate} + (${trips.days} - 1) >= ${todayIso()}::date`,
        ),
      )
      .limit(1);
    if (active) {
      throw conflict('has_upcoming_trips', 'Please cancel or finish your upcoming trips before deleting your account.');
    }

    const now = clock.now();
    await tx.delete(savedTrips).where(eq(savedTrips.userId, userId));
    await tx.delete(savedTravellers).where(eq(savedTravellers.userId, userId));
    // Reviews stay for other travellers, without the name or city of who wrote them.
    await tx
      .update(reviews)
      .set({ userId: null, authorName: 'Former traveller', authorCity: null })
      .where(eq(reviews.userId, userId));
    await tx.delete(otpChallenges).where(eq(otpChallenges.phone, user.phone));
    await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    await tx
      .update(users)
      .set({
        // The number becomes free to sign up again as a new account.
        phone: `deleted:${user.id}`,
        name: null,
        email: null,
        gender: null,
        dob: null,
        city: null,
        emergencyName: null,
        emergencyPhone: null,
        whatsappOptIn: false,
        avatarPath: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId));
    return user.avatarPath;
  });
  if (avatar) await removeUpload(ctx, avatar);
}
