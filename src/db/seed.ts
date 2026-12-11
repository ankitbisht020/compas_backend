import { count, sql } from 'drizzle-orm';
import type { Db } from './client.ts';
import {
  bookingTravellers,
  bookings,
  departures,
  organisers,
  payments,
  privateRequests,
  trips,
  users,
} from './schema.ts';
import { SEED_ORGANISERS, SEED_TRIPS } from './seed-data.ts';

/** Sign in with +91 98765 43210 to see a traveller with bookings (same as the app's demo). */
export const DEMO_PHONE = '9876543210';

const istTime = (isoDate: string, time = '10:00') => new Date(`${isoDate}T${time}:00+05:30`);

/** Removes every row; sequences keep counting so booking codes are never reused. */
export async function clearDatabase(db: Db) {
  await db.execute(sql`
    truncate table payments, booking_travellers, bookings, seat_holds, saved_trips, sessions,
      otp_challenges, private_requests, users, departures, trips, organisers cascade
  `);
}

export async function seed(db: Db) {
  await db.transaction(async (tx) => {
    await tx.insert(organisers).values(Object.values(SEED_ORGANISERS));
    await tx.insert(trips).values(
      SEED_TRIPS.map(({ departures: _deps, ...trip }) => ({ ...trip, status: 'published' as const })),
    );
    await tx.insert(departures).values(
      SEED_TRIPS.flatMap((trip) =>
        trip.departures.map((d) => ({
          id: d.id,
          tripId: trip.id,
          startDate: d.start,
          capacity: trip.maxGroup,
          seatsTaken: trip.maxGroup - d.seatsLeft,
        })),
      ),
    );

    const [demo] = await tx
      .insert(users)
      .values({
        phone: DEMO_PHONE,
        name: 'Aarav Mehta',
        email: 'aarav@example.com',
        gender: 'Male',
        dob: '1999-03-14',
        city: 'Gurugram',
        emergencyName: 'Neha Mehta, sister',
        emergencyPhone: '9811122233',
        whatsappOptIn: true,
      })
      .returning();
    const userId = demo!.id;

    // Seats for these bookings are already inside each departure's seatsTaken.
    await tx.insert(bookings).values([
      {
        id: 'CMP-24817',
        userId,
        tripId: 'kasol-kheerganga',
        departureId: 'kk-1218',
        seats: 2,
        pricePerSeat: 7999,
        total: 15998,
        payMode: 'deposit',
        status: 'confirmed',
        confirmedAt: istTime('2026-12-09'),
        createdAt: istTime('2026-12-09'),
      },
      {
        id: 'CMP-24602',
        userId,
        tripId: 'kedarkantha',
        departureId: 'kd-0108',
        seats: 1,
        pricePerSeat: 9999,
        total: 9999,
        payMode: 'full',
        status: 'confirmed',
        confirmedAt: istTime('2026-11-28'),
        createdAt: istTime('2026-11-28'),
      },
    ]);
    await tx.insert(bookingTravellers).values([
      { bookingId: 'CMP-24817', position: 0, name: 'Aarav Mehta', age: 27, gender: 'Male', phone: DEMO_PHONE, isYou: true },
      { bookingId: 'CMP-24817', position: 1, name: 'Riya Sharma', age: 26, gender: 'Female', phone: '9899988877' },
      { bookingId: 'CMP-24602', position: 0, name: 'Aarav Mehta', age: 27, gender: 'Male', phone: DEMO_PHONE, isYou: true },
    ]);
    await tx.insert(payments).values([
      {
        bookingId: 'CMP-24817',
        kind: 'deposit',
        amount: 4800,
        status: 'paid',
        provider: 'mock',
        providerOrderId: 'order_seed_24817',
        providerPaymentId: 'pay_seed_24817',
        method: 'UPI',
        paidAt: istTime('2026-12-09'),
        createdAt: istTime('2026-12-09'),
      },
      {
        bookingId: 'CMP-24602',
        kind: 'full',
        amount: 9999,
        status: 'paid',
        provider: 'mock',
        providerOrderId: 'order_seed_24602',
        providerPaymentId: 'pay_seed_24602',
        method: 'Card',
        paidAt: istTime('2026-11-28'),
        createdAt: istTime('2026-11-28'),
      },
    ]);
    await tx.insert(privateRequests).values({
      id: 'REQ-311',
      userId,
      organiserId: 'himalayan-hikers',
      title: 'Spiti Valley for 6 friends',
      dates: '14–20 Feb',
      groupSize: 6,
      status: 'quote',
      quotePerPerson: 14500,
    });
  });
}

/** Seeds only a brand-new database. Returns true if it did. */
export async function seedIfEmpty(db: Db) {
  const [row] = await db.select({ n: count() }).from(organisers);
  if ((row?.n ?? 0) > 0) return false;
  await seed(db);
  return true;
}
