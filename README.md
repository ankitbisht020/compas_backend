# Compass API

Express 5 + TypeScript + PostgreSQL (Drizzle ORM). Serves the traveller app today; the organiser
portal and admin panel will use the same API.

## Run it

```bash
npm install
npm run dev        # http://localhost:4000, restarts on file changes
npm test           # 24 tests, each file on its own in-memory Postgres
npm run typecheck
```

No database setup is needed for development: without `DATABASE_URL` the API uses an embedded
Postgres (PGlite) stored in `./.data/pglite`, creates the tables and loads the demo data on first
start. To use a real Postgres instead, start one (`docker compose up -d`) and set `DATABASE_URL` in
`.env` (copy `.env.example`).

Images are saved in `./uploads` (`trips/`, `organisers/`, `users/`) and served at
`http://localhost:4000/uploads/<path>`; see `uploads/README.md`.

Node 24 runs the TypeScript files directly, so there is no build step.

### Demo data

The same catalogue the mobile app shows (7 trips, 5 organisers, departures Dec 2026 – Jan 2027),
plus a demo traveller: **+91 98765 43210** (Aarav Mehta) with two bookings and a private request.

Outside production, OTP codes are printed in the server log **and** returned as `devCode` from
`POST /v1/auth/otp`, so the app can be tested without SMS.

| Command | What it does |
| --- | --- |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Load demo data into an empty database |
| `npm run db:reset` | Wipe everything and reload the demo data (refused in production) |
| `npm run db:generate` | After editing `src/db/schema.ts`, write a new migration into `drizzle/` |

## API (v1)

All bodies are JSON. Errors look like `{ "error": { "code": "not_enough_seats", "message": "Only 3 seats are left on this departure." } }`;
`message` is written to be shown to the traveller, `code` is for the app to branch on.

Signed-in routes need `Authorization: Bearer <accessToken>`.

### Sign-in (phone + OTP)

| Route | Body | Returns |
| --- | --- | --- |
| `POST /v1/auth/otp` | `{ phone, channel?: "sms" \| "whatsapp" }` | `{ resendAfterSeconds, expiresInSeconds, devCode? }` |
| `POST /v1/auth/verify` | `{ phone, code }` | `{ isNew, user, accessToken, refreshToken, expiresInSeconds }` |
| `POST /v1/auth/refresh` | `{ refreshToken }` | a new token pair |
| `POST /v1/auth/logout` | `{ refreshToken }` | 204 |

Access tokens last 15 minutes; refresh tokens last 30 days and work **once** (each refresh returns a
new one). Reusing an old refresh token signs the user out everywhere. `isNew: true` means the
profile isn't complete: send the traveller to "Your details", then `PATCH /v1/me`.

Limits: one code per 30 s and 5 per hour per number, 5 wrong tries per code, codes expire after 5 minutes.

### Catalogue (public)

| Route | Notes |
| --- | --- |
| `GET /v1/categories` | |
| `GET /v1/trips` | `?q=&category=trek,snow&maxPrice=10000&sort=recommended\|soonest\|price_low\|price_high\|rating&organiser=&limit=` |
| `GET /v1/trips/:id` | Trip with organiser and upcoming departures (`seatsLeft` excludes seats others are holding) |
| `GET /v1/organisers/:id` | Organiser with their trips |

### Me

| Route | Notes |
| --- | --- |
| `GET /v1/me` | `{ user, saved, bookings, requests }`: everything the app needs after sign-in |
| `DELETE /v1/me` | Delete the account: personal data wiped, sessions ended; refused (409) while a confirmed trip hasn't finished |
| `PATCH /v1/me` | Any of `name, email, gender, dob (YYYY-MM-DD), city, emergencyName, emergencyPhone, whatsappOptIn` |
| `GET /v1/me/saved`, `PUT`/`DELETE /v1/me/saved/:tripId` | Saved trips |
| `GET`/`POST /v1/me/requests` | Private trip requests `{ organiserId, title, dates, groupSize, notes? }` |

### Booking and paying

```
POST /v1/holds                     { departureId, seats }           → hold (10 minutes)
POST /v1/bookings                  { holdId, payMode, travellers }  → { booking (pending_payment), payment }
   … app opens the payment gateway's checkout with payment.orderId …
POST /v1/payments/:id/confirm      { payload }                      → booking (confirmed)
POST /v1/bookings/:code/payments                                    → payment for the balance (or a retry)
POST /v1/bookings/:code/cancel                                      → booking (cancelled, refund)
GET  /v1/bookings, GET /v1/bookings/:code
DELETE /v1/holds/:id                                                → give seats back early
```

The server prices everything itself from the trip; the app never sends amounts. Each booking
includes a `summary` with `paid`, `balance`, `balanceDueDate`, `noRefundFrom`, `refundPercentNow`
and `refundIfCancelledNow`, so screens don't have to repeat the money rules.

Money rules (`src/domain/pricing.ts`): 30% deposit rounded to ₹100 per seat; balance due 7 days
before departure (after that, full payment only); prices include 5% GST; cancellation refunds 90%
until 30 days out, 70% until 15, 25% until 7, then nothing, applied to the amount paid. If a hold
lapses during payment and the seats are gone, the payment is refunded automatically.

With `PAYMENT_PROVIDER=mock` every payment succeeds; send `{ "payload": { "fail": true } }` to test
a failure, or `{ "payload": { "method": "Card" } }` to choose the receipt's method.

## Layout

```
src/
  index.ts          start the server
  app.ts            Express app: middleware and routes
  config.ts         environment variables (validated)
  db/               schema, connection, migrations CLI, demo seed
  domain/pricing.ts deposit, GST, balance date, refund tiers
  services/         business logic (auth, catalog, bookings, users, requests, payment + SMS providers)
  routes/           HTTP layer: validate input, call a service, send JSON
  lib/              auth tokens, errors, clock (India time), validation schemas
drizzle/            SQL migrations
test/               API and pricing tests
```

## Not done yet

- Razorpay: implement `PaymentProvider` in `src/services/payments.ts` (create order, verify the
  checkout signature, refunds) plus a webhook for payments that complete after the app closes.
- SMS/WhatsApp gateway (e.g. MSG91 or Gupshup) behind `SmsProvider`.
- Organiser and admin routes (trip editing, departures, bookings list, payouts, KYC).
- Trip photos (uploads to object storage); trips still use illustration palettes.
- A scheduled job to cancel unpaid balances after the due date.
