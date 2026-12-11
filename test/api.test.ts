import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
    expect(res.body.trips).toHaveLength(7);
    const kasol = res.body.trips.find((trip: { id: string }) => trip.id === 'kasol-kheerganga');
    expect(kasol.organiser.name).toBe('Parvati Trails');
    expect(kasol.departures).toEqual([
      { id: 'kk-1218', start: '2026-12-18', seatsLeft: 6 },
      { id: 'kk-1225', start: '2026-12-25', seatsLeft: 11 },
      { id: 'kk-0101', start: '2027-01-01', seatsLeft: 0 },
    ]);
  });

  it('filters by search text, category and price, and sorts', async () => {
    const search = await t.api.get('/v1/trips?q=kheer').expect(200);
    expect(search.body.trips.map((x: { id: string }) => x.id)).toEqual(['kasol-kheerganga']);

    const women = await t.api.get('/v1/trips?category=women').expect(200);
    expect(women.body.trips.map((x: { id: string }) => x.id)).toEqual(['rishikesh-women']);

    const cheap = await t.api.get('/v1/trips?maxPrice=6000&sort=price_low').expect(200);
    expect(cheap.body.trips.map((x: { price: number }) => x.price)).toEqual([4999, 5499]);

    const snowTreks = await t.api.get('/v1/trips?category=trek,snow&sort=price_low').expect(200);
    expect(snowTreks.body.trips.map((x: { id: string }) => x.id)).toEqual(['chopta-tungnath', 'brahmatal', 'kedarkantha']);

    await t.api.get('/v1/trips?category=yachts').expect(400);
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
    expect(kasol.departure).toEqual({ id: 'kk-1218', start: '2026-12-18', end: '2026-12-21' });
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

  it('cancels with the refund tier that applies today and frees the seats', async () => {
    const { auth } = await t.signIn(DEMO_PHONE);
    // Kedarkantha leaves 8 Jan; on 10 Dec that is 29 days out → 70% of ₹9,999.
    const res = await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).expect(200);
    expect(res.body.booking).toMatchObject({ status: 'cancelled', refund: 6999, cancelledBy: 'traveller' });
    expect(await seatsLeft('kedarkantha', 'kd-0108')).toBe(15);
    await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).expect(409);
  });

  it("hides other travellers' bookings", async () => {
    const { auth } = await t.signIn('9000000019');
    await t.api.get('/v1/bookings/CMP-24817').set(auth).expect(404);
    await t.api.post('/v1/bookings/CMP-24817/cancel').set(auth).expect(404);
  });
});

describe('account deletion', () => {
  it('refuses while a trip is coming up, then wipes personal data and signs out', async () => {
    const { auth, refreshToken } = await t.signIn(DEMO_PHONE);
    const blocked = await t.api.delete('/v1/me').set(auth).expect(409);
    expect(blocked.body.error.code).toBe('has_upcoming_trips');

    await t.api.post('/v1/bookings/CMP-24817/cancel').set(auth).expect(200);
    await t.api.post('/v1/bookings/CMP-24602/cancel').set(auth).expect(200);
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
