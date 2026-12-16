import { Router } from 'express';
import type { AppContext } from '../context.ts';
import { requireAdmin } from '../lib/admin.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import {
  adminCancellationsQuery,
  adminOrganisersQuery,
  adminTicketsQuery,
  adminTripsQuery,
  approveCancellationBody,
  customCancellationBody,
  rejectBody,
  supportReplyBody,
} from '../lib/validation.ts';
import {
  adminCancellations,
  adminOrganiser,
  adminOrganisers,
  adminSummary,
  adminTickets,
  adminTrip,
  adminTrips,
  setCustomCancellation,
} from '../services/admin.ts';
import { approveCancellation, rejectCancellation } from '../services/bookings.ts';
import { approveApplication, documentFile, rejectApplication } from '../services/partner-application.ts';
import { approveTrip, rejectTrip } from '../services/partner-trips.ts';
import { adminTicket, closeTicket, staffReply } from '../services/support.ts';
import { sendDocument } from './partner.ts';

/** The Compass admin panel. Only users with the admin role (set with the admin CLI) get in. */
export function adminRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth(ctx), requireAdmin(ctx));

  router.get('/summary', async (_req, res) => {
    res.json(await adminSummary(ctx));
  });

  /* Organiser applications */
  router.get('/organisers', async (req, res) => {
    const { status } = adminOrganisersQuery.parse(req.query);
    res.json({ organisers: await adminOrganisers(ctx, status) });
  });
  router.get('/organisers/:id', async (req, res) => {
    res.json(await adminOrganiser(ctx, req.params.id));
  });
  router.post('/organisers/:id/approve', async (req, res) => {
    await approveApplication(ctx, req.params.id);
    res.json(await adminOrganiser(ctx, req.params.id));
  });
  router.post('/organisers/:id/reject', async (req, res) => {
    await rejectApplication(ctx, req.params.id, rejectBody.parse(req.body).note);
    res.json(await adminOrganiser(ctx, req.params.id));
  });
  router.patch('/organisers/:id', async (req, res) => {
    const { customCancellation } = customCancellationBody.parse(req.body);
    res.json(await setCustomCancellation(ctx, req.params.id, customCancellation));
  });
  router.get('/documents/:id/file', async (req, res) => {
    sendDocument(res, await documentFile(ctx, req.params.id, null));
  });

  /* Trips */
  router.get('/trips', async (req, res) => {
    const { status } = adminTripsQuery.parse(req.query);
    res.json({ trips: await adminTrips(ctx, status) });
  });
  router.get('/trips/:id', async (req, res) => {
    res.json(await adminTrip(ctx, req.params.id));
  });
  router.post('/trips/:id/approve', async (req, res) => {
    await approveTrip(ctx, req.params.id);
    res.json(await adminTrip(ctx, req.params.id));
  });
  router.post('/trips/:id/reject', async (req, res) => {
    await rejectTrip(ctx, req.params.id, rejectBody.parse(req.body).note);
    res.json(await adminTrip(ctx, req.params.id));
  });

  /* Cancellation requests */
  router.get('/cancellations', async (req, res) => {
    const { status } = adminCancellationsQuery.parse(req.query);
    res.json({ requests: await adminCancellations(ctx, status) });
  });
  router.post('/cancellations/:id/approve', async (req, res) => {
    await approveCancellation(ctx, currentUserId(res), requestId(req.params.id), approveCancellationBody.parse(req.body ?? {}));
    res.json({ ok: true });
  });
  router.post('/cancellations/:id/reject', async (req, res) => {
    await rejectCancellation(ctx, currentUserId(res), requestId(req.params.id), rejectBody.parse(req.body).note);
    res.json({ ok: true });
  });

  /* Help requests */
  router.get('/support', async (req, res) => {
    const { status } = adminTicketsQuery.parse(req.query);
    res.json({ tickets: await adminTickets(ctx, status) });
  });
  router.get('/support/:id', async (req, res) => {
    res.json({ ticket: await adminTicket(ctx, req.params.id) });
  });
  router.post('/support/:id/messages', async (req, res) => {
    const { body } = supportReplyBody.parse(req.body);
    res.status(201).json({ ticket: await staffReply(ctx, currentUserId(res), req.params.id, body) });
  });
  router.post('/support/:id/close', async (req, res) => {
    res.json({ ticket: await closeTicket(ctx, req.params.id) });
  });

  return router;
}

/** Request ids are UUIDs; anything else can't match. */
function requestId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id) ? id : '00000000-0000-0000-0000-000000000000';
}
