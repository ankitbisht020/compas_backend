# Compass API

Express 5 + TypeScript + PostgreSQL (Drizzle ORM). Serves the traveller app, the organiser
(partner) portal and the Compass team's admin panel (organiser applications, trip review,
cancellation requests and help requests).

## Run it

```bash
npm install
npm run dev        # http://localhost:4000, restarts on file changes
npm test           # 54 tests, each file on its own in-memory Postgres
npm run admin      # admin commands, see "Admin CLI" below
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

Uploaded photos (trip photos from organisers, travellers' profile pictures) are re-encoded with
sharp before they are saved: resized, turned into JPEG and stripped of EXIF data, which removes GPS
location. Tests write uploads to a temporary folder.

Organisers' business documents (PAN, proof of business, bank proof) are kept apart in
`PRIVATE_DIR` (default `./.data/private`), never in `uploads/`, which is public. They are only sent
through signed-in routes (the organiser's own, or an admin's) with `Cache-Control: private, no-store`,
and the file type is checked from the bytes (PDF, JPG, PNG or WebP, up to 10 MB).

Node 24 runs the TypeScript files directly, so there is no build step. GitHub Actions
(`.github/workflows/ci.yml`) runs the typecheck and tests on pushes to `main` and `develop` and on
pull requests.

### Demo data

12 trips from 7 organisers, leaving from Delhi, Dehradun, Rishikesh, Mumbai and Bengaluru
(departures Dec 2026 – Jan 2027), with 44 traveller reviews and 36 real photos. The photos are from
Wikimedia Commons under CC licences: they live in `seed-images/` with their author and licence in
`seed-images/credits.json`, are copied into `uploads/` when the data is loaded, and the app shows the
credit on each photo.

Demo traveller: **+91 98765 43210** (Aarav Mehta) with two saved travellers, a private request, an
upcoming booking and a finished Triund trip (`CMP-24410`) that can be reviewed.

Demo organiser: **+91 98110 22334** (Rohit Negi, owner of Parvati Trails) with a draft trip
(`hampta-pass`) and made-up confirmed bookings (phones `900000xxxx`) that fill the booked seats on
Parvati Trails' departures, so the traveller lists match the seat counts.

Demo admin (Compass team): **+91 98000 00001**. It is created with the demo data; on a database
seeded before it existed, run `npm run admin -- make-admin 9800000001` (with the API stopped when
using PGlite).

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
| `GET /v1/trips/:id` | Trip with organiser and upcoming departures (`seatsLeft` excludes seats others are holding; `going` is seats on confirmed bookings) |
| `GET /v1/trips/:id/reviews` | `{ rating, reviewCount, stars: [{ stars, count }], reviews }` |
| `GET /v1/organisers/:id` | Organiser (with rating, based in, about) and their trips |
| `GET /v1/departures/:id/travellers` | **Sign-in needed.** Who's going: everyone on confirmed bookings as `{ name: "Ananya N.", age, gender, avatarUrl?, you, withYou }`, the viewer's group first. Photos only for account holders; no phone numbers or full names |

Ratings and review counts are worked out from the `reviews` table, never stored on the trip.

### App content (public)

| Route | Returns |
| --- | --- |
| `GET /v1/company` | Brand, legal name, support and grievance contacts, WhatsApp number |
| `GET /v1/legal` | Travellers' policies in force: `[{ slug, title, summary, version, effectiveFrom }]`; `?audience=organiser` lists the organiser agreement instead |
| `GET /v1/legal/:slug` | One policy with its `sections: [{ heading, blocks }]` (a block is a paragraph or a list) |
| `GET /v1/faqs` | Help questions: `[{ title, items: [{ id, q, a, policy? }] }]` |

These live in the `settings` (key `company`), `legal_documents` and `faqs` tables. The first
text comes from `src/db/content-data.ts` and is inserted on startup where a table is empty,
production included; a policy whose `slug` isn't in `legal_documents` yet is added too, and
existing ones are never overwritten. After that, edit the rows. To change a policy, insert a new row with the same
`slug` and the next `version` (and a future `effectiveFrom` if it should start later) rather than
editing the old one, so the wording each traveller agreed to is kept.

Text can use placeholders, filled in when served, so policies always quote the real rules:
`{{brand}}`, `{{legalName}}`, `{{supportEmail}}`, `{{grievanceOfficer}}`, `{{grievanceEmail}}`,
`{{holdMinutes}}`, `{{depositPercent}}`, `{{gstPercent}}`, `{{balanceDays}}`,
`{{refund1Percent}}`/`{{refund1Days}}` (and 2, 3), `{{refund2DaysTo}}`, `{{refund3DaysTo}}`,
`{{noRefundDays}}`, `{{examplePrice}}`, `{{exampleDeposit}}`, `{{exampleRefund}}`, and for the
organiser agreement (`organiser-terms`, audience `organiser`) `{{commissionPercent}}`,
`{{gstOnFeesPercent}}`, `{{gatewayPercent}}`, `{{tcsPercent}}`, `{{tdsPercent}}`,
`{{launchOfferMonths}}`, `{{payoutBeforePercent}}`/`{{payoutBeforeDays}}` and
`{{payoutAfterPercent}}`/`{{payoutAfterDays}}` (see `templateValues` in `src/services/content.ts`).

### Me

| Route | Notes |
| --- | --- |
| `GET /v1/me` | `{ user, saved, bookings, requests, travellers }`: everything the app needs after sign-in |
| `DELETE /v1/me` | Delete the account: personal data wiped, sessions ended; refused (409) while a confirmed trip hasn't finished |
| `PATCH /v1/me` | Any of `name, email, gender, dob (YYYY-MM-DD), city, emergencyName, emergencyPhone, whatsappOptIn` |
| `PUT /v1/me/avatar` | Profile picture: multipart field `photo` (JPG/PNG/WebP, up to 10 MB), cropped to 512×512; returns `{ user }` with `avatarUrl` |
| `DELETE /v1/me/avatar` | Remove the profile picture |
| `GET /v1/me/saved`, `PUT`/`DELETE /v1/me/saved/:tripId` | Saved trips |
| `GET`/`POST /v1/me/requests` | Private trip requests `{ organiserId, title, dates, groupSize, notes? }` |
| `GET`/`POST /v1/me/travellers`, `PUT`/`DELETE /v1/me/travellers/:id` | Saved travellers `{ name, gender, dob, phone }` (up to 20) |
| `GET`/`POST /v1/me/support` | Help requests: list, or open one `{ topic: booking\|payment\|refund\|trip\|account\|other, subject, message, bookingId? }` → `{ ticket }` with id like `HELP-1001` |
| `GET /v1/me/support/:id`, `POST …/:id/messages` | The conversation; `{ body }` to reply (reopens a closed request) |

### Booking and paying

```
POST /v1/holds                     { departureId, seats }           → hold (10 minutes)
POST /v1/bookings                  { holdId, payMode, travellers }  → { booking (pending_payment), payment }
   … app opens the payment gateway's checkout with payment.orderId …
POST /v1/payments/:id/confirm      { payload }                      → booking (confirmed)
POST /v1/bookings/:code/payments                                    → payment for the balance (or a retry)
POST /v1/bookings/:code/cancel     { reason? }                      → booking (cancellationRequest pending)
DELETE /v1/bookings/:code/cancel                                    → withdraw the request before Compass decides
GET  /v1/bookings, GET /v1/bookings/:code
POST /v1/bookings/:code/review     { rating: 1-5, body? }           → booking (with review)
DELETE /v1/holds/:id                                                → give seats back early
```

The server prices everything itself from the trip; the app never sends amounts. Each booking
includes a `summary` with `paid`, `balance`, `balanceDueDate`, `noRefundFrom`, `refundPercentNow`
and `refundIfCancelledNow`, so screens don't have to repeat the money rules, plus `isPast`,
`canReview` (confirmed, trip finished, not reviewed yet: one review per booking) and
`canRequestCancellation`.

Travellers don't cancel directly: they ask, and the Compass team makes the final call. The request
quotes the refund under the booking's rules on the day it is made (`cancellationRequest.refundQuote`).
Nothing changes until an admin approves it, which cancels the booking, frees the seats and refunds
the approved amount (the quote, or a different amount up to what was paid). While a request is
waiting the traveller can withdraw it, and the balance can't be paid.

A confirmed booking's departure shows the trip leader (name and phone) from two days before the
start (`leaderFrom`), and the WhatsApp group link (`groupChatUrl`) once the organiser has set it,
until the trip ends.

Money rules (`src/domain/pricing.ts`): 30% deposit rounded to ₹100 per seat; balance due 7 days
before departure (after that, full payment only); prices include 5% GST. Each departure has its own
price; a trip's `price` is its lowest upcoming one ("from"). Standard cancellation refunds are 90%
until 30 days out, 70% until 15, 25% until 7, then nothing, applied to the amount paid. A trip can
have its own rules (`cancellation` on the trip: `{ refundable, tiers: [{ daysBefore, percent }] }`)
if an admin has allowed that organiser; a booking keeps the rules it was made under. If a hold
lapses during payment and the seats are gone, the payment is refunded automatically.

With `PAYMENT_PROVIDER=mock` every payment succeeds; send `{ "payload": { "fail": true } }` to test
a failure, or `{ "payload": { "method": "Card" } }` to choose the receipt's method.

### Partner (organiser) portal

Everything under `/v1/partner` needs a signed-in user. `GET /me` and `POST /signup` work for any
user; the rest answer 403 `not_a_partner` unless the user belongs to an organiser. An organiser
only ever sees its own trips, departures and travellers.

| Route | What it does |
| --- | --- |
| `GET /v1/partner/me` | `{ user, organiser, role }`; `organiser` is null before sign-up |
| `POST /v1/partner/signup` | `{ name, businessName, businessType, basedIn, instagram?, tripsPerMonth, acceptTerms: true }`. Starts 3 months commission-free |
| `GET /v1/partner/overview` | Stats, next departures, upcoming payouts and a worked payout example |
| `GET /v1/partner/payout-preview?price=` | Commission, gateway fee, taxes withheld and the two payouts for one seat |
| `GET`/`POST /v1/partner/trips` | List trips with counts; create a draft |
| `GET`/`PATCH /v1/partner/trips/:id` | Trip with departures, cancellation options (`customAllowed`, standard, presets) and what's missing before submitting |
| `GET /v1/partner/application` | Business verification: status (`draft`, `submitted`, `approved`, `rejected` with the team's note), required documents, uploaded ones and what's missing |
| `POST /v1/partner/application/documents` | Multipart `file` + `kind` (`pan`, `business_proof`, `bank_proof`, `tourism_registration`); up to 3 per kind; refused while in review or once approved |
| `DELETE /v1/partner/application/documents/:id`, `GET …/:id/file` | Remove one; open one (private) |
| `POST /v1/partner/application/submit` | Send for review; 400 `documents_missing` lists what's needed |
| `POST /v1/partner/trips/:id/submit` | Draft → in review (an organiser's first 3 trips) or straight to live; 403 `application_not_approved` until Compass approves the organiser; 400 `trip_incomplete` lists what's missing |
| `PUT /v1/partner/trips/:id/cancellation` | `{ rules }` or `{ rules: null }` for standard; 403 `custom_cancellation_disabled` unless an admin turned it on |
| `POST /v1/partner/trips/:id/photos` | Multipart field `photos` (up to 10 per trip, 10 MB each) |
| `PUT /v1/partner/trips/:id/photos`, `DELETE …/photos/:photoId` | Reorder `{ ids: [...] }`; remove one |
| `POST /v1/partner/trips/:id/departures` | `{ start, capacity, price, minGroup?, bookingsCloseDays?, published? }`; 409 `date_taken` if the trip already has a departure that day |
| `GET /v1/partner/departures?when=upcoming\|past` | Departures with seats, status, booked value and payouts |
| `GET /v1/partner/departures/:id` | Traveller list: each traveller's details, payment status, the booker's emergency contact and photo, money collected and pending |
| `GET /v1/partner/departures/:id/travellers.csv` | The same list as a spreadsheet |
| `PATCH`/`DELETE /v1/partner/departures/:id` | Change seats, price, publish/unpublish, bookings cut-off; 409 when it would affect existing bookings |
| `PATCH /v1/partner/departures/:id/leader` | `{ leaderName?, leaderPhone?, groupChatUrl? }`, null to clear (the link must start with `https://chat.whatsapp.com/`) |

Fees (`src/domain/fees.ts`): 12% commission + 18% GST on it (0% during the launch offer), payment
gateway 2% + 18% GST, and 0.5% TCS + 0.1% TDS withheld on the price before GST. The organiser gets
25% of the rest five days before departure and 75% two days after the trip ends.

### Admin panel

Everything under `/v1/admin` needs a user with the `admin` role (403 `not_admin` otherwise). The web
portal shows it at `/admin`.

| Route | What it does |
| --- | --- |
| `GET /v1/admin/summary` | `{ applications, tripsInReview, cancellations, openHelp }` waiting for the team |
| `GET /v1/admin/organisers?status=` | Organisers with their application status and document count |
| `GET /v1/admin/organisers/:id` | Details, documents, what's missing and their trips |
| `POST /v1/admin/organisers/:id/approve`, `…/reject { note }` | Decide a submitted application; approving marks the organiser verified |
| `PATCH /v1/admin/organisers/:id` | `{ customCancellation }` |
| `GET /v1/admin/documents/:id/file` | Open any organiser's document |
| `GET /v1/admin/trips?status=in_review\|published\|draft`, `GET …/:id` | Trips to review, and one trip as its organiser sees it |
| `POST /v1/admin/trips/:id/approve`, `…/reject { note }` | Publish, or send back to draft with the note |
| `GET /v1/admin/cancellations?status=` | Cancellation requests with booking, trip, organiser and traveller |
| `POST /v1/admin/cancellations/:id/approve { refundAmount?, note? }`, `…/reject { note }` | The final call on a cancellation and its refund |
| `GET /v1/admin/support?status=`, `GET …/:id` | Help requests and one conversation |
| `POST /v1/admin/support/:id/messages { body }`, `…/:id/close` | Reply (marks it answered) or close it |

### Admin CLI

```bash
npm run admin -- make-admin <phone>                   # give someone the admin panel
npm run admin -- remove-admin <phone>
npm run admin -- trips:review                         # trips waiting for review
npm run admin -- trips:approve <tripId>
npm run admin -- trips:reject <tripId> "<note for the organiser>"
npm run admin -- organisers                           # organisers and their settings
npm run admin -- custom-cancellation <organiserId> on|off
```

Turning custom cancellation off puts all of that organiser's trips back on the standard rules
(existing bookings keep theirs).

## Layout

```
src/
  index.ts          start the server
  app.ts            Express app: middleware and routes
  config.ts         environment variables (validated)
  db/               schema, connection, migrations CLI, demo seed
  domain/pricing.ts deposit, GST, balance date, refund tiers and rules
  domain/fees.ts    organiser commission, gateway fee, taxes withheld, payouts
  admin/cli.ts      admin commands (make-admin, trip review)
  services/         business logic (auth, catalog, bookings, users, requests, partner-*, payment + SMS providers)
  routes/           HTTP layer: validate input, call a service, send JSON
  lib/              auth tokens, errors, clock (India time), validation schemas, uploads
drizzle/            SQL migrations
test/               API and pricing tests
```

## Not done yet

- Razorpay: implement `PaymentProvider` in `src/services/payments.ts` (create order, verify the
  checkout signature, refunds) plus a webhook for payments that complete after the app closes.
- SMS/WhatsApp gateway (e.g. MSG91 or Gupshup) behind `SmsProvider`.
- The payouts page, enquiries and reviews in the partner portal, and staff invites.
- Sending refunds through the real gateway once Razorpay is in (approving a cancellation already
  records the refund).
- Notifying people (SMS, WhatsApp or push) when an application, trip, cancellation or help request
  is decided or answered.
- Object storage (S3 or similar) for uploads instead of the local folder.
- When an organiser cancels a departure: refund everyone and add the 10% travel credit.
- A scheduled job to cancel unpaid balances after the due date.
