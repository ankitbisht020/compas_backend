/**
 * The Compass admin panel: organiser applications, trips waiting for review, cancellation
 * requests and help requests. Every route is behind requireAdmin.
 */
import { and, asc, count, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import {
  bookings,
  cancellationRequests,
  departures,
  organiserDocuments,
  organiserMembers,
  organisers,
  supportTickets,
  trips,
  users,
} from '../db/schema.ts';
import { addDaysIso } from '../domain/pricing.ts';
import { notFound } from '../lib/errors.ts';
import { toCancellationRequestDto } from './bookings.ts';
import { applicationSummary, DOCUMENT_REQUIREMENTS, listDocuments, missingDocuments, toDocumentDto } from './partner-application.ts';
import { getPartnerTrip } from './partner-trips.ts';
import { lastMessages, toTicketDto } from './support.ts';

/** What is waiting for the team, for the panel's home page and menu badges. */
export async function adminSummary(ctx: AppContext) {
  const [[apps], [tripsInReview], [refunds], [help]] = await Promise.all([
    ctx.db.select({ n: count() }).from(organisers).where(eq(organisers.applicationStatus, 'submitted')),
    ctx.db.select({ n: count() }).from(trips).where(eq(trips.status, 'in_review')),
    ctx.db.select({ n: count() }).from(cancellationRequests).where(eq(cancellationRequests.status, 'pending')),
    ctx.db.select({ n: count() }).from(supportTickets).where(eq(supportTickets.status, 'open')),
  ]);
  return {
    applications: apps?.n ?? 0,
    tripsInReview: tripsInReview?.n ?? 0,
    cancellations: refunds?.n ?? 0,
    openHelp: help?.n ?? 0,
  };
}

/* ───────────────────────────── Organisers ───────────────────────────── */

type ApplicationStatus = (typeof organisers.$inferSelect)['applicationStatus'];

async function owners(ctx: AppContext, organiserIds: string[]) {
  if (organiserIds.length === 0) return new Map<string, { name?: string; phone: string }>();
  const rows = await ctx.db
    .select({ organiserId: organiserMembers.organiserId, name: users.name, phone: users.phone })
    .from(organiserMembers)
    .innerJoin(users, eq(users.id, organiserMembers.userId))
    .where(and(inArray(organiserMembers.organiserId, organiserIds), eq(organiserMembers.role, 'owner')));
  return new Map(rows.map((r) => [r.organiserId, { name: r.name ?? undefined, phone: r.phone }]));
}

export async function adminOrganisers(ctx: AppContext, status?: ApplicationStatus) {
  const rows = await ctx.db
    .select()
    .from(organisers)
    .where(status ? eq(organisers.applicationStatus, status) : undefined)
    .orderBy(desc(organisers.applicationSubmittedAt), asc(organisers.name));
  const ids = rows.map((o) => o.id);
  const [ownerById, docRows] = await Promise.all([
    owners(ctx, ids),
    ids.length ? ctx.db.select({ organiserId: organiserDocuments.organiserId }).from(organiserDocuments).where(inArray(organiserDocuments.organiserId, ids)) : [],
  ]);
  return rows.map((o) => ({
    id: o.id,
    name: o.name,
    businessType: o.businessType ?? undefined,
    basedIn: o.basedIn ?? undefined,
    owner: ownerById.get(o.id),
    documents: docRows.filter((d) => d.organiserId === o.id).length,
    joinedAt: o.createdAt.toISOString(),
    application: applicationSummary(o),
  }));
}

export async function adminOrganiser(ctx: AppContext, id: string) {
  const [org] = await ctx.db.select().from(organisers).where(eq(organisers.id, id)).limit(1);
  if (!org) throw notFound('That organiser');
  const [ownerById, docs, tripRows] = await Promise.all([
    owners(ctx, [id]),
    listDocuments(ctx, id),
    ctx.db
      .select({ id: trips.id, title: trips.title, status: trips.status })
      .from(trips)
      .where(eq(trips.organiserId, id))
      .orderBy(asc(trips.title)),
  ]);
  return {
    organiser: {
      id: org.id,
      name: org.name,
      businessType: org.businessType ?? undefined,
      basedIn: org.basedIn ?? undefined,
      instagram: org.instagram ?? undefined,
      tripsPerMonth: org.tripsPerMonth ?? undefined,
      about: org.about ?? undefined,
      owner: ownerById.get(id),
      joinedAt: org.createdAt.toISOString(),
      customCancellation: org.customCancellation,
      commissionFreeUntil: org.commissionFreeUntil ?? undefined,
      application: applicationSummary(org),
      requirements: DOCUMENT_REQUIREMENTS,
      documents: docs.map(toDocumentDto),
      missing: missingDocuments(docs),
      trips: tripRows,
    },
  };
}

export async function setCustomCancellation(ctx: AppContext, id: string, on: boolean) {
  const [row] = await ctx.db.update(organisers).set({ customCancellation: on }).where(eq(organisers.id, id)).returning({ id: organisers.id });
  if (!row) throw notFound('That organiser');
  // Turning it off puts their trips back on the standard rules; existing bookings keep theirs.
  if (!on) await ctx.db.update(trips).set({ refundRules: null }).where(eq(trips.organiserId, id));
  return adminOrganiser(ctx, id);
}

/* ───────────────────────────── Trips ───────────────────────────── */

export async function adminTrips(ctx: AppContext, status: (typeof trips.$inferSelect)['status']) {
  const rows = await ctx.db
    .select({ trip: trips, organiser: organisers })
    .from(trips)
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .where(eq(trips.status, status))
    .orderBy(asc(trips.submittedAt), asc(trips.title));
  return rows.map(({ trip, organiser }) => ({
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    days: trip.days,
    price: trip.price,
    status: trip.status,
    submittedAt: trip.submittedAt?.toISOString(),
    organiser: { id: organiser.id, name: organiser.name },
  }));
}

/** A trip as its organiser sees it in the editor, plus who the organiser is. */
export async function adminTrip(ctx: AppContext, id: string) {
  const [row] = await ctx.db
    .select({ organiserId: trips.organiserId, organiserName: organisers.name })
    .from(trips)
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .where(eq(trips.id, id))
    .limit(1);
  if (!row) throw notFound('That trip');
  return { ...(await getPartnerTrip(ctx, row.organiserId, id)), organiser: { id: row.organiserId, name: row.organiserName } };
}

/* ───────────────────────────── Cancellation requests ───────────────────────────── */

export async function adminCancellations(ctx: AppContext, status?: (typeof cancellationRequests.$inferSelect)['status']) {
  const where: SQL | undefined = status ? eq(cancellationRequests.status, status) : undefined;
  const rows = await ctx.db
    .select({ request: cancellationRequests, booking: bookings, departure: departures, trip: trips, organiser: organisers, user: users })
    .from(cancellationRequests)
    .innerJoin(bookings, eq(bookings.id, cancellationRequests.bookingId))
    .innerJoin(departures, eq(departures.id, bookings.departureId))
    .innerJoin(trips, eq(trips.id, bookings.tripId))
    .innerJoin(organisers, eq(organisers.id, trips.organiserId))
    .innerJoin(users, eq(users.id, cancellationRequests.userId))
    .where(where)
    .orderBy(status === 'pending' ? asc(cancellationRequests.createdAt) : desc(cancellationRequests.createdAt))
    .limit(200);
  return rows.map(({ request, booking, departure, trip, organiser, user }) => ({
    ...toCancellationRequestDto(request),
    booking: { id: booking.id, seats: booking.seats, total: booking.total, status: booking.status },
    trip: { id: trip.id, title: trip.title },
    departure: { id: departure.id, start: departure.startDate, end: addDaysIso(departure.startDate, trip.days - 1) },
    organiser: { id: organiser.id, name: organiser.name },
    traveller: { name: user.name ?? undefined, phone: user.phone },
  }));
}

/* ───────────────────────────── Help requests ───────────────────────────── */

export async function adminTickets(ctx: AppContext, status?: (typeof supportTickets.$inferSelect)['status']) {
  const rows = await ctx.db
    .select({ ticket: supportTickets, name: users.name, phone: users.phone })
    .from(supportTickets)
    .innerJoin(users, eq(users.id, supportTickets.userId))
    .where(status ? eq(supportTickets.status, status) : undefined)
    .orderBy(desc(supportTickets.updatedAt))
    .limit(200);
  const last = await lastMessages(ctx.db, rows.map((r) => r.ticket.id));
  return rows.map((r) => ({ ...toTicketDto(r.ticket, last.get(r.ticket.id)), user: { name: r.name ?? undefined, phone: r.phone } }));
}
