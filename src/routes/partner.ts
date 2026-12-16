import { Router, type RequestHandler } from 'express';
import type { AppContext } from '../context.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { currentOrganiserId, requirePartner } from '../lib/partner.ts';
import { documentUpload } from '../lib/private-files.ts';
import { imageUpload } from '../lib/uploads.ts';
import {
  departureBody,
  documentKindBody,
  departureUpdateBody,
  departuresQuery,
  leaderBody,
  newTripBody,
  partnerSignupBody,
  payoutPreviewQuery,
  photoOrderBody,
  refundRulesBody,
  tripBody,
} from '../lib/validation.ts';
import { getPartnerMe, signUpPartner } from '../services/partner-account.ts';
import { addDocument, documentFile, getApplication, removeDocument, submitApplication } from '../services/partner-application.ts';
import { getManifest, getOverview, listPartnerDepartures, manifestCsv, setDepartureLeader } from '../services/partner-departures.ts';
import {
  addDeparture,
  addTripPhotos,
  createTrip,
  deleteDeparture,
  getPartnerTrip,
  listPartnerTrips,
  MAX_PHOTOS_PER_TRIP,
  payoutPreview,
  removeTripPhoto,
  reorderTripPhotos,
  setRefundRules,
  submitTrip,
  updateDeparture,
  updateTrip,
} from '../services/partner-trips.ts';

/** Streams a private document so the browser shows it (PDFs and images open in a tab). Never cached. */
export function sendDocument(res: Parameters<RequestHandler>[1], doc: { file: string; fileName: string; mimeType: string }) {
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  // The private folder lives under .data, which `send` refuses by default; the path was built
  // and checked by privatePath, so dot folders in it are expected.
  res.sendFile(doc.file, { dotfiles: 'allow' }, (err) => {
    if (!err || res.headersSent) return;
    res.removeHeader('Content-Disposition');
    res.status(404).json({ error: { code: 'not_found', message: 'That file is no longer available.' } });
  });
}

/** Up to 10 photos of 10 MB each, kept in memory and re-encoded before anything is saved. */
const photoUpload = imageUpload('photos', MAX_PHOTOS_PER_TRIP);

/** The organiser portal. Everything needs sign-in; most of it needs an organiser. */
export function partnerRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth(ctx));

  router.get('/me', async (_req, res) => {
    res.json(await getPartnerMe(ctx, currentUserId(res)));
  });

  router.post('/signup', async (req, res) => {
    const { acceptTerms: _accepted, ...input } = partnerSignupBody.parse(req.body);
    res.status(201).json(await signUpPartner(ctx, currentUserId(res), input));
  });

  router.use(requirePartner(ctx));
  const org = (res: Parameters<RequestHandler>[1]) => currentOrganiserId(res);

  /* Application: business documents, checked by Compass before trips go live */
  router.get('/application', async (_req, res) => {
    res.json(await getApplication(ctx, org(res)));
  });
  router.post('/application/documents', documentUpload(), async (req, res) => {
    const { kind } = documentKindBody.parse(req.body);
    res.status(201).json(await addDocument(ctx, org(res), kind, req.file));
  });
  router.delete('/application/documents/:id', async (req, res) => {
    res.json(await removeDocument(ctx, org(res), req.params.id));
  });
  router.get('/application/documents/:id/file', async (req, res) => {
    sendDocument(res, await documentFile(ctx, req.params.id, org(res)));
  });
  router.post('/application/submit', async (_req, res) => {
    res.json(await submitApplication(ctx, org(res)));
  });

  router.get('/overview', async (_req, res) => {
    res.json(await getOverview(ctx, org(res)));
  });

  router.get('/payout-preview', async (req, res) => {
    const { price } = payoutPreviewQuery.parse(req.query);
    res.json({ payout: await payoutPreview(ctx, org(res), price) });
  });

  /* Trips */
  router.get('/trips', async (_req, res) => {
    res.json(await listPartnerTrips(ctx, org(res)));
  });
  router.post('/trips', async (req, res) => {
    res.status(201).json(await createTrip(ctx, org(res), newTripBody.parse(req.body)));
  });
  router.get('/trips/:id', async (req, res) => {
    res.json(await getPartnerTrip(ctx, org(res), req.params.id));
  });
  router.patch('/trips/:id', async (req, res) => {
    res.json(await updateTrip(ctx, org(res), req.params.id, tripBody.parse(req.body)));
  });
  router.post('/trips/:id/submit', async (req, res) => {
    res.json(await submitTrip(ctx, org(res), req.params.id));
  });
  router.put('/trips/:id/cancellation', async (req, res) => {
    const { rules } = refundRulesBody.parse(req.body);
    res.json(await setRefundRules(ctx, org(res), req.params.id, rules));
  });

  /* Photos */
  router.post('/trips/:id/photos', photoUpload, async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    res.status(201).json(await addTripPhotos(ctx, org(res), String(req.params.id), files));
  });
  router.put('/trips/:id/photos', async (req, res) => {
    res.json(await reorderTripPhotos(ctx, org(res), req.params.id, photoOrderBody.parse(req.body).ids));
  });
  router.delete('/trips/:id/photos/:photoId', async (req, res) => {
    res.json(await removeTripPhoto(ctx, org(res), req.params.id, req.params.photoId));
  });

  /* Departures */
  router.post('/trips/:id/departures', async (req, res) => {
    res.status(201).json(await addDeparture(ctx, org(res), req.params.id, departureBody.parse(req.body)));
  });
  router.get('/departures', async (req, res) => {
    const { when } = departuresQuery.parse(req.query);
    res.json({ departures: await listPartnerDepartures(ctx, org(res), when) });
  });
  router.get('/departures/:id', async (req, res) => {
    res.json(await getManifest(ctx, org(res), req.params.id));
  });
  router.get('/departures/:id/travellers.csv', async (req, res) => {
    const csv = await manifestCsv(ctx, org(res), req.params.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv.body);
  });
  router.patch('/departures/:id', async (req, res) => {
    res.json(await updateDeparture(ctx, org(res), req.params.id, departureUpdateBody.parse(req.body)));
  });
  router.delete('/departures/:id', async (req, res) => {
    res.json(await deleteDeparture(ctx, org(res), req.params.id));
  });
  router.patch('/departures/:id/leader', async (req, res) => {
    res.json(await setDepartureLeader(ctx, org(res), req.params.id, leaderBody.parse(req.body)));
  });

  return router;
}
