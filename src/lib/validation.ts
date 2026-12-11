import { z } from 'zod';
import { CATEGORY_IDS, GENDERS, PAYMENT_METHODS } from '../db/schema.ts';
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
