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
`http://localhost:4000/uploads/<path>`; see `uploads/README.md`. The database stores paths relative to
that folder (`trips/brahmatal-1.jpg`) and the API returns `MEDIA_BASE_URL` + path (default `/uploads`, so
the app prefixes its API address). Point `MEDIA_BASE_URL` at a CDN or bucket later without touching
the data.

Node 24 runs the TypeScript files directly, so there is no build step.

### Demo data

12 trips from 7 organisers, leaving from Delhi, Dehradun, Rishikesh, Mumbai and Bengaluru
(departures Dec 2026 – Jan 2027), with 44 traveller reviews and 36 real photos. The photos are from
Wikimedia Commons under CC licences: they live in `seed-images/` with their author and licence in
`seed-images/credits.json`, are copied into `uploads/` when the data is loaded, and the app shows the
credit on each photo.

Demo traveller: **+91 98765 43210** (Aarav Mehta) with two saved travellers, a private request, an
upcoming booking and a finished Triund trip (`CMP-24410`) that can be reviewed.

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
| `GET /v1/cities` | Pickup cities with their number of trips |
| `GET /v1/trips` | `?q=&category=trek,snow&maxPrice=10000&from=Delhi&sort=recommended\|soonest\|price_low\|price_high\|rating&organiser=&limit=` |
| `GET /v1/trips/:id` | Trip with organiser and upcoming departures (`seatsLeft` excludes seats others are holding) |
| `GET /v1/trips/:id/reviews` | `{ rating, reviewCount, stars: [{ stars, count }], reviews }` |
| `GET /v1/organisers/:id` | Organiser (with rating, based in, about) and their trips |

Ratings and review counts are worked out from the `reviews` table, never stored on the trip.

### App content (public)

| Route | Returns |
| --- | --- |
| `GET /v1/company` | Brand, legal name, support and grievance contacts, WhatsApp number |
| `GET /v1/legal` | Policies in force: `[{ slug, title, summary, version, effectiveFrom }]` |
| `GET /v1/legal/:slug` | One policy with its `sections: [{ heading, blocks }]` (a block is a paragraph or a list) |
| `GET /v1/faqs` | Help questions: `[{ title, items: [{ id, q, a, policy? }] }]` |

These live in the `settings` (key `company`), `legal_documents` and `faqs` tables. The first
text comes from `src/db/content-data.ts` and is inserted on startup only where a table is empty,
production included; after that, edit the rows. To change a policy, insert a new row with the same
`slug` and the next `version` (and a future `effectiveFrom` if it should start later) rather than
editing the old one, so the wording each traveller agreed to is kept.

Text can use placeholders, filled in when served, so policies always quote the real rules:
`{{brand}}`, `{{legalName}}`, `{{supportEmail}}`, `{{grievanceOfficer}}`, `{{grievanceEmail}}`,
`{{holdMinutes}}`, `{{depositPercent}}`, `{{gstPercent}}`, `{{balanceDays}}`,
`{{refund1Percent}}`/`{{refund1Days}}` (and 2, 3), `{{refund2DaysTo}}`, `{{refund3DaysTo}}`,
`{{noRefundDays}}`, `{{examplePrice}}`, `{{exampleDeposit}}`, `{{exampleRefund}}`
(see `templateValues` in `src/services/content.ts`).

### Me

| Route | Notes |
| --- | --- |
| `GET /v1/me` | `{ user, saved, bookings, requests, travellers }`: everything the app needs after sign-in |
| `DELETE /v1/me` | Delete the account: personal data wiped, sessions ended; refused (409) while a confirmed trip hasn't finished |
| `PATCH /v1/me` | Any of `name, email, gender, dob (YYYY-MM-DD), city, emergencyName, emergencyPhone, whatsappOptIn` |
| `GET /v1/me/saved`, `PUT`/`DELETE /v1/me/saved/:tripId` | Saved trips |
| `GET`/`POST /v1/me/requests` | Private trip requests `{ organiserId, title, dates, groupSize, notes? }` |
| `GET`/`POST /v1/me/travellers`, `PUT`/`DELETE /v1/me/travellers/:id` | Saved travellers `{ name, gender, dob, phone }` (up to 20) |

### Booking and paying

```
POST /v1/holds                     { departureId, seats }           → hold (10 minutes)
POST /v1/bookings                  { holdId, payMode, travellers }  → { booking (pending_payment), payment }
   … app opens the payment gateway's checkout with payment.orderId …
POST /v1/payments/:id/confirm      { payload }                      → booking (confirmed)
POST /v1/bookings/:code/payments                                    → payment for the balance (or a retry)
POST /v1/bookings/:code/cancel                                      → booking (cancelled, refund)
GET  /v1/bookings, GET /v1/bookings/:code
POST /v1/bookings/:code/review     { rating: 1-5, body? }           → booking (with review)
DELETE /v1/holds/:id                                                → give seats back early
```

The server prices everything itself from the trip; the app never sends amounts. Each booking
includes a `summary` with `paid`, `balance`, `balanceDueDate`, `noRefundFrom`, `refundPercentNow`
and `refundIfCancelledNow`, so screens don't have to repeat the money rules, plus `isPast` and
`canReview` (confirmed, trip finished, not reviewed yet: one review per booking).

A confirmed booking's departure shows the trip leader (name and phone) from two days before the
start (`leaderFrom`), and the WhatsApp group link (`groupChatUrl`) once the organiser has set it,
until the trip ends.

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
- Photo upload routes (organiser portal) and object storage; the demo photos are seed files.
- Setting trip leaders and group chat links per departure (organiser portal); only the seed sets them now.
- A scheduled job to cancel unpaid balances after the due date.
