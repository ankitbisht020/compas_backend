/**
 * Compass database schema. Column names are camelCase here and snake_case in Postgres
 * (both drizzle-kit and the client are configured with `casing: 'snake_case'`).
 *
 * Money is stored in whole rupees (integers); prices include GST.
 * Calendar dates (departures, date of birth) are `date` columns read as "YYYY-MM-DD" strings.
 */
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

export const CATEGORY_IDS = ['trek', 'weekend', 'snow', 'women', 'backpack'] as const;
export type Category = (typeof CATEGORY_IDS)[number];

export const GENDERS = ['Female', 'Male', 'Other'] as const;
export type Gender = (typeof GENDERS)[number];

/* ───────────────────────────── Catalogue ───────────────────────────── */

export const organisers = pgTable('organisers', {
  id: text().primaryKey(),
  name: text().notNull(),
  initials: text().notNull(),
  since: integer().notNull(),
  tripsRun: integer().notNull().default(0),
  verified: boolean().notNull().default(false),
  ...timestamps,
});

export type ItineraryDay = { title: string; body: string };

export const trips = pgTable(
  'trips',
  {
    id: text().primaryKey(),
    organiserId: text()
      .notNull()
      .references(() => organisers.id),
    status: text({ enum: ['draft', 'published', 'archived'] }).notNull().default('draft'),
    title: text().notNull(),
    destination: text().notNull(),
    categories: text({ enum: CATEGORY_IDS }).array().notNull(),
    typeLabel: text().notNull(),
    difficulty: text({ enum: ['Easy', 'Moderate', 'Difficult'] }).notNull(),
    /** Average review rating, 0 when there are no reviews yet. */
    rating: doublePrecision().notNull().default(0),
    reviewCount: integer().notNull().default(0),
    /** Per person, GST included. */
    price: integer().notNull(),
    days: integer().notNull(),
    pickupCity: text().notNull(),
    pickupPoint: text().notNull(),
    pickupTime: text().notNull(),
    maxGroup: integer().notNull(),
    trekKm: integer(),
    /** Illustration palette used until trips have real photos. */
    palette: text().notNull().default('sky'),
    photoCount: integer().notNull().default(0),
    highlight: text(),
    itinerary: jsonb().$type<ItineraryDay[]>().notNull(),
    included: text().array().notNull(),
    excluded: text().array().notNull(),
    ...timestamps,
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.organiserId), index().on(t.status)],
);

export const departures = pgTable(
  'departures',
  {
    id: text().primaryKey(),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    startDate: date({ mode: 'string' }).notNull(),
    capacity: integer().notNull(),
    /** Seats on confirmed bookings. Changed only inside a transaction that locks this row. */
    seatsTaken: integer().notNull().default(0),
    status: text({ enum: ['open', 'cancelled'] }).notNull().default('open'),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.startDate)],
);

/* ───────────────────────────── People and sign-in ───────────────────────────── */

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  /** 10-digit Indian mobile number, no country code. */
  phone: text().notNull().unique(),
  /** Null until the traveller finishes the "Your details" step. */
  name: text(),
  email: text(),
  gender: text({ enum: GENDERS }),
  dob: date({ mode: 'string' }),
  city: text(),
  emergencyName: text(),
  emergencyPhone: text(),
  whatsappOptIn: boolean().notNull().default(false),
  role: text({ enum: ['traveller', 'organiser', 'admin'] }).notNull().default('traveller'),
  ...timestamps,
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid().primaryKey().defaultRandom(),
    phone: text().notNull(),
    codeHash: text().notNull(),
    channel: text({ enum: ['sms', 'whatsapp'] }).notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    consumedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.phone, t.createdAt)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the refresh token; the token itself is never stored. */
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
);

export const savedTrips = pgTable(
  'saved_trips',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.tripId] })],
);

/* ───────────────────────────── Bookings and money ───────────────────────────── */

/** Seats reserved for 10 minutes while the traveller is on the Review and pay screen. */
export const seatHolds = pgTable(
  'seat_holds',
  {
    id: uuid().primaryKey().defaultRandom(),
    departureId: text()
      .notNull()
      .references(() => departures.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seats: integer().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    /** Set when the hold is given up or turned into a confirmed booking. */
    releasedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.departureId, t.expiresAt)],
);

export const bookingCodeSeq = pgSequence('booking_code_seq', { startWith: 25000 });
export const requestCodeSeq = pgSequence('request_code_seq', { startWith: 400 });

export const bookings = pgTable(
  'bookings',
  {
    /** Human-friendly code shown to travellers, e.g. "CMP-24817". */
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    tripId: text()
      .notNull()
      .references(() => trips.id),
    departureId: text()
      .notNull()
      .references(() => departures.id),
    holdId: uuid().references(() => seatHolds.id),
    seats: integer().notNull(),
    /** Price per seat at the time of booking. */
    pricePerSeat: integer().notNull(),
    total: integer().notNull(),
    payMode: text({ enum: ['deposit', 'full'] }).notNull(),
    status: text({ enum: ['pending_payment', 'confirmed', 'cancelled', 'expired'] }).notNull(),
    refundAmount: integer(),
    cancelledBy: text({ enum: ['traveller', 'organiser', 'system'] }),
    cancelledAt: timestamp({ withTimezone: true }),
    confirmedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.userId), index().on(t.departureId)],
);

export const bookingTravellers = pgTable(
  'booking_travellers',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: text()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    name: text().notNull(),
    age: integer().notNull(),
    gender: text({ enum: GENDERS }).notNull(),
    phone: text().notNull(),
    isYou: boolean().notNull().default(false),
  },
  (t) => [index().on(t.bookingId)],
);

export const PAYMENT_METHODS = ['UPI', 'Card', 'Netbanking'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const payments = pgTable(
  'payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: text()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['deposit', 'full', 'balance'] }).notNull(),
    amount: integer().notNull(),
    status: text({ enum: ['created', 'paid', 'failed', 'refunded'] }).notNull().default('created'),
    provider: text().notNull(),
    providerOrderId: text().notNull(),
    providerPaymentId: text(),
    method: text({ enum: PAYMENT_METHODS }),
    paidAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.bookingId), index().on(t.providerOrderId)],
);

/* ───────────────────────────── Private trip requests ───────────────────────────── */

export const privateRequests = pgTable(
  'private_requests',
  {
    /** "REQ-311" */
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    organiserId: text()
      .notNull()
      .references(() => organisers.id),
    title: text().notNull(),
    /** Free text the traveller typed, e.g. "14–20 Feb". */
    dates: text().notNull(),
    groupSize: integer().notNull(),
    notes: text(),
    status: text({ enum: ['awaiting', 'quote', 'accepted', 'declined'] }).notNull().default('awaiting'),
    quotePerPerson: integer(),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
);
