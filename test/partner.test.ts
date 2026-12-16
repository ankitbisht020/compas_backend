import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { organisers, trips } from '../src/db/schema.ts';
import { DEMO_PARTNER_PHONE } from '../src/db/seed-partner.ts';
import { DEMO_PHONE } from '../src/db/seed.ts';
import { seatPayout } from '../src/domain/fees.ts';
import { approveTrip } from '../src/services/partner-trips.ts';
import { setNow, setup } from './helpers.ts';

let t: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  t = await setup();
});
afterEach(async () => {
  await t.close();
});

const partner = async () => (await t.signIn(DEMO_PARTNER_PHONE)).auth;
const png = () => sharp({ create: { width: 64, height: 48, channels: 3, background: '#3366ff' } }).png().toBuffer();

async function book(auth: Record<string, string>, departureId: string, payMode: 'deposit' | 'full' = 'full') {
  const hold = await t.api.post('/v1/holds').set(auth).send({ departureId, seats: 1 }).expect(201);
  const created = await t.api
    .post('/v1/bookings')
    .set(auth)
    .send({ holdId: hold.body.hold.id, payMode, travellers: [{ name: 'Test Traveller', age: 30, gender: 'Female', phone: '9812345678', isYou: true }] })
    .expect(201);
  await t.api.post(`/v1/payments/${created.body.payment.id}/confirm`).set(auth).send({}).expect(200);
  return created.body.booking.id as string;
}

describe('fees', () => {
  it('matches the worked example in the designs', () => {
    expect(seatPayout(7999)).toMatchObject({ commission: 960, commissionGst: 173, gateway: 189, taxesWithheld: 46, net: 6631, beforeTrip: 1658, afterTrip: 4973 });
    expect(seatPayout(7999, 0).commission).toBe(0);
  });
});

describe('joining as an organiser', () => {
  it('signs up a business for a signed-in number, once', async () => {
    const { auth } = await t.signIn('9000000300');
    expect((await t.api.get('/v1/partner/me').set(auth).expect(200)).body.organiser).toBeNull();
    const refused = await t.api.get('/v1/partner/overview').set(auth).expect(403);
    expect(refused.body.error.code).toBe('not_a_partner');

    const form = { name: 'Rohit Negi', businessName: 'Parvati Trails', businessType: 'Proprietorship', basedIn: 'Kasol', tripsPerMonth: '1–3' };
    await t.api.post('/v1/partner/signup').set(auth).send(form).expect(400); // terms not accepted
    const res = await t.api.post('/v1/partner/signup').set(auth).send({ ...form, acceptTerms: true }).expect(201);
    // "parvati-trails" is taken by the demo organiser.
    expect(res.body.organiser).toMatchObject({ id: 'parvati-trails-2', name: 'Parvati Trails', initials: 'PT', customCancellation: false, commissionFreeUntil: '2027-03-10' });
    expect(res.body.role).toBe('owner');
    await t.api.post('/v1/partner/signup').set(auth).send({ ...form, acceptTerms: true }).expect(409);
    await t.api.get('/v1/partner/overview').set(auth).expect(200);
  });

  it('needs a signed-in user', async () => {
    await t.api.get('/v1/partner/me').expect(401);
  });
});

describe('overview and bookings', () => {
  it('shows upcoming departures, booked value and the next payouts', async () => {
    const auth = await partner();
    const res = await t.api.get('/v1/partner/overview').set(auth).expect(200);
    const kasol = res.body.departures.find((d: { id: string }) => d.id === 'kk-1218');
    expect(kasol).toMatchObject({ tripTitle: 'Kasol – Kheerganga Trek', start: '2026-12-18', end: '2026-12-21', seatsBooked: 14, capacity: 20, bookedValue: 14 * 7999, status: 'open', nextPayout: '2026-12-13' });
    expect(res.body.payouts[0]).toMatchObject({ date: '2026-12-13', departureId: 'kk-1218', part: 'before', amount: 23209 });
    expect(res.body.example).toMatchObject({ price: 7999, net: 6631 });
    expect(res.body.stats.upcomingDepartures).toBeGreaterThan(0);
    const full = res.body.departures.find((d: { id: string }) => d.id === 'kk-0101');
    expect(full.status).toBe('full');
  });

  it('lists every traveller on a departure with what they still owe', async () => {
    const auth = await partner();
    const res = await t.api.get('/v1/partner/departures/kk-1218').set(auth).expect(200);
    expect(res.body.travellers).toHaveLength(14);
    const aarav = res.body.travellers.find((x: { name: string }) => x.name === 'Aarav Mehta');
    expect(aarav).toMatchObject({ bookingId: 'CMP-24817', emergency: { name: 'Neha Mehta, sister' }, payment: { status: 'balance_due', amount: 5599, dueDate: '2026-12-11' } });
    const riya = res.body.travellers.find((x: { name: string }) => x.name === 'Riya Sharma');
    expect(riya.bookedBy).toEqual({ name: 'Aarav Mehta', phone: DEMO_PHONE });
    expect(res.body.money.balancePending).toBeGreaterThanOrEqual(11198);
    expect(res.body.departure).toMatchObject({ leader: { name: 'Karan Thakur' }, leaderSharedFrom: '2026-12-16', bookingsCloseOn: '2026-12-17' });

    const csv = await t.api.get('/v1/partner/departures/kk-1218/travellers.csv').set(auth).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.startsWith('﻿"Traveller","Age"')).toBe(true);
    expect(csv.text.split('\r\n').filter(Boolean)).toHaveLength(15);

    const past = await t.api.get('/v1/partner/departures?when=upcoming').set(auth).expect(200);
    expect(past.body.departures.map((d: { id: string }) => d.id)).toContain('kk-1218');
  });

  it('sets the trip leader and WhatsApp link that travellers see', async () => {
    const auth = await partner();
    await t.api.patch('/v1/partner/departures/kk-1225/leader').set(auth).send({ groupChatUrl: 'https://example.com/x' }).expect(400);
    await t.api
      .patch('/v1/partner/departures/kk-1225/leader')
      .set(auth)
      .send({ leaderName: 'Karan Thakur', leaderPhone: '98160 43210', groupChatUrl: 'https://chat.whatsapp.com/AbCdEf123' })
      .expect(200);

    const traveller = await t.signIn('9000000310');
    const code = await book(traveller.auth, 'kk-1225');
    const booking = (await t.api.get(`/v1/bookings/${code}`).set(traveller.auth).expect(200)).body.booking;
    expect(booking.departure.groupChatUrl).toBe('https://chat.whatsapp.com/AbCdEf123');
    expect(booking.departure.leader).toBeUndefined(); // shared from 23 Dec
    setNow(new Date('2026-12-23T09:00:00+05:30'));
    const again = await t.signIn('9000000310');
    expect((await t.api.get(`/v1/bookings/${code}`).set(again.auth)).body.booking.departure.leader).toEqual({ name: 'Karan Thakur', phone: '9816043210' });
  });

  it("keeps other organisers' departures private", async () => {
    const { auth } = await t.signIn('9000000301');
    await t.api
      .post('/v1/partner/signup')
      .set(auth)
      .send({ name: 'Other Person', businessName: 'Other Trips', businessType: 'LLP', basedIn: 'Delhi', tripsPerMonth: '1–3', acceptTerms: true })
      .expect(201);
    await t.api.get('/v1/partner/departures/kk-1218').set(auth).expect(404);
    await t.api.get('/v1/partner/trips/kasol-kheerganga').set(auth).expect(404);
    await t.api.patch('/v1/partner/departures/kk-1218/leader').set(auth).send({ leaderName: 'X Y' }).expect(404);
  });
});

describe('organiser application', () => {
  const pdf = () => Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

  it('collects business documents and waits for an admin to approve', async () => {
    const { auth } = await t.signIn('9000000350');
    const joined = await t.api
      .post('/v1/partner/signup')
      .set(auth)
      .send({ name: 'Meera Rawat', businessName: 'Doon Hikers', businessType: 'Proprietorship', basedIn: 'Dehradun', tripsPerMonth: '1–3', acceptTerms: true })
      .expect(201);
    expect(joined.body.organiser).toMatchObject({ verified: false, application: { status: 'draft' } });
    expect(joined.body.user.role).toBe('organiser');

    const empty = (await t.api.get('/v1/partner/application').set(auth).expect(200)).body.application;
    expect(empty.missing).toEqual(['pan', 'business_proof', 'bank_proof']);
    expect(empty.requirements).toHaveLength(4);

    // Only real PDFs and images, labelled with a known kind.
    await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'pan').attach('file', Buffer.from('hello'), 'pan.txt').expect(400);
    await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'aadhaar').attach('file', pdf(), 'a.pdf').expect(400);
    const added = await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'pan').attach('file', pdf(), 'PAN card.pdf').expect(201);
    expect(added.body.application.documents[0]).toMatchObject({ kind: 'pan', fileName: 'PAN card.pdf', mimeType: 'application/pdf' });
    await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'business_proof').attach('file', await png(), 'gst.png').expect(201);

    const early = await t.api.post('/v1/partner/application/submit').set(auth).expect(400);
    expect(early.body.error).toMatchObject({ code: 'documents_missing', details: { missing: ['bank_proof'] } });
    const bank = await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'bank_proof').attach('file', pdf(), 'cheque.pdf').expect(201);
    const docId = bank.body.application.documents[2].id as string;

    // Private: the organiser can open their file, nobody else can, and it isn't under /uploads.
    const file = await t.api.get(`/v1/partner/application/documents/${docId}/file`).set(auth).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['cache-control']).toContain('no-store');
    await t.api.get(`/v1/partner/application/documents/${docId}/file`).set(await partner()).expect(404);

    // Trips can be drafted but not submitted before approval.
    const trip = await t.api.post('/v1/partner/trips').set(auth).send({ title: 'Nag Tibba Weekend' }).expect(201);
    const blocked = await t.api.post(`/v1/partner/trips/${trip.body.trip.id}/submit`).set(auth).expect(403);
    expect(blocked.body.error.code).toBe('application_not_approved');

    const submitted = await t.api.post('/v1/partner/application/submit').set(auth).expect(200);
    expect(submitted.body.application.status).toBe('submitted');
    await t.api.delete(`/v1/partner/application/documents/${docId}`).set(auth).expect(409); // locked while in review

    // The admin reviews it.
    await t.api.get('/v1/admin/summary').set(auth).expect(403);
    const admin = await t.admin();
    expect((await t.api.get('/v1/admin/summary').set(admin).expect(200)).body.applications).toBe(1);
    const queue = (await t.api.get('/v1/admin/organisers?status=submitted').set(admin).expect(200)).body.organisers;
    expect(queue).toEqual([expect.objectContaining({ id: 'doon-hikers', documents: 3, owner: { name: 'Meera Rawat', phone: '9000000350' } })]);
    const detail = (await t.api.get('/v1/admin/organisers/doon-hikers').set(admin).expect(200)).body.organiser;
    expect(detail.documents).toHaveLength(3);
    await t.api.get(`/v1/admin/documents/${docId}/file`).set(admin).expect(200);

    const rejected = await t.api.post('/v1/admin/organisers/doon-hikers/reject').set(admin).send({ note: 'The cheque is unreadable. Upload a clearer photo.' }).expect(200);
    expect(rejected.body.organiser.application).toMatchObject({ status: 'rejected', note: expect.stringContaining('unreadable') });
    expect((await t.api.get('/v1/partner/me').set(auth)).body.organiser.application.status).toBe('rejected');

    // Fixed and sent again, then approved.
    await t.api.delete(`/v1/partner/application/documents/${docId}`).set(auth).expect(200);
    await t.api.post('/v1/partner/application/documents').set(auth).field('kind', 'bank_proof').attach('file', await png(), 'cheque.png').expect(201);
    await t.api.post('/v1/partner/application/submit').set(auth).expect(200);
    await t.api.post('/v1/admin/organisers/doon-hikers/approve').set(admin).expect(200);
    await t.api.post('/v1/admin/organisers/doon-hikers/approve').set(admin).expect(409);
    const me = (await t.api.get('/v1/partner/me').set(auth)).body.organiser;
    expect(me).toMatchObject({ verified: true, application: { status: 'approved' } });

    // Approved: submitting now only checks the trip itself.
    const now = await t.api.post(`/v1/partner/trips/${trip.body.trip.id}/submit`).set(auth).expect(400);
    expect(now.body.error.code).toBe('trip_incomplete');
  });

  it('reviews trips from the admin panel', async () => {
    const admin = await t.admin();
    await approveTrip(t.ctx, 'hampta-pass').catch(() => {}); // a draft can't be approved
    await t.ctx.db.update(trips).set({ status: 'in_review' }).where(eq(trips.id, 'hampta-pass'));
    const queue = (await t.api.get('/v1/admin/trips').set(admin).expect(200)).body.trips;
    expect(queue.map((x: { id: string }) => x.id)).toEqual(['hampta-pass']);
    const trip = (await t.api.get('/v1/admin/trips/hampta-pass').set(admin).expect(200)).body;
    expect(trip).toMatchObject({ trip: { title: 'Hampta Pass Trek' }, organiser: { name: 'Parvati Trails' } });
    const back = await t.api.post('/v1/admin/trips/hampta-pass/reject').set(admin).send({ note: 'Add the night camp details for day 3.' }).expect(200);
    expect(back.body.trip).toMatchObject({ status: 'draft', reviewNote: 'Add the night camp details for day 3.' });
  });
});

describe('creating a trip', () => {
  it('goes from draft to review to live', async () => {
    const auth = await partner();
    const created = await t.api.post('/v1/partner/trips').set(auth).send({ title: 'Kheerganga Winter Camp' }).expect(201);
    const id = created.body.trip.id as string;
    expect(id).toBe('kheerganga-winter-camp');
    expect(created.body.trip.status).toBe('draft');
    expect(created.body.cancellation.customAllowed).toBe(false);

    const early = await t.api.post(`/v1/partner/trips/${id}/submit`).set(auth).expect(400);
    expect(early.body.error.code).toBe('trip_incomplete');
    expect(early.body.error.details.missing).toContain('At least one photo');

    await t.api
      .patch(`/v1/partner/trips/${id}`)
      .set(auth)
      .send({
        destination: 'Kasol, Himachal Pradesh',
        days: 3,
        nights: 2,
        pickupCity: 'Delhi',
        pickupPoint: 'Majnu ka Tilla',
        pickupTime: '9:00 pm',
        ageMin: 18,
        ageMax: 45,
        categories: ['trek', 'snow'],
        difficulty: 'Moderate',
        itinerary: [{ title: 'Leave Delhi', body: 'Overnight Volvo.' }, { title: 'Kheerganga', body: 'Hike up.' }, { title: 'Back', body: '' }],
        included: ['Volvo both ways'],
        excluded: ['Insurance'],
      })
      .expect(200);
    await t.api.patch(`/v1/partner/trips/${id}`).set(auth).send({ ageMin: 50, ageMax: 20 }).expect(400);
    await t.api.patch(`/v1/partner/trips/${id}`).set(auth).send({ status: 'published' }).expect(400);

    const withPhoto = await t.api.post(`/v1/partner/trips/${id}/photos`).set(auth).attach('photos', await png(), 'a.png').attach('photos', await png(), 'b.png').expect(201);
    expect(withPhoto.body.trip.photos).toHaveLength(2);
    const [first, second] = withPhoto.body.trip.photos as { id: string; url: string }[];
    expect(first!.url).toMatch(/^\/uploads\/trips\/kheerganga-winter-camp-[0-9a-f]{8}\.jpg$/);
    const reordered = await t.api.put(`/v1/partner/trips/${id}/photos`).set(auth).send({ ids: [second!.id, first!.id] }).expect(200);
    expect(reordered.body.trip.photos[0].id).toBe(second!.id);
    await t.api.post(`/v1/partner/trips/${id}/photos`).set(auth).attach('photos', Buffer.from('not an image'), { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(400);

    await t.api.post(`/v1/partner/trips/${id}/departures`).set(auth).send({ start: '2026-12-01', capacity: 10, price: 6999 }).expect(400);
    const dep = await t.api.post(`/v1/partner/trips/${id}/departures`).set(auth).send({ start: '2027-01-15', capacity: 12, price: 6999, minGroup: 6 }).expect(201);
    expect(dep.body.departures[0]).toMatchObject({ id: `${id}-2027-01-15`, end: '2027-01-17', bookingsCloseDays: 2, published: true });
    const added = await t.api.post(`/v1/partner/trips/${id}/departures`).set(auth).send({ start: '2027-02-05', capacity: 12, price: 7499 }).expect(201);
    // One departure per date: adding or moving onto a taken date is refused.
    const twice = await t.api.post(`/v1/partner/trips/${id}/departures`).set(auth).send({ start: '2027-02-05', capacity: 8, price: 7499 }).expect(409);
    expect(twice.body.error.code).toBe('date_taken');
    const febId = (added.body.departures as { id: string; start: string }[]).find((d) => d.start === '2027-02-05')!.id;
    await t.api.patch(`/v1/partner/departures/${febId}`).set(auth).send({ start: '2027-01-15' }).expect(409);
    await t.api.patch(`/v1/partner/departures/${febId}`).set(auth).send({ start: '2027-02-05', price: 7499 }).expect(200);

    // Parvati has 2 live trips, so this one is checked first.
    const submitted = await t.api.post(`/v1/partner/trips/${id}/submit`).set(auth).expect(200);
    expect(submitted.body.trip.status).toBe('in_review');
    await t.api.get(`/v1/trips/${id}`).expect(404);

    await approveTrip(t.ctx, id);
    const live = await t.api.get(`/v1/trips/${id}`).expect(200);
    expect(live.body.trip).toMatchObject({ price: 6999, maxGroup: 12, typeLabel: 'Trek', ageMin: 18, nights: 2 });
    expect(live.body.trip.departures.map((d: { price: number }) => d.price)).toEqual([6999, 7499]);

    const list = await t.api.get('/v1/partner/trips').set(auth).expect(200);
    expect(list.body.counts).toMatchObject({ all: 4, published: 3, draft: 1 });
  });

  it('protects departures that travellers have booked', async () => {
    const auth = await partner();
    await t.api.patch('/v1/partner/departures/kk-1218').set(auth).send({ capacity: 10 }).expect(409);
    await t.api.patch('/v1/partner/departures/kk-1218').set(auth).send({ start: '2027-01-20' }).expect(409);
    await t.api.delete('/v1/partner/departures/kk-1218').set(auth).expect(409);
    await t.api.patch('/v1/partner/departures/kk-1218').set(auth).send({ capacity: 24, price: 8499 }).expect(200);
    // Earlier bookings keep their price; the trip shows the new one.
    const demo = await t.signIn(DEMO_PHONE);
    expect((await t.api.get('/v1/bookings/CMP-24817').set(demo.auth)).body.booking.pricePerSeat).toBe(7999);
    const kasol = (await t.api.get('/v1/trips/kasol-kheerganga')).body.trip;
    expect(kasol.departures.find((d: { id: string }) => d.id === 'kk-1218').price).toBe(8499);
  });

  it('hides unpublished departures and stops bookings when they close', async () => {
    const auth = await partner();
    await t.api.patch('/v1/partner/departures/kk-1225').set(auth).send({ published: false }).expect(200);
    const trip = (await t.api.get('/v1/trips/kasol-kheerganga').expect(200)).body.trip;
    expect(trip.departures.map((d: { id: string }) => d.id)).not.toContain('kk-1225');
    const traveller = await t.signIn('9000000320');
    await t.api.post('/v1/holds').set(traveller.auth).send({ departureId: 'kk-1225', seats: 1 }).expect(409);

    // 18 Dec minus 14 days is already past.
    await t.api.patch('/v1/partner/departures/kk-1218').set(auth).send({ bookingsCloseDays: 14 }).expect(200);
    const closed = await t.api.post('/v1/holds').set(traveller.auth).send({ departureId: 'kk-1218', seats: 1 }).expect(409);
    expect(closed.body.error.code).toBe('bookings_closed');
  });
});

describe('refund rules', () => {
  it('stay standard unless Compass allows the organiser to change them', async () => {
    const auth = await partner();
    const refused = await t.api.put('/v1/partner/trips/kasol-kheerganga/cancellation').set(auth).send({ rules: { refundable: false, tiers: [] } }).expect(403);
    expect(refused.body.error.code).toBe('custom_cancellation_disabled');

    await t.ctx.db.update(organisers).set({ customCancellation: true }).where(eq(organisers.id, 'parvati-trails'));
    const bad = { refundable: true, tiers: [{ daysBefore: 7, percent: 50 }, { daysBefore: 14, percent: 80 }] };
    await t.api.put('/v1/partner/trips/kasol-kheerganga/cancellation').set(auth).send({ rules: bad }).expect(400);
    await t.api.put('/v1/partner/trips/kasol-kheerganga/cancellation').set(auth).send({ rules: { refundable: false, tiers: [] } }).expect(200);
    expect((await t.api.get('/v1/trips/kasol-kheerganga')).body.trip.cancellation).toEqual({ refundable: false, tiers: [] });

    // A booking made now is non-refundable, and stays so even if the trip's rules change.
    const traveller = await t.signIn('9000000330');
    const code = await book(traveller.auth, 'kk-1225');
    await t.api.put('/v1/partner/trips/kasol-kheerganga/cancellation').set(auth).send({ rules: null }).expect(200);
    const booking = (await t.api.get(`/v1/bookings/${code}`).set(traveller.auth)).body.booking;
    expect(booking.cancellation).toEqual({ refundable: false, tiers: [] });
    expect(booking.summary).toMatchObject({ refundPercentNow: 0, noRefundFrom: null });
    const cancelled = await t.cancelBooking(code, traveller.auth);
    expect(cancelled.refund).toBe(0);

    // The demo traveller's earlier booking still follows the standard rules.
    const demo = await t.signIn(DEMO_PHONE);
    expect((await t.api.get('/v1/bookings/CMP-24817').set(demo.auth)).body.booking.summary.refundPercentNow).toBe(25);
  });
});

describe('profile picture', () => {
  it('uploads, replaces and removes it', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    const first = await t.api.put('/v1/me/avatar').set(auth).attach('photo', await png(), 'me.png').expect(200);
    expect(first.body.user.avatarUrl).toMatch(/^\/uploads\/users\/[0-9a-f-]{36}\.jpg$/);
    const served = await t.api.get(first.body.user.avatarUrl).expect(200);
    expect(served.headers['content-type']).toBe('image/jpeg');

    const second = await t.api.put('/v1/me/avatar').set(auth).attach('photo', await png(), 'me.png').expect(200);
    expect(second.body.user.avatarUrl).not.toBe(first.body.user.avatarUrl);
    await t.api.get(first.body.user.avatarUrl).expect(404); // the old file is gone
    expect((await t.api.get('/v1/me').set(auth)).body.user.avatarUrl).toBe(second.body.user.avatarUrl);

    // The organiser sees the booker's photo on the traveller list; co-travellers have none.
    const manifest = (await t.api.get('/v1/partner/departures/kk-1218').set(await partner())).body.travellers;
    expect(manifest.find((x: { name: string }) => x.name === 'Aarav Mehta').avatarUrl).toBe(second.body.user.avatarUrl);
    expect(manifest.find((x: { name: string }) => x.name === 'Riya Sharma').avatarUrl).toBeUndefined();

    await t.api.put('/v1/me/avatar').set(auth).attach('photo', Buffer.from('nope'), { filename: 'x.png', contentType: 'image/png' }).expect(400);
    await t.api.put('/v1/me/avatar').set(auth).expect(400);
    const removed = await t.api.delete('/v1/me/avatar').set(auth).expect(200);
    expect(removed.body.user.avatarUrl).toBeUndefined();
  });
});
