import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

/**
 * GET /publish-history
 * 
 * Retrieves the complete audit log of all publish attempts across all platforms,
 * joined with schedule slot metadata and parent post details.
 */
router.get('/publish-history', async (req, res, next) => {
  try {
    const query = `
      SELECT 
        pa.id,
        pa.schedule_slot_id,
        pa.platform,
        pa.status,
        pa.response_detail,
        pa.attempted_at,
        ss.scheduled_for,
        ss.attempts AS slot_attempts,
        ss.status AS slot_status,
        ss.idempotency_key,
        v.id AS variant_id,
        v.content AS variant_content,
        v.status AS variant_status,
        p.id AS post_id,
        p.title AS post_title
      FROM publish_attempts pa
      JOIN schedule_slots ss ON pa.schedule_slot_id = ss.id
      JOIN variants v ON ss.variant_id = v.id
      JOIN posts p ON v.post_id = p.id
      ORDER BY pa.attempted_at DESC
    `;
    const result = await pool.query(query);
    return res.status(200).json(result.rows);
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /variants/:id/history
 * 
 * Retrieves the chronological attempt history for a specific variant.
 */
router.get('/variants/:id/history', async (req, res, next) => {
  try {
    const variantId = parseInt(req.params.id, 10);
    if (isNaN(variantId)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const query = `
      SELECT 
        pa.id,
        pa.schedule_slot_id,
        pa.platform,
        pa.status,
        pa.response_detail,
        pa.attempted_at,
        ss.scheduled_for,
        ss.status AS slot_status
      FROM publish_attempts pa
      JOIN schedule_slots ss ON pa.schedule_slot_id = ss.id
      WHERE ss.variant_id = $1
      ORDER BY pa.attempted_at DESC
    `;
    const result = await pool.query(query, [variantId]);
    return res.status(200).json(result.rows);
  } catch (error) {
    return next(error);
  }
});

export default router;
