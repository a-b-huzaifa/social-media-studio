import { pool } from '../db.js';

/**
 * Inserts an immutable audit attempt record for a schedule slot.
 * 
 * @param {number|string} scheduleSlotId - Schedule slot ID
 * @param {string} platform - Target platform key
 * @param {'success'|'failure'} status - Attempt outcome
 * @param {Object} [detail] - Raw response payload or error details
 * @returns {Promise<Object>} Created publish_attempt record
 */
export async function recordAttempt(scheduleSlotId, platform, status, detail = {}) {
  const query = `
    INSERT INTO publish_attempts (schedule_slot_id, platform, status, response_detail)
    VALUES ($1, $2, $3, $4)
    RETURNING id, schedule_slot_id, platform, status, response_detail, attempted_at
  `;
  const values = [scheduleSlotId, platform, status, detail ? JSON.stringify(detail) : null];
  const result = await pool.query(query, values);
  return result.rows[0];
}
