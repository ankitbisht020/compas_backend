import { Router } from 'express';
import type { AppContext } from '../context.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { CATEGORIES, getOrganiser, getTrip, listCities, listTripReviews, listTrips } from '../services/catalog.ts';
import { tripQuery } from '../lib/validation.ts';
import { listDepartureTravellers } from '../services/departure-travellers.ts';

/** Public: no sign-in needed to browse. Who's on a departure is the exception: that needs sign-in. */
export function catalogRoutes(ctx: AppContext) {
  const router = Router();

  router.get('/categories', (_req, res) => {
    res.json({ categories: CATEGORIES });
  });

  router.get('/cities', async (_req, res) => {
    res.json({ cities: await listCities(ctx) });
  });

  router.get('/trips', async (req, res) => {
    const { organiser, category, ...filters } = tripQuery.parse(req.query);
    res.json({ trips: await listTrips(ctx, { ...filters, categories: category, organiserId: organiser }) });
  });

  router.get('/trips/:id', async (req, res) => {
    res.json({ trip: await getTrip(ctx, req.params.id) });
  });

  router.get('/trips/:id/reviews', async (req, res) => {
    res.json(await listTripReviews(ctx, req.params.id));
  });

  /** Short name, age, gender and photo of everyone on confirmed bookings for a departure. */
  router.get('/departures/:id/travellers', requireAuth(ctx), async (req, res) => {
    res.json({ travellers: await listDepartureTravellers(ctx, currentUserId(res), String(req.params.id)) });
  });

  router.get('/organisers/:id', async (req, res) => {
    res.json({ organiser: await getOrganiser(ctx, req.params.id) });
  });

  return router;
}
