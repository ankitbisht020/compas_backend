import { Router, type RequestHandler } from 'express';
import type { AppContext } from '../context.ts';
import { getCompany, getLegalDocument, listFaqs, listLegalDocuments } from '../services/content.ts';

/** Changes rarely, so the app and proxies may reuse an answer for a few minutes. */
const cacheable: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  next();
};

/** Public: company details, policies and help questions. */
export function contentRoutes(ctx: AppContext) {
  const router = Router();

  router.get('/company', cacheable, async (_req, res) => {
    res.json({ company: await getCompany(ctx) });
  });

  /** ?audience=organiser lists the partner portal's documents; travellers' by default. */
  router.get('/legal', cacheable, async (req, res) => {
    const audience = req.query.audience === 'organiser' ? 'organiser' : 'traveller';
    res.json({ documents: await listLegalDocuments(ctx, audience) });
  });

  router.get('/legal/:slug', cacheable, async (req, res) => {
    res.json({ document: await getLegalDocument(ctx, String(req.params.slug)) });
  });

  router.get('/faqs', cacheable, async (_req, res) => {
    res.json({ groups: await listFaqs(ctx) });
  });

  return router;
}
