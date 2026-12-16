import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { legalDocuments } from '../src/db/schema.ts';
import { seedContent } from '../src/db/seed.ts';
import { DEMO_PHONE } from '../src/db/seed.ts';
import { advanceMinutes, setNow, setup } from './helpers.ts';

let t: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  t = await setup();
});
afterEach(async () => {
  await t.close();
});

const traveller = (name: string, isYou = false) => ({ name, age: 28, gender: 'Female', phone: '9812345678', isYou });

async function seatsLeft(tripId: string, departureId: string) {
  const res = await t.api.get(`/v1/trips/${tripId}`).expect(200);
  return (res.body.trip.departures as { id: string; seatsLeft: number }[]).find((d) => d.id === departureId)?.seatsLeft;
}

describe('catalogue', () => {
  it('lists published trips with upcoming departures and organisers', async () => {
    const res = await t.api.get('/v1/trips').expect(200);
    expect(res.body.trips).toHaveLength(12);
    const kasol = res.body.trips.find((trip: { id: string }) => trip.id === 'kasol-kheerganga');
    expect(kasol.organiser.name).toBe('Parvati Trails');
    expect(kasol.departures).toEqual([
      { id: 'kk-1218', start: '2026-12-18', seatsLeft: 6, going: 14, price: 7999 },
      { id: 'kk-1225', start: '2026-12-25', seatsLeft: 11, going: 9, price: 7999 },
      { id: 'kk-0101', start: '2027-01-01', seatsLeft: 0, going: 20, price: 7999 },
    ]);
  });

  it('filters by search text, category and price, and sorts', async () => {
    const search = await t.api.get('/v1/trips?q=kheer').expect(200);
    expect(search.body.trips.map((x: { id: string }) => x.id)).toEqual(['kasol-kheerganga']);

    const women = await t.api.get('/v1/trips?category=women').expect(200);
    expect(women.body.trips.map((x: { id: string }) => x.id).sort()).toEqual(['gokarna-women', 'rishikesh-women']);

    const cheap = await t.api.get('/v1/trips?maxPrice=6000&sort=price_low').expect(200);
    expect(cheap.body.trips.map((x: { price: number }) => x.price)).toEqual([1899, 4999, 5299, 5499, 5999]);

    const snowTreks = await t.api.get('/v1/trips?category=trek,snow&sort=price_low').expect(200);
    expect(snowTreks.body.trips.map((x: { id: string }) => x.id)).toEqual([
      'chopta-tungnath',
      'dayara-bugyal',
      'brahmatal',
      'kedarkantha',
    ]);

    const bengaluru = await t.api.get('/v1/trips?from=bengaluru&sort=price_low').expect(200);
    expect(bengaluru.body.trips.map((x: { id: string }) => x.id)).toEqual(['kudremukh', 'gokarna-women']);

    await t.api.get('/v1/trips?category=yachts').expect(400);
  });

  it('rates trips from their reviews and lists photos with credits', async () => {
    const kasol = (await t.api.get('/v1/trips/kasol-kheerganga').expect(200)).body.trip;
    expect(kasol).toMatchObject({ rating: 4.6, reviewCount: 5 });
    expect(kasol.photos).toHaveLength(3);
    expect(kasol.photos[0]).toEqual({
      url: '/uploads/trips/kasol-kheerganga-1.jpg',
      credit: expect.stringContaining('CC BY-SA 4.0'),
    });
    const brahmatal = (await t.api.get('/v1/trips/brahmatal').expect(200)).body.trip;
    expect(brahmatal).toMatchObject({ rating: 0, reviewCount: 0 });

    const page = (await t.api.get('/v1/trips/kedarkantha/reviews').expect(200)).body;
    expect(page).toMatchObject({ rating: 4.8, reviewCount: 6 });
    expect(page.stars).toEqual([
      { stars: 5, count: 5 },
      { stars: 4, count: 1 },
      { stars: 3, count: 0 },
      { stars: 2, count: 0 },
      { stars: 1, count: 0 },
    ]);
    expect(page.reviews[0]).toMatchObject({ authorName: 'Ira S.', authorCity: 'Pune', rating: 5 });
    await t.api.get('/v1/trips/atlantis/reviews').expect(404);
  });

  it('lists pickup cities and organiser profiles', async () => {
    const { cities } = (await t.api.get('/v1/cities').expect(200)).body;
    expect(cities[0]).toEqual({ name: 'Delhi', trips: 6 });
    expect(cities.map((c: { name: string }) => c.name).sort()).toEqual(['Bengaluru', 'Dehradun', 'Delhi', 'Mumbai', 'Rishikesh']);

    const { organiser } = (await t.api.get('/v1/organisers/garhwal-rovers').expect(200)).body;
    expect(organiser).toMatchObject({ name: 'Garhwal Rovers', basedIn: 'Dehradun, Uttarakhand', reviewCount: 7, rating: 4.7 });
    expect(organiser.about).toContain('Garhwali');
    expect(organiser.trips.map((x: { id: string }) => x.id).sort()).toEqual(['brahmatal', 'chopta-tungnath', 'dayara-bugyal']);
    await t.api.get('/v1/organisers/nobody').expect(404);
  });

  it('returns 404 for unknown trips and routes', async () => {
    const res = await t.api.get('/v1/trips/atlantis').expect(404);
    expect(res.body.error.code).toBe('not_found');
    await t.api.get('/v1/does-not-exist').expect(404);
  });
});

describe('sign-in', () => {
  it('signs up a new number and completes the profile', async () => {
    const { auth, body } = await t.signIn('9000000001');
    expect(body.isNew).toBe(true);

    await t.api.get('/v1/me').expect(401);
    await t.api
      .patch('/v1/me')
      .set(auth)
      .send({ name: 'Priya Nair', email: 'not-an-email' })
      .expect(400);
    // Own number as emergency contact, written differently, is still caught.
    const own = await t.api.patch('/v1/me').set(auth).send({ emergencyPhone: '+91 90000 00001' }).expect(400);
    expect(own.body.error.details.emergencyPhone).toHaveLength(1);
    const res = await t.api
      .patch('/v1/me')
      .set(auth)
      .send({
        name: 'Priya Nair',
        email: 'priya@example.com',
        gender: 'Female',
        dob: '1998-06-02',
        city: 'Bengaluru',
        emergencyName: 'Anil Nair',
        emergencyPhone: '+91 98111 22233',
        whatsappOptIn: true,
      })
      .expect(200);
    expect(res.body.user.profileComplete).toBe(true);
    expect(res.body.user.emergencyPhone).toBe('9811122233');
  });

  it('rejects wrong codes, limits attempts and resends', async () => {
    await t.api.post('/v1/auth/otp').send({ phone: '9000000002' }).expect(200);
    const tooSoon = await t.api.post('/v1/auth/otp').send({ phone: '9000000002' }).expect(429);
    expect(tooSoon.body.error.code).toBe('otp_too_soon');

    const real = t.sent.at(-1)!.code;
    const wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await t.api.post('/v1/auth/verify').send({ phone: '9000000002', code: wrong }).expect(400);
    // Locked out even with the right code until a new one is requested.
    await t.api.post('/v1/auth/verify').send({ phone: '9000000002', code: real }).expect(429);
  });

  it('rotates refresh tokens and signs everything out when one is reused', async () => {
    const { refreshToken } = await t.signIn('9000000003');
    const first = await t.api.post('/v1/auth/refresh').send({ refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(refreshToken);

    await t.api.post('/v1/auth/refresh').send({ refreshToken }).expect(401); // Reuse of the old token…
    await t.api.post('/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401); // …kills the new one too.
  });

  it('loads the demo traveller with bookings, money summary and requests', async () => {
    const { auth, body } = await t.signIn(DEMO_PHONE);
    expect(body.isNew).toBe(false);
    const me = await t.api.get('/v1/me').set(auth).expect(200);
    expect(me.body.user.name).toBe('Aarav Mehta');
    expect(me.body.requests[0]).toMatchObject({
      id: 'REQ-311',
      status: 'quote',
      quotePerPerson: 14500,
      organiser: { name: 'Himalayan Hikers Co.' },
    });
    const kasol = me.body.bookings.find((b: { id: string }) => b.id === 'CMP-24817');
    expect(kasol.summary).toMatchObject({
      paid: 4800,
      balance: 11198,
      balanceDueDate: '2026-12-11',
      noRefundFrom: '2026-12-12',
      refundPercentNow: 25,
      refundIfCancelledNow: 1200,
    });
    expect(kasol.departure).toMatchObject({ id: 'kk-1218', start: '2026-12-18', end: '2026-12-21', leaderFrom: '2026-12-16' });
    // The trip leader is shared 48 hours before departure, not before.
    expect(kasol.departure.leader).toBeUndefined();
    expect(kasol.trip.photo).toBe('/uploads/trips/kasol-kheerganga-1.jpg');
    expect(me.body.travellers.map((x: { name: string }) => x.name)).toEqual(['Kabir Mehta', 'Riya Sharma']);

    setNow(new Date('2026-12-16T09:00:00+05:30'));
    const fresh = await t.signIn(DEMO_PHONE); // The old access token has long expired.
    const later = await t.api.get('/v1/bookings/CMP-24817').set(fresh.auth).expect(200);
    expect(later.body.booking.departure.leader).toEqual({ name: 'Karan Thakur', phone: '9816043210' });
  });
});

describe('booking', () => {
  it('holds seats, takes a deposit, then the balance', async () => {
    const { auth } = await t.signIn('9000000010');

    const hold = await t.api.post('/v1/holds').set(auth).send({ departureId: 'kk-1225', seats: 2 }).expect(201);
    expect(hold.body.hold.seatsLeft).toBe(9);
    expect(await seatsLeft('kasol-kheerganga', 'kk-1225')).toBe(9);

    const created = await t.api
      .post('/v1/bookings')
      .set(auth)
      .send({ holdId: hold.body.hold.id, payMode: 'deposit', travellers: [traveller('Me Myself', true), traveller('Friend One')] })
      .expect(201);
    expect(created.body.booking.status).toBe('pending_payment');
    expect(created.body.booking.id).toMatch(/^CMP-\d+$/);
    expect(created.body.payment).toMatchObject({ kind: 'deposit', amount: 4800, provider: 'mock' });

    const confirmed = await t.api
      .post(`/v1/payments/${created.body.payment.id}/confirm`)
      .set(auth)
      .send({ payload: { method: 'Card' } })
      .expect(200);
    expect(confirmed.body.booking.status).toBe('confirmed');
    expect(confirmed.body.booking.summary).toMatchObject({ paid: 4800, balance: 11198 });
    expect(confirmed.body.booking.payments[0]).toMatchObject({ amount: 4800, method: 'Card', date: '2026-12-10' });
    // Hold released, seats now taken: count unchanged.
    expect(await seatsLeft('kasol-kheerganga', 'kk-1225')).toBe(9);

    // Confirming twice is harmless.
    await t.api.post(`/v1/payments/${created.body.payment.id}/confirm`).set(auth).send({}).expect(200);

    const code = created.body.booking.id as string;
    const balance = await t.api.post(`/v1/bookings/${code}/payments`).set(auth).expect(201);
    expect(balance.body.payment).toMatchObject({ kind: 'balance', amount: 11198 });
    const paid = await t.api.post(`/v1/payments/${balance.body.payment.id}/confirm`).set(auth).send({}).expect(200);
    expect(paid.body.booking.summary).toMatchObject({ paid: 15998, balance: 0 });
    await t.api.post(`/v1/bookings/${code}/payments`).set(auth).expect(409);

    const list = await t.api.get('/v1/bookings').set(auth).expect(200);
    expect(list.body.bookings.map((b: { id: string }) => b.id)).toEqual([code]);
  });

  it('refuses more seats than are left, and sold-out departures', async () => {
    const { auth } = await t.signIn('9000000011');
    const tooMany = await t.api.post('/v1/holds').set(auth).send({ departureId: 'tr-1218', seats: 4 }).expect(409);
    expect(tooMany.body.error.message).toBe('Only 3 seats are left on this departure.');
    const soldOut = await t.api.post('/v1/holds').set(auth).send({ departureId: 'kk-0101', seats: 1 }).expect(409);
    expect(soldOut.body.error.message).toBe('This departure just sold out.');
  });

  it("counts other travellers' holds, and frees them after 10 minutes", async () => {
    const a = await t.signIn('9000000012');
    const b = await t.signIn('9000000013');
    await t.api.post('/v1/holds').set(a.auth).send({ departureId: 'tr-1218', seats: 3 }).expect(201);
    await t.api.post('/v1/holds').set(b.auth).send({ departureId: 'tr-1218', seats: 1 }).expect(409);
    advanceMinutes(11);
    await t.api.post('/v1/holds').set(b.auth).send({ departureId: 'tr-1218', seats: 1 }).expect(201);
  });

  it('requires a live hold and one traveller per seat', async () => {
    const { auth } = await t.signIn('9000000014');
    const hold = await t.api.post('/v1/holds').set(auth).send({ departureId: 'ct-1225', seats: 2 }).expect(201);
    const holdId = hold.body.hold.id;
    await t.api.post('/v1/bookings').set(auth).send({ holdId, payMode: 'full', travellers: [traveller('Solo Person')] }).expect(400);

    advanceMinutes(11);
    const expired = await t.api
      .post('/v1/bookings')
      .set(auth)
      .send({ holdId, payMode: 'full', travellers: [traveller('Solo Person'), traveller('Second Person')] })
      .expect(409);
    expect(expired.body.error.code).toBe('hold_expired');
  });

  it('keeps the booking pending when a payment fails, and lets the traveller retry', async () => {
    const { auth } = await t.signIn('9000000015');
    const hold = await t.api.post('/v1/holds').set(auth).send({ departureId: 'rw-1219', seats: 1 }).expect(201);
    const created = await t.api
      .post('/v1/bookings')
      .set(auth)
      .send({ holdId: hold.body.hold.id, payMode: 'full', travellers: [traveller('Asha Rao', true)] })
      .expect(201);
    const failed = await t.api
      .post(`/v1/payments/${created.body.payment.id}/confirm`)
      .set(auth)
      .send({ payload: { fail: true } })
      .expect(402);
    expect(failed.body.error.code).toBe('payment_failed');

    const retry = await t.api.post(`/v1/bookings/${created.body.booking.id}/payments`).set(auth).expect(201);
    expect(retry.body.payment).toMatchObject({ kind: 'full', amount: 5499 });
    const ok = await t.api.post(`/v1/payments/${retry.body.payment.id}/confirm`).set(auth).send({}).expect(200);
    expect(ok.body.booking.status).toBe('confirmed');
  });

  it('refunds automatically if the seats sold out while paying', async () => {
    const a = await t.signIn('9000000016');
    const b = await t.signIn('9000000017');
    const hold = await t.api.post('/v1/holds').set(a.auth).send({ departureId: 'tr-1218', seats: 3 }).expect(201);
    const created = await t.api
      .post('/v1/bookings')
      .set(a.auth)
      .send({
        holdId: hold.body.hold.id,
        payMode: 'full',
        travellers: [traveller('One Person'), traveller('Two Person'), traveller('Three Person')],
      })
      .expect(201);

    advanceMinutes(11); // A's hold lapses mid-payment and B takes the seats.
    await t.api.post('/v1/holds').set(b.auth).send({ departureId: 'tr-1218', seats: 3 }).expect(201);

    const res = await t.api.post(`/v1/payments/${created.body.payment.id}/confirm`).set(a.auth).send({}).expect(409);
    expect(res.body.error.code).toBe('seats_gone');
    expect(res.body.error.message).toContain('₹14997 will be refunded');
    expect((await t.api.get('/v1/bookings').set(a.auth).expect(200)).body.bookings).toEqual([]);
  });

  it('asks for the full amount once the balance is due', async () => {
    setNow(new Date('2026-12-12T09:00:00+05:30')); // tr-1218's balance was due on 11 Dec.
    const { auth } = await t.signIn('9000000018');
    const hold = await t.api.post('/v1/holds').set(auth).send({ departureId: 'tr-1218', seats: 1 }).expect(201);
    const res = await t.api
      .post('/v1/bookings')
      .set(auth)
      .send({ holdId: hold.body.hold.id, payMode: 'deposit', travellers: [traveller('Late Booker')] })
      .expect(409);
    expect(res.body.error.code).toBe('full_payment_required');
  });

  it('asks Compass to cancel, quoting the refund tier that applies today', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    // Kedarkantha leaves 8 Jan; on 10 Dec that is 29 days out → 70% of ₹9,999.
    const res = await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).send({ reason: 'Exams moved' }).expect(200);
    expect(res.body.booking).toMatchObject({
      status: 'confirmed',
      cancellationRequest: { status: 'pending', refundPercent: 70, refundQuote: 6999, reason: 'Exams moved' },
      summary: { canRequestCancellation: false },
    });
    expect(await seatsLeft('kedarkantha', 'kd-0108')).toBe(14); // nothing changes until Compass decides
    const twice = await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).expect(409);
    expect(twice.body.error.code).toBe('cancellation_pending');

    // Withdrawn, then asked again.
    const withdrawn = await t.api.delete('/v1/bookings/CMP-24602/cancel').set(auth).expect(200);
    expect(withdrawn.body.booking.cancellationRequest).toBeUndefined();
    await t.api.delete('/v1/bookings/CMP-24602/cancel').set(auth).expect(409);

    const booking = await t.cancelBooking('CMP-24602', auth);
    expect(booking).toMatchObject({ status: 'cancelled', refund: 6999, cancelledBy: 'traveller', cancellationRequest: { status: 'approved', refundAmount: 6999 } });
    expect(await seatsLeft('kedarkantha', 'kd-0108')).toBe(15);
    await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).expect(409);
  });

  it('lets the admin refund another amount or reject the request', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    await t.api.post('/v1/bookings/CMP-24817/cancel').set(auth).send({}).expect(200);
    await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).send({}).expect(200);
    await t.api.get('/v1/admin/cancellations').set(auth).expect(403); // travellers can't decide

    const admin = await t.admin();
    const pending = (await t.api.get('/v1/admin/cancellations?status=pending').set(admin).expect(200)).body.requests;
    expect(pending).toHaveLength(2);
    expect(pending[0]).toMatchObject({ traveller: { phone: DEMO_PHONE }, organiser: { name: expect.any(String) } });
    const byCode = (code: string) => pending.find((r: { booking: { id: string } }) => r.booking.id === code).id as string;

    await t.api.post(`/v1/admin/cancellations/${byCode('CMP-24817')}/reject`).set(admin).send({ note: 'no' }).expect(400); // too short
    await t.api.post(`/v1/admin/cancellations/${byCode('CMP-24817')}/reject`).set(admin).send({ note: 'The trip leaves in 8 days; call us to move dates instead.' }).expect(200);
    const kept = (await t.api.get('/v1/bookings/CMP-24817').set(auth)).body.booking;
    expect(kept).toMatchObject({ status: 'confirmed', cancellationRequest: { status: 'rejected', adminNote: expect.stringContaining('move dates') } });
    expect(kept.summary.canRequestCancellation).toBe(true); // they may ask again

    const id = byCode('CMP-24602');
    await t.api.post(`/v1/admin/cancellations/${id}/approve`).set(admin).send({ refundAmount: 999999 }).expect(400);
    await t.api.post(`/v1/admin/cancellations/${id}/approve`).set(admin).send({ refundAmount: 9999, note: 'Full refund as a goodwill gesture.' }).expect(200);
    expect((await t.api.get('/v1/bookings/CMP-24602').set(auth)).body.booking).toMatchObject({ status: 'cancelled', refund: 9999 });
    await t.api.post(`/v1/admin/cancellations/${id}/approve`).set(admin).send({}).expect(409);
  });

  it("hides other travellers' bookings", async () => {
    const { auth } = await t.signIn('9000000019');
    await t.api.get('/v1/bookings/CMP-24817').set(auth).expect(404);
    await t.api.post('/v1/bookings/CMP-24817/cancel').set(auth).expect(404);
  });
});

describe("who's going", () => {
  const goingOn = async (tripId: string, departureId: string) => {
    const res = await t.api.get(`/v1/trips/${tripId}`).expect(200);
    return (res.body.trip.departures as { id: string; going: number }[]).find((d) => d.id === departureId)?.going;
  };

  /** Books and pays for `travellers` on kk-1225 as `phone`. */
  async function book(phone: string, travellers: ReturnType<typeof traveller>[]) {
    const { auth } = await t.signIn(phone);
    const hold = await t.api.post('/v1/holds').set(auth).send({ departureId: 'kk-1225', seats: travellers.length }).expect(201);
    const created = await t.api.post('/v1/bookings').set(auth).send({ holdId: hold.body.hold.id, payMode: 'full', travellers }).expect(201);
    await t.api.post(`/v1/payments/${created.body.payment.id}/confirm`).set(auth).send({}).expect(200);
    return auth;
  }

  it('shows signed-in travellers short names, ages, genders and photos, but nothing private', async () => {
    const before = await goingOn('kasol-kheerganga', 'kk-1225');
    const booker = await book('9000000020', [traveller('Ishita Kapoor Rao', true), traveller('Friend One')]);
    expect(await goingOn('kasol-kheerganga', 'kk-1225')).toBe(before! + 2);

    const photo = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#3366ff' } }).png().toBuffer();
    const avatar = await t.api.put('/v1/me/avatar').set(booker).attach('photo', photo, 'me.png').expect(200);

    // Anyone signed in can look, booked or not.
    const { auth: stranger } = await t.signIn('9000000021');
    const seen = await t.api.get('/v1/departures/kk-1225/travellers').set(stranger).expect(200);
    const list = seen.body.travellers as Record<string, unknown>[];
    expect(list).toHaveLength(before! + 2);
    expect(list.find((x) => x.name === 'Ishita R.')).toMatchObject({
      age: 28,
      gender: 'Female',
      avatarUrl: avatar.body.user.avatarUrl,
      you: false,
      withYou: false,
    });
    // The friend has no account, so no photo.
    expect(list.find((x) => x.name === 'Friend O.')?.avatarUrl).toBeUndefined();
    for (const person of list) {
      expect(Object.keys(person).sort()).toEqual(['age', 'gender', 'id', 'name', 'withYou', 'you'].concat(person.avatarUrl ? ['avatarUrl'] : []).sort());
    }

    // The booker sees their own group first.
    const own = await t.api.get('/v1/departures/kk-1225/travellers').set(booker).expect(200);
    expect(own.body.travellers.slice(0, 2)).toMatchObject([
      { name: 'Ishita R.', you: true, withYou: true },
      { name: 'Friend O.', you: false, withYou: true },
    ]);
  });

  it('needs sign-in, and leaves out cancelled bookings and unknown departures', async () => {
    await t.api.get('/v1/departures/kk-1225/travellers').expect(401);
    const auth = await book('9000000022', [traveller('Leaving Soon', true)]);
    const code = (await t.api.get('/v1/bookings').set(auth).expect(200)).body.bookings[0].id as string;
    await t.cancelBooking(code, auth);
    const res = await t.api.get('/v1/departures/kk-1225/travellers').set(auth).expect(200);
    expect(res.body.travellers.map((x: { name: string }) => x.name)).not.toContain('Leaving S.');
    await t.api.get('/v1/departures/nope/travellers').set(auth).expect(404);
  });
});

describe('account deletion', () => {
  it('refuses while a trip is coming up, then wipes personal data and signs out', async () => {
    const { auth, refreshToken } = await t.signIn(DEMO_PHONE);
    const blocked = await t.api.delete('/v1/me').set(auth).expect(409);
    expect(blocked.body.error.code).toBe('has_upcoming_trips');

    await t.cancelBooking('CMP-24817', auth);
    await t.cancelBooking('CMP-24602', auth);
    await t.api.delete('/v1/me').set(auth).expect(204);
    await t.api.post('/v1/auth/refresh').send({ refreshToken }).expect(401);

    // The same number now starts a brand-new account.
    const again = await t.signIn(DEMO_PHONE);
    expect(again.body.isNew).toBe(true);
    const me = await t.api.get('/v1/me').set(again.auth).expect(200);
    expect(me.body.bookings).toEqual([]);
  });
});

describe('saved trips and private requests', () => {
  it('saves and unsaves trips', async () => {
    const { auth } = await t.signIn('9000000020');
    await t.api.put('/v1/me/saved/triund').set(auth).expect(204);
    await t.api.put('/v1/me/saved/triund').set(auth).expect(204);
    await t.api.put('/v1/me/saved/atlantis').set(auth).expect(404);
    expect((await t.api.get('/v1/me/saved').set(auth)).body.saved).toEqual(['triund']);
    await t.api.delete('/v1/me/saved/triund').set(auth).expect(204);
    expect((await t.api.get('/v1/me/saved').set(auth)).body.saved).toEqual([]);
  });

  it('creates a private trip request', async () => {
    const { auth } = await t.signIn('9000000021');
    const res = await t.api
      .post('/v1/me/requests')
      .set(auth)
      .send({ organiserId: 'wander-sisters', title: 'Office trip to Rishikesh', dates: '6–8 Mar', groupSize: 12 })
      .expect(201);
    expect(res.body.request).toMatchObject({ id: expect.stringMatching(/^REQ-\d+$/), status: 'awaiting' });
  });
});

describe('reviews', () => {
  it('lets a traveller rate a finished trip once', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    const before = (await t.api.get('/v1/bookings/CMP-24410').set(auth).expect(200)).body.booking;
    expect(before.summary).toMatchObject({ isPast: true, canReview: true });

    // Not before the trip has finished.
    const early = await t.api.post('/v1/bookings/CMP-24817/review').set(auth).send({ rating: 5 }).expect(409);
    expect(early.body.error.code).toBe('trip_not_finished');
    await t.api.post('/v1/bookings/CMP-24410/review').set(auth).send({ rating: 6 }).expect(400);

    const res = await t.api
      .post('/v1/bookings/CMP-24410/review')
      .set(auth)
      .send({ rating: 4, body: '  Great sunset at the ridge.  ' })
      .expect(201);
    expect(res.body.booking.summary.canReview).toBe(false);
    expect(res.body.booking.review).toMatchObject({ rating: 4, body: 'Great sunset at the ridge.', authorName: 'Aarav M.' });

    const again = await t.api.post('/v1/bookings/CMP-24410/review').set(auth).send({ rating: 5 }).expect(409);
    expect(again.body.error.code).toBe('already_reviewed');

    const triund = (await t.api.get('/v1/trips/triund').expect(200)).body.trip;
    expect(triund).toMatchObject({ reviewCount: 6, rating: 4.5 });
    const other = await t.signIn('9000000030');
    await t.api.post('/v1/bookings/CMP-24410/review').set(other.auth).send({ rating: 1 }).expect(404);
  });

  it('keeps reviews but drops the author when the account is deleted', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    await t.api.post('/v1/bookings/CMP-24410/review').set(auth).send({ rating: 5, body: 'Loved it' }).expect(201);
    await t.cancelBooking('CMP-24817', auth);
    await t.cancelBooking('CMP-24602', auth);
    await t.api.delete('/v1/me').set(auth).expect(204);
    const page = (await t.api.get('/v1/trips/triund/reviews').expect(200)).body;
    expect(page.reviews[0]).toMatchObject({ authorName: 'Former traveller', body: 'Loved it' });
    expect(page.reviews[0].authorCity).toBeUndefined();
  });
});

describe('help requests', () => {
  it('lets a traveller write to Compass and get answers', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    await t.api.post('/v1/me/support').set(auth).send({ topic: 'refund', subject: 'Hi', message: 'x' }).expect(400);
    await t.api.post('/v1/me/support').set(auth).send({ topic: 'booking', subject: 'Pickup point', message: 'Where exactly?', bookingId: 'CMP-99999' }).expect(404);
    const created = await t.api
      .post('/v1/me/support')
      .set(auth)
      .send({ topic: 'booking', subject: 'Pickup point', message: 'Where exactly is the pickup in Majnu ka Tilla?', bookingId: 'CMP-24817' })
      .expect(201);
    const id = created.body.ticket.id as string;
    expect(id).toMatch(/^HELP-\d+$/);
    expect(created.body.ticket).toMatchObject({ status: 'open', bookingId: 'CMP-24817', messages: [{ fromStaff: false }] });

    const admin = await t.admin();
    expect((await t.api.get('/v1/admin/summary').set(admin)).body.openHelp).toBe(1);
    const seen = (await t.api.get(`/v1/admin/support/${id}`).set(admin).expect(200)).body.ticket;
    expect(seen).toMatchObject({ user: { phone: DEMO_PHONE }, booking: { id: 'CMP-24817' } });
    advanceMinutes(1);
    await t.api.post(`/v1/admin/support/${id}/messages`).set(admin).send({ body: 'Gate 2 of the Majnu ka Tilla bus stand, 8:30 pm.' }).expect(201);

    const answered = (await t.api.get(`/v1/me/support/${id}`).set(auth).expect(200)).body.ticket;
    expect(answered.status).toBe('answered');
    expect(answered.messages.map((m: { fromStaff: boolean }) => m.fromStaff)).toEqual([false, true]);
    advanceMinutes(1);
    const reply = await t.api.post(`/v1/me/support/${id}/messages`).set(auth).send({ body: 'Thanks!' }).expect(201);
    expect(reply.body.ticket.status).toBe('open');
    await t.api.post(`/v1/admin/support/${id}/close`).set(admin).expect(200);
    expect((await t.api.get('/v1/me/support').set(auth)).body.tickets[0]).toMatchObject({ id, status: 'closed', lastMessage: { body: 'Thanks!' } });

    const stranger = await t.signIn('9000000060');
    await t.api.get(`/v1/me/support/${id}`).set(stranger.auth).expect(404);
    await t.api.get('/v1/admin/support').set(stranger.auth).expect(403);
  });
});

describe('saved travellers', () => {
  it('adds, edits and removes the people you book for', async () => {
    const { auth } = await t.signIn('9000000040');
    const riya = { name: 'Riya Sharma', gender: 'Female', dob: '2000-07-22', phone: '+91 98999 88877' };
    const created = await t.api.post('/v1/me/travellers').set(auth).send(riya).expect(201);
    expect(created.body.traveller).toMatchObject({ name: 'Riya Sharma', phone: '9899988877' });
    const id = created.body.traveller.id as string;

    await t.api.post('/v1/me/travellers').set(auth).send({ ...riya, dob: '2099-01-01' }).expect(400);
    const edited = await t.api.put(`/v1/me/travellers/${id}`).set(auth).send({ ...riya, name: 'Riya S. Sharma' }).expect(200);
    expect(edited.body.traveller.name).toBe('Riya S. Sharma');

    // Other people's travellers are invisible.
    const other = await t.signIn('9000000041');
    await t.api.put(`/v1/me/travellers/${id}`).set(other.auth).send(riya).expect(404);
    await t.api.delete(`/v1/me/travellers/${id}`).set(other.auth).expect(404);
    await t.api.delete('/v1/me/travellers/not-a-uuid').set(auth).expect(404);

    await t.api.delete(`/v1/me/travellers/${id}`).set(auth).expect(204);
    expect((await t.api.get('/v1/me/travellers').set(auth)).body.travellers).toEqual([]);
  });
});

describe('app content', () => {
  const policiesInForce = () => setNow(new Date('2026-12-11T10:00:00+05:30'));

  it('serves the company details', async () => {
    const res = await t.api.get('/v1/company').expect(200);
    expect(res.body.company).toMatchObject({ brand: 'Compass', supportEmail: expect.stringContaining('@') });
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    // The cache header stays on content routes only.
    expect((await t.api.get('/v1/trips').expect(200)).headers['cache-control']).toBeUndefined();
  });

  it('serves policies with the real pricing rules filled in', async () => {
    policiesInForce();
    const list = await t.api.get('/v1/legal').expect(200);
    expect(list.body.documents.map((d: { slug: string }) => d.slug)).toEqual(['terms', 'privacy', 'cancellation', 'payments']);
    expect(list.body.documents[0]).toMatchObject({ title: 'Terms of use', version: 1, effectiveFrom: '2026-12-11' });

    for (const { slug } of list.body.documents as { slug: string }[]) {
      const doc = (await t.api.get(`/v1/legal/${slug}`).expect(200)).body.document;
      expect(JSON.stringify(doc)).not.toContain('{{');
    }
    const cancellation = JSON.stringify((await t.api.get('/v1/legal/cancellation')).body.document);
    expect(cancellation).toContain('30 or more days before departure: 90%');
    expect(cancellation).toContain('15 to 29 days before: 70%');
    expect(cancellation).toContain('6 days before departure or later');
    expect(cancellation).toContain('pay the ₹4,800 deposit');
    expect(cancellation).toContain('which is ₹3,360');
    const payments = JSON.stringify((await t.api.get('/v1/legal/payments')).body.document);
    expect(payments).toContain('Pay 30% now');
    expect(payments).toContain('include 5% GST');

    await t.api.get('/v1/legal/nope').expect(404);
  });

  it('shows a new policy version only once it takes effect, and keeps the old one', async () => {
    policiesInForce();
    const [v1] = await t.ctx.db.select().from(legalDocuments).where(eq(legalDocuments.slug, 'terms'));
    await t.ctx.db.insert(legalDocuments).values({ ...v1!, id: undefined, version: 2, title: 'Terms of use (new)', effectiveFrom: '2027-01-01' });

    expect((await t.api.get('/v1/legal/terms')).body.document).toMatchObject({ version: 1, title: 'Terms of use' });
    setNow(new Date('2027-01-01T09:00:00+05:30'));
    expect((await t.api.get('/v1/legal/terms')).body.document).toMatchObject({ version: 2, title: 'Terms of use (new)' });
    expect((await t.api.get('/v1/legal')).body.documents).toHaveLength(4);
    expect(await t.ctx.db.select().from(legalDocuments)).toHaveLength(6);
  });

  it('keeps the organiser agreement out of the traveller list, with the real fees filled in', async () => {
    setNow(new Date('2026-12-14T10:00:00+05:30'));
    const travellerSlugs = (await t.api.get('/v1/legal').expect(200)).body.documents.map((d: { slug: string }) => d.slug);
    expect(travellerSlugs).not.toContain('organiser-terms');
    const organiser = (await t.api.get('/v1/legal?audience=organiser').expect(200)).body.documents;
    expect(organiser).toEqual([expect.objectContaining({ slug: 'organiser-terms', title: 'Organiser agreement', effectiveFrom: '2026-12-14' })]);

    const doc = JSON.stringify((await t.api.get('/v1/legal/organiser-terms').expect(200)).body.document);
    expect(doc).not.toContain('{{');
    expect(doc).toContain('commission of 12% of the price, plus 18% GST');
    expect(doc).toContain('GST TCS of 0.5% and income-tax TDS of 0.1%');
    expect(doc).toContain('25% of what you are owed 5 days before it leaves, and the remaining 75% 2 days after it ends');
    expect(doc).toContain('within 3 months of the day you join');
  });

  it('adds a new policy to a database that already has the others, without touching them', async () => {
    await t.ctx.db.delete(legalDocuments).where(eq(legalDocuments.slug, 'organiser-terms'));
    await t.ctx.db.update(legalDocuments).set({ title: 'Edited terms' }).where(eq(legalDocuments.slug, 'terms'));
    await seedContent(t.ctx.db);
    const rows = await t.ctx.db.select().from(legalDocuments);
    expect(rows.map((r) => r.slug).sort()).toEqual(['cancellation', 'organiser-terms', 'payments', 'privacy', 'terms']);
    expect(rows.find((r) => r.slug === 'terms')!.title).toBe('Edited terms');
  });

  it('serves help questions grouped by topic', async () => {
    const res = await t.api.get('/v1/faqs').expect(200);
    const groups = res.body.groups as { title: string; items: { q: string; a: string; policy?: string }[] }[];
    expect(groups.map((g) => g.title)).toEqual(['Booking', 'Payments', 'Cancellations and refunds', 'On the trip', 'Your account']);
    expect(JSON.stringify(groups)).not.toContain('{{');
    expect(groups[0]!.items[1]).toMatchObject({ q: 'Is my seat confirmed if I only pay 30%?', policy: 'payments' });
  });
});
