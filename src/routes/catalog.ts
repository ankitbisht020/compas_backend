import { Router } from 'express';
import type { AppContext } from '../context.ts';
import { CATEGORIES, getOrganiser, getTrip, listCities, listTripReviews, listTrips } from '../services/catalog.ts';
import { tripQuery } from '../lib/validation.ts';

/** Public: no sign-in needed to browse. */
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

  router.get('/organisers/:id', async (req, res) => {
    res.json({ organiser: await getOrganiser(ctx, req.params.id) });
  });

  return router;
}
