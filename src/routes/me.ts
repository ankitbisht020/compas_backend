import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import { imageUpload } from '../lib/uploads.ts';
import { profileBody, requestBody, supportReplyBody, supportTicketBody, travellerBody } from '../lib/validation.ts';
import { listMyBookings } from '../services/bookings.ts';
import { createRequest, listMyRequests } from '../services/requests.ts';
import { createTicket, getMyTicket, listMyTickets, replyToMyTicket } from '../services/support.ts';
import { addSavedTraveller, listSavedTravellers, removeSavedTraveller, updateSavedTraveller } from '../services/travellers.ts';
import {
  deleteAccount,
  getUser,
  removeAvatar,
  saveTrip,
  savedTripIds,
  setAvatar,
  toUserDto,
  unsaveTrip,
  updateProfile,
} from '../services/users.ts';

export function meRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth(ctx));

  /** Everything the app needs after sign-in, in one call. */
  router.get('/', async (_req, res) => {
    const userId = currentUserId(res);
    const [user, saved, bookings, requests, travellers] = await Promise.all([
      getUser(ctx, userId),
      savedTripIds(ctx, userId),
      listMyBookings(ctx, userId),
      listMyRequests(ctx, userId),
      listSavedTravellers(ctx, userId),
    ]);
    res.json({ user: toUserDto(ctx, user), saved, bookings, requests, travellers });
  });

  router.patch('/', async (req, res) => {
    const update = profileBody.parse(req.body);
    res.json({ user: await updateProfile(ctx, currentUserId(res), update) });
  });

  /** Profile picture: multipart field "photo", JPG/PNG/WebP up to 10 MB. */
  router.put('/avatar', imageUpload('photo', 1), async (req, res) => {
    if (!req.file) throw badRequest('Choose a JPG, PNG or WebP photo.');
    res.json({ user: await setAvatar(ctx, currentUserId(res), req.file.buffer) });
  });

  router.delete('/avatar', async (_req, res) => {
    res.json({ user: await removeAvatar(ctx, currentUserId(res)) });
  });

  router.delete('/', async (_req, res) => {
    await deleteAccount(ctx, currentUserId(res));
    res.status(204).end();
  });

  router.get('/saved', async (_req, res) => {
    res.json({ saved: await savedTripIds(ctx, currentUserId(res)) });
  });

  router.put('/saved/:tripId', async (req, res) => {
    await saveTrip(ctx, currentUserId(res), req.params.tripId);
    res.status(204).end();
  });

  router.delete('/saved/:tripId', async (req, res) => {
    await unsaveTrip(ctx, currentUserId(res), req.params.tripId);
    res.status(204).end();
  });

  router.get('/requests', async (_req, res) => {
    res.json({ requests: await listMyRequests(ctx, currentUserId(res)) });
  });

  router.post('/requests', async (req, res) => {
    const input = requestBody.parse(req.body);
    res.status(201).json({ request: await createRequest(ctx, currentUserId(res), input) });
  });

  router.get('/travellers', async (_req, res) => {
    res.json({ travellers: await listSavedTravellers(ctx, currentUserId(res)) });
  });

  router.post('/travellers', async (req, res) => {
    const input = travellerBody.parse(req.body);
    res.status(201).json({ traveller: await addSavedTraveller(ctx, currentUserId(res), input) });
  });

  router.put('/travellers/:id', async (req, res) => {
    const input = travellerBody.parse(req.body);
    res.json({ traveller: await updateSavedTraveller(ctx, currentUserId(res), travellerId(req.params.id), input) });
  });

  router.delete('/travellers/:id', async (req, res) => {
    await removeSavedTraveller(ctx, currentUserId(res), travellerId(req.params.id));
    res.status(204).end();
  });

  /* Help requests to the Compass team */
  router.get('/support', async (_req, res) => {
    res.json({ tickets: await listMyTickets(ctx, currentUserId(res)) });
  });
  router.post('/support', async (req, res) => {
    res.status(201).json({ ticket: await createTicket(ctx, currentUserId(res), supportTicketBody.parse(req.body)) });
  });
  router.get('/support/:id', async (req, res) => {
    res.json({ ticket: await getMyTicket(ctx, currentUserId(res), req.params.id) });
  });
  router.post('/support/:id/messages', async (req, res) => {
    const { body } = supportReplyBody.parse(req.body);
    res.status(201).json({ ticket: await replyToMyTicket(ctx, currentUserId(res), req.params.id, body) });
  });

  return router;
}

/** Ids are UUIDs; anything else can't match, so answer 404 rather than a database error. */
function travellerId(id: string) {
  if (!z.uuid().safeParse(id).success) throw notFound('That traveller');
  return id;
}
