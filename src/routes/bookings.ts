import { Router } from 'express';
import type { AppContext } from '../context.ts';
import { currentUserId, requireAuth } from '../lib/auth.ts';
import { bookingBody, cancellationRequestBody, confirmPaymentBody, holdBody, reviewBody } from '../lib/validation.ts';
import {
  confirmPayment,
  createBooking,
  createHold,
  getMyBooking,
  listMyBookings,
  releaseHold,
  requestCancellation,
  reviewBooking,
  startPayment,
  withdrawCancellation,
} from '../services/bookings.ts';

/**
 * Booking flow:
 *   POST /holds                      reserve seats for 10 minutes (Review and pay screen)
 *   POST /bookings                   create the booking + a payment order for the deposit/full amount
 *   POST /payments/:id/confirm       after checkout succeeds; confirms the booking
 *   POST /bookings/:code/payments    new order for the balance (or to retry a failed payment)
 *   POST /bookings/:code/cancel      ask to cancel; the refund is quoted today and Compass approves it
 *   DELETE /bookings/:code/cancel    withdraw that request before Compass decides
 *   POST /bookings/:code/review      rate the trip once it has finished
 */
export function bookingRoutes(ctx: AppContext) {
  const router = Router();
  // Path-scoped so unknown /v1 routes still 404 instead of 401.
  router.use(['/holds', '/bookings', '/payments'], requireAuth(ctx));

  router.post('/holds', async (req, res) => {
    const input = holdBody.parse(req.body);
    res.status(201).json({ hold: await createHold(ctx, currentUserId(res), input) });
  });

  router.delete('/holds/:id', async (req, res) => {
    await releaseHold(ctx, currentUserId(res), req.params.id);
    res.status(204).end();
  });

  router.get('/bookings', async (_req, res) => {
    res.json({ bookings: await listMyBookings(ctx, currentUserId(res)) });
  });

  router.post('/bookings', async (req, res) => {
    const input = bookingBody.parse(req.body);
    res.status(201).json(await createBooking(ctx, currentUserId(res), input));
  });

  router.get('/bookings/:code', async (req, res) => {
    res.json({ booking: await getMyBooking(ctx, currentUserId(res), req.params.code) });
  });

  router.post('/bookings/:code/payments', async (req, res) => {
    res.status(201).json({ payment: await startPayment(ctx, currentUserId(res), req.params.code) });
  });

  router.post('/bookings/:code/cancel', async (req, res) => {
    const { reason } = cancellationRequestBody.parse(req.body ?? {});
    res.json({ booking: await requestCancellation(ctx, currentUserId(res), req.params.code, reason) });
  });

  router.delete('/bookings/:code/cancel', async (req, res) => {
    res.json({ booking: await withdrawCancellation(ctx, currentUserId(res), req.params.code) });
  });

  router.post('/bookings/:code/review', async (req, res) => {
    const input = reviewBody.parse(req.body);
    res.status(201).json({ booking: await reviewBooking(ctx, currentUserId(res), req.params.code, input) });
  });

  router.post('/payments/:id/confirm', async (req, res) => {
    const { payload } = confirmPaymentBody.parse(req.body ?? {});
    res.json({ booking: await confirmPayment(ctx, currentUserId(res), req.params.id, payload) });
  });

  return router;
}
