/**
 * An organiser's application to sell on Compass. They add business documents, submit, and a
 * Compass admin approves or rejects (with a note). Trips can be built meanwhile, but none goes
 * live until the application is approved.
 */
import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import type { AppContext } from '../context.ts';
import { organiserDocuments, organisers, type OrganiserDocumentKind } from '../db/schema.ts';
import { clock } from '../lib/clock.ts';
import { ApiError, badRequest, conflict, notFound } from '../lib/errors.ts';
import { privatePath, removePrivate, savePrivate, sniffDocument } from '../lib/private-files.ts';

/** What Compass asks for. Required ones must be there before the application can be submitted. */
export const DOCUMENT_REQUIREMENTS: { kind: OrganiserDocumentKind; title: string; hint: string; required: boolean }[] = [
  {
    kind: 'pan',
    title: 'PAN card',
    hint: "The business's PAN, or the owner's for a proprietorship.",
    required: true,
  },
  {
    kind: 'business_proof',
    title: 'Proof of business',
    hint: 'GST certificate, Udyam registration, or shop and establishment licence.',
    required: true,
  },
  {
    kind: 'bank_proof',
    title: 'Bank account proof',
    hint: 'A cancelled cheque or a bank statement in the business name. Payouts go to this account.',
    required: true,
  },
  {
    kind: 'tourism_registration',
    title: 'Tourism registration',
    hint: 'State tourism or adventure tour operator registration, if you have one.',
    required: false,
  },
];

/** At most this many files per document kind (e.g. front and back of a card). */
export const MAX_FILES_PER_KIND = 3;

type OrganiserRow = typeof organisers.$inferSelect;
type DocumentRow = typeof organiserDocuments.$inferSelect;

export function toDocumentDto(d: DocumentRow) {
  return {
    id: d.id,
    kind: d.kind,
    fileName: d.fileName,
    mimeType: d.mimeType,
    size: d.size,
    uploadedAt: d.createdAt.toISOString(),
  };
}

export function applicationSummary(o: OrganiserRow) {
  return {
    status: o.applicationStatus,
    submittedAt: o.applicationSubmittedAt?.toISOString(),
    reviewedAt: o.applicationReviewedAt?.toISOString(),
    /** Why it was rejected. */
    note: o.applicationNote ?? undefined,
  };
}

async function organiserRow(ctx: AppContext, organiserId: string) {
  const [org] = await ctx.db.select().from(organisers).where(eq(organisers.id, organiserId)).limit(1);
  if (!org) throw notFound('That organiser');
  return org;
}

export async function listDocuments(ctx: AppContext, organiserId: string) {
  return ctx.db
    .select()
    .from(organiserDocuments)
    .where(eq(organiserDocuments.organiserId, organiserId))
    .orderBy(asc(organiserDocuments.createdAt));
}

/** Kinds of required document that have no file yet. */
export function missingDocuments(docs: { kind: OrganiserDocumentKind }[]) {
  const have = new Set(docs.map((d) => d.kind));
  return DOCUMENT_REQUIREMENTS.filter((r) => r.required && !have.has(r.kind)).map((r) => r.kind);
}

export async function getApplication(ctx: AppContext, organiserId: string) {
  const [org, docs] = await Promise.all([organiserRow(ctx, organiserId), listDocuments(ctx, organiserId)]);
  return {
    application: {
      ...applicationSummary(org),
      requirements: DOCUMENT_REQUIREMENTS,
      documents: docs.map(toDocumentDto),
      missing: missingDocuments(docs),
    },
  };
}

function assertEditable(org: OrganiserRow) {
  if (org.applicationStatus === 'submitted') {
    throw conflict('application_in_review', 'Your application is being reviewed, so documents can’t change right now.');
  }
  if (org.applicationStatus === 'approved') {
    throw conflict('application_approved', 'Your application is approved. Contact Compass to update your documents.');
  }
}

export async function addDocument(
  ctx: AppContext,
  organiserId: string,
  kind: OrganiserDocumentKind,
  file: { buffer: Buffer; originalname: string } | undefined,
) {
  if (!file) throw badRequest('Choose a file to upload.');
  const org = await organiserRow(ctx, organiserId);
  assertEditable(org);
  const type = sniffDocument(file.buffer);
  if (!type) throw badRequest('Upload a PDF, JPG or PNG file.');
  const existing = (await listDocuments(ctx, organiserId)).filter((d) => d.kind === kind);
  if (existing.length >= MAX_FILES_PER_KIND) {
    throw badRequest(`You can add up to ${MAX_FILES_PER_KIND} files for each document. Remove one first.`);
  }
  const id = randomUUID();
  const path = `organiser-docs/${organiserId}/${id}.${type.ext}`;
  await savePrivate(ctx, path, file.buffer);
  await ctx.db.insert(organiserDocuments).values({
    id,
    organiserId,
    kind,
    path,
    // Keep a readable name, without folders or odd characters.
    fileName: file.originalname.replace(/^.*[\\/]/, '').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120) || `document.${type.ext}`,
    mimeType: type.mimeType,
    size: file.buffer.length,
  });
  return getApplication(ctx, organiserId);
}

export async function removeDocument(ctx: AppContext, organiserId: string, documentId: string) {
  const org = await organiserRow(ctx, organiserId);
  assertEditable(org);
  const doc = await documentRow(ctx, documentId);
  if (doc.organiserId !== organiserId) throw notFound('That document');
  await ctx.db.delete(organiserDocuments).where(eq(organiserDocuments.id, documentId));
  await removePrivate(ctx, doc.path);
  return getApplication(ctx, organiserId);
}

export async function submitApplication(ctx: AppContext, organiserId: string) {
  const org = await organiserRow(ctx, organiserId);
  if (org.applicationStatus === 'submitted' || org.applicationStatus === 'approved') return getApplication(ctx, organiserId);
  const missing = missingDocuments(await listDocuments(ctx, organiserId));
  if (missing.length > 0) {
    const names = DOCUMENT_REQUIREMENTS.filter((r) => missing.includes(r.kind)).map((r) => r.title.toLowerCase());
    throw new ApiError(400, 'documents_missing', `Before submitting, add: ${names.join(', ')}.`, { missing });
  }
  await ctx.db
    .update(organisers)
    .set({ applicationStatus: 'submitted', applicationSubmittedAt: clock.now(), applicationNote: null })
    .where(eq(organisers.id, organiserId));
  return getApplication(ctx, organiserId);
}

async function documentRow(ctx: AppContext, documentId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) throw notFound('That document');
  const [doc] = await ctx.db.select().from(organiserDocuments).where(eq(organiserDocuments.id, documentId)).limit(1);
  if (!doc) throw notFound('That document');
  return doc;
}

/**
 * A document's file on disk, for streaming. Pass `organiserId` to check it belongs to that
 * organiser; admins pass null.
 */
export async function documentFile(ctx: AppContext, documentId: string, organiserId: string | null) {
  const doc = await documentRow(ctx, documentId);
  if (organiserId !== null && doc.organiserId !== organiserId) throw notFound('That document');
  return { file: privatePath(ctx, doc.path), fileName: doc.fileName, mimeType: doc.mimeType };
}

/** Admin: approve an organiser's application. They can then put trips live. */
export async function approveApplication(ctx: AppContext, organiserId: string) {
  const org = await organiserRow(ctx, organiserId);
  if (org.applicationStatus !== 'submitted') {
    throw conflict('not_submitted', 'Only a submitted application can be approved.');
  }
  await ctx.db
    .update(organisers)
    .set({ applicationStatus: 'approved', applicationReviewedAt: clock.now(), applicationNote: null, verified: true })
    .where(eq(organisers.id, organiserId));
}

/** Admin: send the application back with a note; the organiser fixes it and submits again. */
export async function rejectApplication(ctx: AppContext, organiserId: string, note: string) {
  const org = await organiserRow(ctx, organiserId);
  if (org.applicationStatus !== 'submitted') {
    throw conflict('not_submitted', 'Only a submitted application can be rejected.');
  }
  await ctx.db
    .update(organisers)
    .set({ applicationStatus: 'rejected', applicationReviewedAt: clock.now(), applicationNote: note, verified: false })
    .where(eq(organisers.id, organiserId));
}
