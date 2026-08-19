import { Router } from 'express';
import { scheduleVariant, UnapprovedVariantError } from '../services/schedulerService.js';

const router = Router();

/**
 * POST /variants/:id/schedule
 * 
 * Schedules an approved variant for publication.
 * Only approved variants may be scheduled. Repeated scheduling requests
 * return the same existing schedule slot idempotently.
 */
router.post('/variants/:id/schedule', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const scheduledFor = req.body?.scheduled_for || new Date().toISOString();

    const slot = await scheduleVariant(id, scheduledFor);
    return res.status(201).json(slot);
  } catch (error) {
    if (error instanceof UnapprovedVariantError || error.name === 'UnapprovedVariantError') {
      return res.status(400).json({
        error: 'Validation failed',
        message: error.message
      });
    }

    if (error.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message
      });
    }

    return next(error);
  }
});

export default router;
