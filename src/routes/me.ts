import { Router } from 'express';
import type { AppContext } from '../context.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { profileBody, requestBody } from '../lib/validation.ts';
import { listMyBookings } from '../services/bookings.ts';
import { createRequest, listMyRequests } from '../services/requests.ts';
import { deleteAccount, getUser, saveTrip, savedTripIds, toUserDto, unsaveTrip, updateProfile } from '../services/users.ts';

export function meRoutes(ctx: AppContext) {
  const router = Router();
  router.use(requireAuth(ctx));

  /** Everything the app needs after sign-in, in one call. */
  router.get('/', async (_req, res) => {
    const userId = currentUserId(res);
    const [user, saved, bookings, requests] = await Promise.all([
      getUser(ctx, userId),
      savedTripIds(ctx, userId),
      listMyBookings(ctx, userId),
      listMyRequests(ctx, userId),
    ]);
    res.json({ user: toUserDto(user), saved, bookings, requests });
  });

  router.patch('/', async (req, res) => {
    const update = profileBody.parse(req.body);
    res.json({ user: await updateProfile(ctx, currentUserId(res), update) });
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

  return router;
}
