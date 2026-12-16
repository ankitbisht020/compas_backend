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
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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
  /** Where the organiser is based, e.g. "Kasol, Himachal Pradesh". */
  basedIn: text(),
  /** A few sentences about the organiser, shown on their profile. */
  about: text(),
  /** From partner sign-up: "Proprietorship", "Partnership", "LLP", "Private limited", "Other". */
  businessType: text(),
  /** Instagram handle or website. */
  instagram: text(),
  /** How many trips they run each month, as chosen at sign-up, e.g. "1–3". */
  tripsPerMonth: text(),
  /**
   * Set by a Compass admin. When false (the default) every trip uses the standard Compass
   * refund rules; when true the organiser may set refund rules per trip.
   */
  customCancellation: boolean().notNull().default(false),
  /** No commission on bookings for departures starting before this date (launch offer). */
  commissionFreeUntil: date({ mode: 'string' }),
  /**
   * The organiser's application to sell on Compass: draft (adding business documents) →
   * submitted → approved or rejected (fix and submit again). Trips go live only once approved.
   */
  applicationStatus: text({ enum: ['draft', 'submitted', 'approved', 'rejected'] }).notNull().default('draft'),
  applicationSubmittedAt: timestamp({ withTimezone: true }),
  applicationReviewedAt: timestamp({ withTimezone: true }),
  /** Why Compass rejected the application, shown to the organiser. */
  applicationNote: text(),
  ...timestamps,
});

export const ORGANISER_DOCUMENT_KINDS = ['pan', 'business_proof', 'bank_proof', 'tourism_registration'] as const;
export type OrganiserDocumentKind = (typeof ORGANISER_DOCUMENT_KINDS)[number];

/**
 * Business documents an organiser uploads with their application. Stored in the PRIVATE folder
 * (never the public uploads/) and served only to the organiser's members and to admins.
 */
export const organiserDocuments = pgTable(
  'organiser_documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    organiserId: text()
      .notNull()
      .references(() => organisers.id, { onDelete: 'cascade' }),
    kind: text({ enum: ORGANISER_DOCUMENT_KINDS }).notNull(),
    /** Path inside the private folder, e.g. "organiser-docs/parvati-trails/<uuid>.pdf". */
    path: text().notNull(),
    /** The name of the file the organiser uploaded, for display. */
    fileName: text().notNull(),
    mimeType: text().notNull(),
    size: integer().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.organiserId)],
);

/** People who can sign in to the organiser portal for an organiser. One organiser per person. */
export const organiserMembers = pgTable(
  'organiser_members',
  {
    organiserId: text()
      .notNull()
      .references(() => organisers.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: ['owner', 'staff'] }).notNull().default('owner'),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.organiserId, t.userId] })],
);

/**
 * Refund rules for a trip. Each tier: cancel at least `daysBefore` days before departure and
 * get `percent` of what was paid back. Later than the last tier, nothing.
 */
export type RefundRules = { refundable: boolean; tiers: { daysBefore: number; percent: number }[] };

export type ItineraryDay = { title: string; body: string };

export const trips = pgTable(
  'trips',
  {
    id: text().primaryKey(),
    organiserId: text()
      .notNull()
      .references(() => organisers.id),
    /** draft → in_review (Compass checks an organiser's first trips) → published. */
    status: text({ enum: ['draft', 'in_review', 'published', 'archived'] }).notNull().default('draft'),
    title: text().notNull(),
    destination: text().notNull(),
    categories: text({ enum: CATEGORY_IDS }).array().notNull(),
    typeLabel: text().notNull(),
    difficulty: text({ enum: ['Easy', 'Moderate', 'Difficult'] }).notNull(),
    /** "From" price per person, GST included: the lowest price of its bookable departures. */
    price: integer().notNull(),
    days: integer().notNull(),
    nights: integer(),
    ageMin: integer(),
    ageMax: integer(),
    pickupCity: text().notNull(),
    pickupPoint: text().notNull(),
    pickupTime: text().notNull(),
    maxGroup: integer().notNull(),
    trekKm: integer(),
    /** Illustration shown when a trip has no photos yet. */
    palette: text().notNull().default('sky'),
    highlight: text(),
    itinerary: jsonb().$type<ItineraryDay[]>().notNull(),
    included: text().array().notNull(),
    excluded: text().array().notNull(),
    /** Null: the standard Compass rules. Only organisers allowed custom rules can set this. */
    refundRules: jsonb().$type<RefundRules>(),
    submittedAt: timestamp({ withTimezone: true }),
    /** Why Compass sent the trip back to draft, shown to the organiser. */
    reviewNote: text(),
    ...timestamps,
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.organiserId), index().on(t.status)],
);

/** Trip photos, in display order; the first is the cover. Files live in uploads/ (or cloud storage). */
export const tripPhotos = pgTable(
  'trip_photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    /** Path inside the uploads folder, e.g. "trips/kasol-kheerganga-1.jpg". */
    path: text().notNull(),
    position: integer().notNull(),
    caption: text(),
    /** Photographer and licence, shown on the photo, e.g. "Jane Doe · CC BY-SA 4.0". */
    credit: text(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.position)],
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
    /** Per person, GST included. */
    price: integer().notNull(),
    /** The organiser needs at least this many travellers to run the departure. */
    minGroup: integer(),
    /** Bookings stop this many days before the start date. */
    bookingsCloseDays: integer().notNull().default(0),
    /** Unpublished departures are only visible in the organiser portal. */
    published: boolean().notNull().default(true),
    /** Seats on confirmed bookings. Changed only inside a transaction that locks this row. */
    seatsTaken: integer().notNull().default(0),
    status: text({ enum: ['open', 'cancelled'] }).notNull().default('open'),
    /** Set by the organiser; travellers see the leader 48 hours before departure. */
    leaderName: text(),
    leaderPhone: text(),
    /** WhatsApp group invite for confirmed travellers on this departure. */
    groupChatUrl: text(),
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
  /** Profile picture, a path inside the uploads folder, e.g. "users/<random>.jpg". */
  avatarPath: text(),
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

/** People a traveller often books for, to fill in checkout quickly. */
export const savedTravellers = pgTable(
  'saved_travellers',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    gender: text({ enum: GENDERS }).notNull(),
    dob: date({ mode: 'string' }).notNull(),
    phone: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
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
    /** The trip's refund rules when this booking was made; null means the standard rules. */
    refundRules: jsonb().$type<RefundRules>(),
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

/**
 * A traveller asks to cancel a confirmed booking; a Compass admin makes the final call.
 * The refund is quoted from the booking's rules on the day of the request, and the admin can
 * approve it as quoted or with a different amount (never more than was paid).
 */
export const cancellationRequests = pgTable(
  'cancellation_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    bookingId: text()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text(),
    status: text({ enum: ['pending', 'approved', 'rejected', 'withdrawn'] }).notNull().default('pending'),
    /** Amount paid when the request was made, and the refund the booking's rules give on that day. */
    paidAtRequest: integer().notNull(),
    refundPercent: integer().notNull(),
    refundQuote: integer().notNull(),
    /** What the admin approved; may differ from the quote. */
    refundAmount: integer(),
    /** Shown to the traveller: why it was rejected, or a note on the refund. */
    adminNote: text(),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.bookingId), index().on(t.status, t.createdAt)],
);

/* ───────────────────────────── Support ───────────────────────────── */

export const supportTicketSeq = pgSequence('support_ticket_seq', { startWith: 1001 });

export const SUPPORT_TOPICS = ['booking', 'payment', 'refund', 'trip', 'account', 'other'] as const;

/** A traveller's question or problem for the Compass team, answered from the admin panel. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    /** "HELP-1001" */
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookingId: text().references(() => bookings.id, { onDelete: 'set null' }),
    topic: text({ enum: SUPPORT_TOPICS }).notNull(),
    subject: text().notNull(),
    /** open: waiting for Compass · answered: Compass replied · closed */
    status: text({ enum: ['open', 'answered', 'closed'] }).notNull().default('open'),
    ...timestamps,
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.status, t.updatedAt)],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    ticketId: text()
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** True when written by the Compass team. */
    fromStaff: boolean().notNull().default(false),
    body: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.ticketId, t.createdAt)],
);

/* ───────────────────────────── Reviews ───────────────────────────── */

/** One per completed booking. Trip ratings are worked out from these. */
export const reviews = pgTable(
  'reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    /** Null for reviews imported from before Compass. */
    bookingId: text()
      .unique()
      .references(() => bookings.id, { onDelete: 'set null' }),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    /** Shown on the review, e.g. "Priya N."; kept as written when the account is deleted. */
    authorName: text().notNull(),
    authorCity: text(),
    /** 1 to 5 stars. */
    rating: integer().notNull(),
    body: text(),
    /** First day of the departure the reviewer went on. */
    tripDate: date({ mode: 'string' }),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.createdAt)],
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

/* ───────────────────────────── App content ───────────────────────────── */

/**
 * Small app-wide records stored as JSON, one per key, e.g. "company" (brand, legal name,
 * support and grievance contacts). Shapes are checked in services/content.ts.
 */
export const settings = pgTable('settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** A paragraph, or a bullet list when it's an array. */
export type LegalBlock = string | string[];
export type LegalSection = { heading: string; blocks: LegalBlock[] };

/**
 * Terms, privacy and the other policies. Every change is a new version, so the wording a
 * traveller agreed to can always be found again. The app shows the newest version whose
 * `effectiveFrom` has arrived. Text may contain placeholders such as {{depositPercent}} or
 * {{supportEmail}}, filled in from the pricing rules and the company record when served.
 */
export const legalDocuments = pgTable(
  'legal_documents',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** "terms", "privacy", "cancellation", "payments", "organiser-terms" */
    slug: text().notNull(),
    /** Who the document is for: travellers (the app's policy list) or organisers (the partner portal). */
    audience: text({ enum: ['traveller', 'organiser'] }).notNull().default('traveller'),
    version: integer().notNull(),
    /** Order in lists of policies. */
    position: integer().notNull(),
    title: text().notNull(),
    summary: text().notNull(),
    sections: jsonb().$type<LegalSection[]>().notNull(),
    effectiveFrom: date({ mode: 'string' }).notNull(),
    ...timestamps,
  },
  (t) => [unique().on(t.slug, t.version)],
);

/** Help centre questions, grouped by topic. Answers may use the same placeholders as policies. */
export const faqs = pgTable(
  'faqs',
  {
    id: uuid().primaryKey().defaultRandom(),
    topic: text().notNull(),
    /** Order across all questions; topics appear in the order of their first question. */
    position: integer().notNull(),
    question: text().notNull(),
    answer: text().notNull(),
    /** Slug of a policy to link to under the answer. */
    policy: text(),
    published: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [index().on(t.position)],
);
