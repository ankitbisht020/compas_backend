import { count, sql } from 'drizzle-orm';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from './client.ts';
import {
  bookingTravellers,
  bookings,
  departures,
  faqs,
  legalDocuments,
  organisers,
  payments,
  privateRequests,
  reviews,
  savedTravellers,
  settings,
  tripPhotos,
  trips,
  users,
} from './schema.ts';
import { COMPANY_SEED, FAQ_SEED, LEGAL_SEED, POLICIES_EFFECTIVE_FROM } from './content-data.ts';
import { SEED_ORGANISERS, SEED_REVIEWS, SEED_TRIPS } from './seed-data.ts';
import { seedPartnerDemo } from './seed-partner.ts';

/** Demo trip photos and their credits, kept in the repository (backend/seed-images). */
const SEED_IMAGES = fileURLToPath(new URL('../../seed-images/', import.meta.url));

type Credit = { author: string; license: string; source: string };
function photoCredits(): Record<string, Credit> {
  return JSON.parse(readFileSync(join(SEED_IMAGES, 'credits.json'), 'utf8'));
}

/** Copies the demo photos into the uploads folder, leaving files already there alone. */
export function copySeedImages(uploadsDir: string) {
  const from = join(SEED_IMAGES, 'trips');
  if (existsSync(from)) cpSync(from, join(uploadsDir, 'trips'), { recursive: true, force: false });
}

/** Sign in with +91 98765 43210 to see a traveller with bookings (same as the app's demo). */
export const DEMO_PHONE = '9876543210';

const istTime = (isoDate: string, time = '10:00') => new Date(`${isoDate}T${time}:00+05:30`);

/** Removes every row; sequences keep counting so booking codes are never reused. */
export async function clearDatabase(db: Db) {
  await db.execute(sql`
    truncate table reviews, payments, booking_travellers, bookings, seat_holds, saved_trips,
      saved_travellers, sessions, otp_challenges, private_requests, users, trip_photos, departures,
      trips, organiser_members, organisers, faqs, legal_documents, settings cascade
  `);
}

/**
 * Company details, policies and help questions: real content, not demo data, so this runs on
 * every start (production too) and only fills in what's missing. Edit the rows afterwards;
 * changes to content-data.ts don't reach a database that already has content.
 */
export async function seedContent(db: Db) {
  await db.insert(settings).values({ key: 'company', value: COMPANY_SEED }).onConflictDoNothing();

  // Add any document that doesn't exist yet (so a new policy reaches an existing database);
  // documents already there are never overwritten, since they may have been edited.
  const existing = new Set((await db.selectDistinct({ slug: legalDocuments.slug }).from(legalDocuments)).map((r) => r.slug));
  const missing = LEGAL_SEED.map((doc, position) => ({ doc, position })).filter(({ doc }) => !existing.has(doc.slug));
  if (missing.length > 0) {
    await db.insert(legalDocuments).values(
      missing.map(({ doc, position }) => ({
        ...doc,
        version: 1,
        position,
        audience: doc.audience ?? 'traveller',
        effectiveFrom: doc.effectiveFrom ?? POLICIES_EFFECTIVE_FROM,
      })),
    );
  }

  const [questions] = await db.select({ n: count() }).from(faqs);
  if ((questions?.n ?? 0) === 0) {
    let position = 0;
    await db.insert(faqs).values(
      FAQ_SEED.flatMap((group) =>
        group.items.map((item) => ({
          topic: group.title,
          position: position++,
          question: item.q,
          answer: item.a,
          policy: item.policy ?? null,
        })),
      ),
    );
  }
}

export async function seed(db: Db) {
  await seedContent(db);
  await db.transaction(async (tx) => {
    // The demo organisers sell already, so their applications are approved.
    await tx.insert(organisers).values(Object.values(SEED_ORGANISERS).map((o) => ({ ...o, applicationStatus: 'approved' as const })));
    await tx.insert(trips).values(
      SEED_TRIPS.map(({ departures: _deps, ...trip }) => ({ ...trip, status: 'published' as const })),
    );
    await tx.insert(departures).values([
      ...SEED_TRIPS.flatMap((trip) =>
        trip.departures.map((d) => ({
          id: d.id,
          tripId: trip.id,
          startDate: d.start,
          capacity: trip.maxGroup,
          price: trip.price,
          // Most organisers need about 40% of the seats filled to run a departure.
          minGroup: Math.ceil(trip.maxGroup * 0.4),
          bookingsCloseDays: 1,
          seatsTaken: trip.maxGroup - d.seatsLeft,
          leaderName: d.leader?.name,
          leaderPhone: d.leader?.phone,
        })),
      ),
      // A Triund weekend that has already happened, for the demo traveller's past trip.
      { id: 'tr-1121', tripId: 'triund', startDate: '2026-11-21', capacity: 24, price: 4999, seatsTaken: 21, leaderName: 'Tenzin Norbu', leaderPhone: '9418076543' },
    ]);

    // Files are named "<trip id>-<n>.jpg"; the first one is the cover.
    const credits = photoCredits();
    await tx.insert(tripPhotos).values(
      Object.entries(credits)
        .map(([path, c]) => {
          const [, tripId, n] = /^trips\/(.+)-(\d+)\.jpg$/.exec(path)!;
          return { tripId: tripId!, path, position: Number(n) - 1, credit: `${c.author} · ${c.license}` };
        })
        .filter((p) => SEED_TRIPS.some((t) => t.id === p.tripId)),
    );

    const daysOf = new Map(SEED_TRIPS.map((t) => [t.id, t.days]));
    await tx.insert(reviews).values(
      SEED_REVIEWS.map((r) => {
        // Written a couple of days after getting home.
        const written = new Date(`${r.tripDate}T19:00:00+05:30`);
        written.setDate(written.getDate() + (daysOf.get(r.tripId) ?? 3) + 1);
        return {
          tripId: r.tripId,
          authorName: r.author,
          authorCity: r.city,
          rating: r.rating,
          body: r.body,
          tripDate: r.tripDate,
          createdAt: written,
        };
      }),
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
      {
        // Finished last month and not reviewed yet, so the app asks for a rating.
        id: 'CMP-24410',
        userId,
        tripId: 'triund',
        departureId: 'tr-1121',
        seats: 1,
        pricePerSeat: 4999,
        total: 4999,
        payMode: 'full',
        status: 'confirmed',
        confirmedAt: istTime('2026-11-02'),
        createdAt: istTime('2026-11-02'),
      },
    ]);
    await tx.insert(bookingTravellers).values([
      { bookingId: 'CMP-24817', position: 0, name: 'Aarav Mehta', age: 27, gender: 'Male', phone: DEMO_PHONE, isYou: true },
      { bookingId: 'CMP-24817', position: 1, name: 'Riya Sharma', age: 26, gender: 'Female', phone: '9899988877' },
      { bookingId: 'CMP-24602', position: 0, name: 'Aarav Mehta', age: 27, gender: 'Male', phone: DEMO_PHONE, isYou: true },
      { bookingId: 'CMP-24410', position: 0, name: 'Aarav Mehta', age: 27, gender: 'Male', phone: DEMO_PHONE, isYou: true },
    ]);
    await tx.insert(savedTravellers).values([
      { userId, name: 'Riya Sharma', gender: 'Female', dob: '2000-07-22', phone: '9899988877' },
      { userId, name: 'Kabir Mehta', gender: 'Male', dob: '1995-01-30', phone: '9811144455' },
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
      {
        bookingId: 'CMP-24410',
        kind: 'full',
        amount: 4999,
        status: 'paid',
        provider: 'mock',
        providerOrderId: 'order_seed_24410',
        providerPaymentId: 'pay_seed_24410',
        method: 'UPI',
        paidAt: istTime('2026-11-02'),
        createdAt: istTime('2026-11-02'),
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

    await seedPartnerDemo(tx);
  });
}

/** Seeds only a brand-new database. Returns true if it did. */
export async function seedIfEmpty(db: Db) {
  const [row] = await db.select({ n: count() }).from(organisers);
  if ((row?.n ?? 0) > 0) return false;
  await seed(db);
  return true;
}
