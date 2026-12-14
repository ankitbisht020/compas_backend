/**
 * Company details, policies and help questions, read from the database. Text may contain
 * placeholders such as {{depositPercent}}; they are filled in here from the pricing rules and
 * the company record, so a policy can never quote a refund rate the system doesn't apply.
 */
import { and, asc, desc, eq, lte } from 'drizzle-orm';
import { z } from 'zod';
import type { AppContext } from '../context.ts';
import type { CompanyDetails } from '../db/content-data.ts';
import { faqs, legalDocuments, settings, type LegalBlock, type LegalSection } from '../db/schema.ts';
import {
  BALANCE_DAYS_BEFORE,
  DEPOSIT_RATE,
  GST_RATE,
  HOLD_SECONDS,
  quote,
  REFUND_SCHEDULE,
  refundAmount,
} from '../domain/pricing.ts';
import {
  COMMISSION_RATE,
  GATEWAY_RATE,
  GST_ON_FEES_RATE,
  LAUNCH_OFFER_MONTHS,
  PAYOUT_AFTER_DAYS,
  PAYOUT_BEFORE_DAYS,
  PAYOUT_BEFORE_SHARE,
  TCS_RATE,
  TDS_RATE,
} from '../domain/fees.ts';
import { todayIso } from '../lib/clock.ts';
import { notFound } from '../lib/errors.ts';

export const COMPANY_KEY = 'company';

export const companySchema = z.object({
  brand: z.string().min(1),
  legalName: z.string().min(1),
  supportEmail: z.email(),
  grievanceOfficer: z.string().min(1),
  grievanceEmail: z.email(),
  whatsapp: z
    .string()
    .regex(/^\d{10,15}$/)
    .nullable(),
}) satisfies z.ZodType<CompanyDetails>;

export async function getCompany(ctx: AppContext): Promise<CompanyDetails> {
  const [row] = await ctx.db.select().from(settings).where(eq(settings.key, COMPANY_KEY));
  // Written on startup by seedContent, so missing means the database wasn't set up.
  if (!row) throw new Error('No company details in the settings table.');
  return companySchema.parse(row.value);
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const pct = (rate: number) => `${Math.round(rate * 100)}%`;
/** For rates below 1%: 0.005 → "0.5%". */
const finePct = (rate: number) => `${Number((rate * 100).toFixed(2))}%`;

/** Every placeholder the text may use, with its current value. */
export function templateValues(company: CompanyDetails): Record<string, string> {
  const [t1, t2, t3] = REFUND_SCHEDULE;
  // Worked example in the refund policy: 2 seats at ₹7,999 with the deposit paid.
  const example = quote(7999, 2, 'deposit');
  return {
    brand: company.brand,
    legalName: company.legalName,
    supportEmail: company.supportEmail,
    grievanceOfficer: company.grievanceOfficer,
    grievanceEmail: company.grievanceEmail,
    holdMinutes: String(HOLD_SECONDS / 60),
    depositPercent: pct(DEPOSIT_RATE),
    gstPercent: pct(GST_RATE),
    balanceDays: String(BALANCE_DAYS_BEFORE),
    refund1Percent: `${t1.percent}%`,
    refund1Days: String(t1.daysBefore),
    refund2Percent: `${t2.percent}%`,
    refund2Days: String(t2.daysBefore),
    refund2DaysTo: String(t1.daysBefore - 1),
    refund3Percent: `${t3.percent}%`,
    refund3Days: String(t3.daysBefore),
    refund3DaysTo: String(t2.daysBefore - 1),
    noRefundDays: String(t3.daysBefore - 1),
    examplePrice: inr(7999),
    exampleDeposit: inr(example.payNow),
    exampleRefund: inr(refundAmount(example.payNow, t2.percent)),
    // Organiser fees and payouts (domain/fees.ts).
    commissionPercent: pct(COMMISSION_RATE),
    gstOnFeesPercent: pct(GST_ON_FEES_RATE),
    gatewayPercent: pct(GATEWAY_RATE),
    tcsPercent: finePct(TCS_RATE),
    tdsPercent: finePct(TDS_RATE),
    launchOfferMonths: String(LAUNCH_OFFER_MONTHS),
    payoutBeforePercent: pct(PAYOUT_BEFORE_SHARE),
    payoutAfterPercent: pct(1 - PAYOUT_BEFORE_SHARE),
    payoutBeforeDays: String(PAYOUT_BEFORE_DAYS),
    payoutAfterDays: String(PAYOUT_AFTER_DAYS),
  };
}

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

/** Fills in {{name}} placeholders; unknown names are left as they are so a typo is visible. */
export function fillTemplate(text: string, values: Record<string, string>) {
  return text.replace(PLACEHOLDER, (match, name: string) => values[name] ?? match);
}

/** Placeholder names used in `text` that have no value. */
export function unknownPlaceholders(text: string, values: Record<string, string>) {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!).filter((name) => !(name in values));
}

const fillBlock = (block: LegalBlock, values: Record<string, string>): LegalBlock =>
  typeof block === 'string' ? fillTemplate(block, values) : block.map((item) => fillTemplate(item, values));

const fillSections = (sections: LegalSection[], values: Record<string, string>) =>
  sections.map((s) => ({ heading: fillTemplate(s.heading, values), blocks: s.blocks.map((b) => fillBlock(b, values)) }));

export type LegalAudience = (typeof legalDocuments.$inferSelect)['audience'];

/** The version of each policy in force today, in display order. */
async function currentDocuments(ctx: AppContext, audience: LegalAudience) {
  const rows = await ctx.db
    .select()
    .from(legalDocuments)
    .where(and(eq(legalDocuments.audience, audience), lte(legalDocuments.effectiveFrom, todayIso())))
    .orderBy(asc(legalDocuments.slug), desc(legalDocuments.version));
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!latest.has(row.slug)) latest.set(row.slug, row);
  return [...latest.values()].sort((a, b) => a.position - b.position);
}

type LegalRow = Awaited<ReturnType<typeof currentDocuments>>[number];

function toLegalSummary(row: LegalRow, values: Record<string, string>) {
  return {
    slug: row.slug,
    title: fillTemplate(row.title, values),
    summary: fillTemplate(row.summary, values),
    version: row.version,
    effectiveFrom: row.effectiveFrom,
  };
}

/** Policies in force for travellers (the app) or organisers (the partner portal). */
export async function listLegalDocuments(ctx: AppContext, audience: LegalAudience = 'traveller') {
  const values = templateValues(await getCompany(ctx));
  return (await currentDocuments(ctx, audience)).map((row) => toLegalSummary(row, values));
}

export async function getLegalDocument(ctx: AppContext, slug: string) {
  const [row] = await ctx.db
    .select()
    .from(legalDocuments)
    .where(and(eq(legalDocuments.slug, slug), lte(legalDocuments.effectiveFrom, todayIso())))
    .orderBy(desc(legalDocuments.version))
    .limit(1);
  if (!row) throw notFound('That policy');
  const values = templateValues(await getCompany(ctx));
  return { ...toLegalSummary(row, values), sections: fillSections(row.sections, values) };
}

/** Published help questions grouped by topic. */
export async function listFaqs(ctx: AppContext) {
  const values = templateValues(await getCompany(ctx));
  const rows = await ctx.db.select().from(faqs).where(eq(faqs.published, true)).orderBy(asc(faqs.position));
  const groups = new Map<string, { title: string; items: { id: string; q: string; a: string; policy?: string }[] }>();
  for (const row of rows) {
    const group = groups.get(row.topic) ?? { title: row.topic, items: [] };
    group.items.push({
      id: row.id,
      q: fillTemplate(row.question, values),
      a: fillTemplate(row.answer, values),
      ...(row.policy ? { policy: row.policy } : {}),
    });
    groups.set(row.topic, group);
  }
  return [...groups.values()];
}
