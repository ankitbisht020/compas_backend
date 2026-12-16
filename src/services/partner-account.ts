/** Organiser accounts: who's signed in to the portal and joining as a new organiser. */
import { eq, like, or } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { organiserMembers, organisers, users } from '../db/schema.ts';
import { addMonthsIso, LAUNCH_OFFER_MONTHS } from '../domain/fees.ts';
import { todayIso } from '../lib/clock.ts';
import { conflict, notFound } from '../lib/errors.ts';
import type { BUSINESS_TYPES, TRIPS_PER_MONTH } from '../lib/validation.ts';
import { applicationSummary } from './partner-application.ts';

type OrganiserRow = typeof organisers.$inferSelect;

export function toPartnerOrganiserDto(o: OrganiserRow) {
  return {
    id: o.id,
    name: o.name,
    initials: o.initials,
    verified: o.verified,
    basedIn: o.basedIn ?? undefined,
    about: o.about ?? undefined,
    businessType: o.businessType ?? undefined,
    instagram: o.instagram ?? undefined,
    tripsPerMonth: o.tripsPerMonth ?? undefined,
    /** Whether a Compass admin lets this organiser set refund rules per trip. */
    customCancellation: o.customCancellation,
    /** No commission on departures starting before this date. */
    commissionFreeUntil: o.commissionFreeUntil ?? undefined,
    /** Compass checks each organiser's business documents before their trips can go live. */
    application: applicationSummary(o),
  };
}

/** The signed-in person and, if they have one, their organiser. */
export async function getPartnerMe(ctx: AppContext, userId: string) {
  const [row] = await ctx.db
    .select({ user: users, member: organiserMembers, organiser: organisers })
    .from(users)
    .leftJoin(organiserMembers, eq(organiserMembers.userId, users.id))
    .leftJoin(organisers, eq(organisers.id, organiserMembers.organiserId))
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw notFound('That account');
  return {
    user: { id: row.user.id, name: row.user.name ?? undefined, phone: row.user.phone, role: row.user.role },
    organiser: row.organiser ? toPartnerOrganiserDto(row.organiser) : null,
    role: row.member?.role ?? null,
  };
}

/** "Parvati Trails" → "PT"; "Wanderers" → "WA". */
export function initialsOf(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '??').slice(0, 2);
  return letters.toUpperCase();
}

/** URL-friendly id from a name: "Parvati Trails!" → "parvati-trails". */
export function slugify(text: string) {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'organiser';
}

export async function signUpPartner(
  ctx: AppContext,
  userId: string,
  input: {
    name: string;
    businessName: string;
    businessType: (typeof BUSINESS_TYPES)[number];
    basedIn: string;
    instagram?: string;
    tripsPerMonth: (typeof TRIPS_PER_MONTH)[number];
  },
) {
  await ctx.db.transaction(async (tx) => {
    const [existing] = await tx.select().from(organiserMembers).where(eq(organiserMembers.userId, userId)).limit(1);
    if (existing) throw conflict('already_partner', 'This account already belongs to an organiser.');

    const base = slugify(input.businessName);
    const taken = new Set(
      (await tx.select({ id: organisers.id }).from(organisers).where(or(eq(organisers.id, base), like(organisers.id, `${base}-%`)))).map(
        (r) => r.id,
      ),
    );
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;

    const today = todayIso();
    await tx.insert(organisers).values({
      id,
      name: input.businessName,
      initials: initialsOf(input.businessName),
      since: Number(today.slice(0, 4)),
      basedIn: input.basedIn,
      businessType: input.businessType,
      instagram: input.instagram || null,
      tripsPerMonth: input.tripsPerMonth,
      commissionFreeUntil: addMonthsIso(today, LAUNCH_OFFER_MONTHS),
    });
    await tx.insert(organiserMembers).values({ organiserId: id, userId, role: 'owner' });
    const [me] = await tx.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    // An admin who also joins as an organiser stays an admin.
    await tx
      .update(users)
      .set({ name: input.name, role: me?.role === 'admin' ? 'admin' : 'organiser' })
      .where(eq(users.id, userId));
  });
  return getPartnerMe(ctx, userId);
}
