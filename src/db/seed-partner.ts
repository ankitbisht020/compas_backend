/**
 * Demo data for the organiser portal: Rohit Negi signs in for Parvati Trails, which has a
 * draft trip and real bookings on its departures (so the traveller lists match the seat counts).
 * Every name and number here is made up; the 90000 0xxxx numbers are not real subscribers.
 */
import { eq } from 'drizzle-orm';
import type { Tx } from './client.ts';
import { bookingTravellers, bookings, departures, organiserMembers, payments, trips, users, type Gender } from './schema.ts';
import { depositPerSeat } from '../domain/pricing.ts';

/** Sign in to the organiser portal with +91 98110 22334. */
export const DEMO_PARTNER_PHONE = '9811022334';
export const DEMO_ORGANISER_ID = 'parvati-trails';
/** Signs in to the admin panel (/admin in the web portal). Development data only. */
export const DEMO_ADMIN_PHONE = '9800000001';

const FIRST = [
  ['Kabir', 'Male'], ['Ananya', 'Female'], ['Ishaan', 'Male'], ['Meera', 'Female'], ['Vikram', 'Male'],
  ['Sana', 'Female'], ['Rohan', 'Male'], ['Tanvi', 'Female'], ['Arjun', 'Male'], ['Diya', 'Female'],
  ['Nikhil', 'Male'], ['Pooja', 'Female'], ['Aditya', 'Male'], ['Kavya', 'Female'], ['Siddharth', 'Male'],
  ['Neha', 'Female'], ['Varun', 'Male'], ['Ira', 'Female'], ['Karan', 'Male'], ['Riya', 'Female'],
] as const;
const LAST = ['Singh', 'Rao', 'Gupta', 'Iyer', 'Joshi', 'Khan', 'Verma', 'Nair', 'Kapoor', 'Das', 'Bose', 'Malhotra'];
const CONTACTS = ['Asha, mother', 'Sunil, father', 'Kiran, sister', 'Imran, brother', 'Pooja, wife', 'Harpreet, friend', 'Lakshmi, mother'];

const istTime = (isoDate: string) => new Date(`${isoDate}T10:00:00+05:30`);

export async function seedPartnerDemo(tx: Tx) {
  const [owner] = await tx
    .insert(users)
    .values({ phone: DEMO_PARTNER_PHONE, name: 'Rohit Negi', gender: 'Male', city: 'Kasol', role: 'organiser' })
    .returning();
  await tx.insert(organiserMembers).values({ organiserId: DEMO_ORGANISER_ID, userId: owner!.id, role: 'owner' });
  await tx.insert(users).values({ phone: DEMO_ADMIN_PHONE, name: 'Compass Team', role: 'admin' });

  await tx.insert(trips).values({
    id: 'hampta-pass',
    organiserId: DEMO_ORGANISER_ID,
    status: 'draft',
    title: 'Hampta Pass Trek',
    destination: 'Manali, Himachal Pradesh',
    categories: ['trek'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 0,
    days: 5,
    nights: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '7:00 pm',
    maxGroup: 0,
    palette: 'meadow',
    itinerary: [{ title: 'Leave Delhi', body: 'Overnight Volvo to Manali.' }],
    included: ['Volvo both ways', 'Camps', 'Trek leader'],
    excluded: ['Travel insurance'],
  });

  // Fill each Parvati departure's taken seats with bookings, alongside the demo traveller's own.
  const deps = await tx
    .select({ dep: departures, days: trips.days })
    .from(departures)
    .innerJoin(trips, eq(trips.id, departures.tripId))
    .where(eq(trips.organiserId, DEMO_ORGANISER_ID));
  const existing = await tx.select({ departureId: bookings.departureId, seats: bookings.seats }).from(bookings);

  let n = 0;
  let code = 24700;
  for (const { dep } of deps.sort((a, b) => a.dep.startDate.localeCompare(b.dep.startDate))) {
    const already = existing.filter((b) => b.departureId === dep.id).reduce((sum, b) => sum + b.seats, 0);
    let left = dep.seatsTaken - already;
    while (left > 0) {
      const seats = Math.min(left, n % 3 === 1 ? 2 : 1);
      const people = Array.from({ length: seats }, (_, i) => {
        const k = n + i;
        const [first, gender] = FIRST[k % FIRST.length]!;
        const last = LAST[(k * 7) % LAST.length]!;
        return { name: `${first} ${last}`, gender: gender as Gender, age: 22 + ((k * 5) % 14), phone: `900000${String(100 + k * 2).padStart(4, '0')}` };
      });
      const booker = people[0]!;
      const [user] = await tx
        .insert(users)
        .values({
          phone: booker.phone,
          name: booker.name,
          gender: booker.gender,
          emergencyName: CONTACTS[n % CONTACTS.length]!,
          emergencyPhone: `900000${String(101 + n * 2).padStart(4, '0')}`,
        })
        .returning();

      const id = `CMP-${code--}`;
      const booked = istTime(`2026-1${1 + (n % 2)}-0${1 + (n % 8)}`);
      const full = n % 2 === 0;
      const total = dep.price * seats;
      await tx.insert(bookings).values({
        id,
        userId: user!.id,
        tripId: dep.tripId,
        departureId: dep.id,
        seats,
        pricePerSeat: dep.price,
        total,
        payMode: full ? 'full' : 'deposit',
        status: 'confirmed',
        confirmedAt: booked,
        createdAt: booked,
      });
      await tx.insert(bookingTravellers).values(people.map((p, position) => ({ bookingId: id, position, ...p, isYou: position === 0 })));
      await tx.insert(payments).values({
        bookingId: id,
        kind: full ? 'full' : 'deposit',
        amount: full ? total : depositPerSeat(dep.price) * seats,
        status: 'paid',
        provider: 'mock',
        providerOrderId: `order_seed_${id}`,
        providerPaymentId: `pay_seed_${id}`,
        method: n % 3 === 0 ? 'Card' : 'UPI',
        paidAt: booked,
        createdAt: booked,
      });
      n += seats;
      left -= seats;
    }
  }
}
