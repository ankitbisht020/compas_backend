import { z } from 'zod';
import { CATEGORY_IDS, GENDERS, ORGANISER_DOCUMENT_KINDS, PAYMENT_METHODS, SUPPORT_TOPICS } from '../db/schema.ts';
import { MAX_SEATS_PER_BOOKING } from '../domain/pricing.ts';
import { TRIP_SORTS } from '../services/catalog.ts';
import { todayIso } from './clock.ts';

/** 10-digit Indian mobile; spaces, dashes and a +91/0 prefix are tolerated. */
export const phone = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number.'));

const isoDate = z.iso.date({ error: 'Use the date format YYYY-MM-DD.' });
const name = z.string().trim().min(2, 'Enter a full name.').max(80);

export const otpRequestBody = z.object({
  phone,
  channel: z.enum(['sms', 'whatsapp']).default('sms'),
});

export const otpVerifyBody = z.object({
  phone,
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
});

export const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) });

export const profileBody = z
  .object({
    name,
    email: z.email('Enter a valid email address.').max(120),
    gender: z.enum(GENDERS),
    dob: isoDate.refine((v) => v < todayIso(), 'Date of birth must be in the past.'),
    city: z.string().trim().min(2).max(60),
    emergencyName: name,
    emergencyPhone: phone,
    whatsappOptIn: z.boolean(),
  })
  .partial()
  .strict();

export const tripQuery = z.object({
  q: z.string().max(80).optional(),
  /** One or more, comma-separated; trips must be in all of them. */
  category: z
    .string()
    .transform((v) => v.split(',').filter(Boolean))
    .pipe(z.array(z.enum(CATEGORY_IDS)))
    .optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  organiser: z.string().max(60).optional(),
  /** Pickup city. */
  from: z.string().max(60).optional(),
  sort: z.enum(TRIP_SORTS).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const holdBody = z.object({
  departureId: z.string().min(1).max(60),
  seats: z.number().int().min(1).max(MAX_SEATS_PER_BOOKING, `You can book up to ${MAX_SEATS_PER_BOOKING} seats at once.`),
});

export const bookingBody = z.object({
  holdId: z.uuid(),
  payMode: z.enum(['deposit', 'full']),
  travellers: z
    .array(
      z.object({
        name,
        age: z.number().int().min(5, 'Travellers must be at least 5 years old.').max(90),
        gender: z.enum(GENDERS),
        phone,
        isYou: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(MAX_SEATS_PER_BOOKING),
});

export const confirmPaymentBody = z.object({
  /** Whatever the gateway's checkout returned; checked by the payment provider. */
  payload: z
    .object({ method: z.enum(PAYMENT_METHODS).optional(), fail: z.boolean().optional() })
    .loose()
    .optional(),
});

const pastDate = isoDate.refine((v) => v < todayIso(), 'Date of birth must be in the past.');

export const travellerBody = z.object({
  name,
  gender: z.enum(GENDERS),
  dob: pastDate,
  phone,
});

export const reviewBody = z.object({
  rating: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  body: z.string().trim().max(1000).optional().transform((v) => v || undefined),
});

export const requestBody = z.object({
  organiserId: z.string().min(1).max(60),
  title: z.string().trim().min(3).max(100),
  dates: z.string().trim().min(2).max(40),
  groupSize: z.number().int().min(2).max(60),
  notes: z.string().trim().max(1000).optional(),
});

/* ───────────────────────────── Organiser portal ───────────────────────────── */

export const BUSINESS_TYPES = ['Proprietorship', 'Partnership', 'LLP', 'Private limited', 'Other'] as const;
export const TRIPS_PER_MONTH = ['1–3', '4–10', 'More than 10'] as const;

export const partnerSignupBody = z.object({
  name,
  businessName: z.string().trim().min(2, 'Enter your business or brand name.').max(60),
  businessType: z.enum(BUSINESS_TYPES),
  basedIn: z.string().trim().min(2, 'Enter where you are based.').max(80),
  instagram: z.string().trim().max(120).optional(),
  tripsPerMonth: z.enum(TRIPS_PER_MONTH),
  acceptTerms: z.literal(true, { error: 'Please agree to the Organiser terms and Privacy Policy.' }),
});

const shortText = (max: number) => z.string().trim().max(max);
const listItem = z.string().trim().min(1).max(80);

/** Every field optional so a draft can be saved half-done; submitting checks what's missing. */
export const tripBody = z
  .object({
    title: z.string().trim().min(3, 'Enter a trip name.').max(80),
    destination: shortText(80),
    days: z.number().int().min(1).max(30),
    nights: z.number().int().min(0).max(30).nullable(),
    pickupCity: shortText(40),
    pickupPoint: shortText(120),
    pickupTime: shortText(20),
    ageMin: z.number().int().min(1).max(99).nullable(),
    ageMax: z.number().int().min(1).max(99).nullable(),
    categories: z.array(z.enum(CATEGORY_IDS)).max(CATEGORY_IDS.length),
    difficulty: z.enum(['Easy', 'Moderate', 'Difficult']),
    itinerary: z.array(z.object({ title: shortText(80), body: shortText(1000) })).max(30),
    included: z.array(listItem).max(30),
    excluded: z.array(listItem).max(30),
  })
  .partial()
  .strict()
  .refine((t) => t.ageMin == null || t.ageMax == null || t.ageMin <= t.ageMax, {
    message: 'The lowest age must be below the highest.',
    path: ['ageMax'],
  });

export const newTripBody = tripBody.and(z.object({ title: z.string().trim().min(3, 'Enter a trip name.').max(80) }));

const departureFields = {
  start: isoDate.refine((v) => v > todayIso(), 'The start date must be in the future.'),
  capacity: z.number().int().min(1, 'At least 1 seat.').max(100),
  price: z.number().int().min(100, 'Enter the price per person.').max(500000),
  minGroup: z.number().int().min(1).max(100).nullable(),
  bookingsCloseDays: z.number().int().min(0).max(14),
  published: z.boolean(),
};

export const departureBody = z
  .object(departureFields)
  .partial({ minGroup: true, bookingsCloseDays: true, published: true })
  .strict()
  .refine((d) => d.minGroup == null || d.minGroup <= d.capacity, {
    message: 'The minimum group can’t be more than the seats.',
    path: ['minGroup'],
  });

export const departureUpdateBody = z.object(departureFields).partial().strict();

export const leaderBody = z
  .object({
    leaderName: z.string().trim().min(2).max(80).nullable(),
    leaderPhone: phone.nullable(),
    groupChatUrl: z
      .url()
      .refine((u) => u.startsWith('https://chat.whatsapp.com/'), 'Use a WhatsApp group invite link (https://chat.whatsapp.com/…).')
      .nullable(),
  })
  .partial()
  .strict();

export const refundRulesBody = z.object({
  /** null returns the trip to the standard Compass rules. */
  rules: z
    .object({
      refundable: z.boolean(),
      tiers: z.array(z.object({ daysBefore: z.number().int(), percent: z.number().int() })).max(4),
    })
    .nullable(),
});

export const photoOrderBody = z.object({ ids: z.array(z.uuid()).min(1).max(10) });

export const departuresQuery = z.object({ when: z.enum(['upcoming', 'past']).default('upcoming') });

export const payoutPreviewQuery = z.object({ price: z.coerce.number().int().min(0).max(500000) });

/* ───────────────────────────── Organiser application ───────────────────────────── */

export const documentKindBody = z.object({ kind: z.enum(ORGANISER_DOCUMENT_KINDS, { error: 'Choose which document this is.' }) });

/* ───────────────────────────── Cancellation and help ───────────────────────────── */

export const cancellationRequestBody = z.object({
  reason: z.string().trim().max(500).optional().transform((v) => v || undefined),
});

export const supportTicketBody = z.object({
  topic: z.enum(SUPPORT_TOPICS),
  subject: z.string().trim().min(3, 'Add a short subject.').max(100),
  message: z.string().trim().min(5, 'Tell us a little more.').max(2000),
  bookingId: z.string().trim().max(20).optional().transform((v) => v || undefined),
});

export const supportReplyBody = z.object({ body: z.string().trim().min(1, 'Write a message.').max(2000) });

/* ───────────────────────────── Admin ───────────────────────────── */

/** A reason shown to the organiser or traveller when something is rejected. */
export const rejectBody = z.object({ note: z.string().trim().min(5, 'Say why, so they know what to fix.').max(1000) });

export const approveCancellationBody = z.object({
  refundAmount: z.number().int().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(1000).optional().transform((v) => v || undefined),
});

export const customCancellationBody = z.object({ customCancellation: z.boolean() });

export const adminOrganisersQuery = z.object({ status: z.enum(['draft', 'submitted', 'approved', 'rejected']).optional() });
export const adminTripsQuery = z.object({ status: z.enum(['in_review', 'published', 'draft']).default('in_review') });
export const adminCancellationsQuery = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']).optional() });
export const adminTicketsQuery = z.object({ status: z.enum(['open', 'answered', 'closed']).optional() });
