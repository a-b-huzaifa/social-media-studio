import { pool } from '../db.js';

/**
 * Creates or retrieves an existing schedule slot for an approved variant.
 * Guarantees idempotency via unique constraints on variant_id and idempotency_key.
 * 
 * @param {number|string} variantId - Variant ID
 * @param {Date|string} scheduledFor - Scheduled ISO timestamp
 * @returns {Promise<Object>} Created or existing schedule_slot record
 */
export async function createScheduleSlot(variantId, scheduledFor) {
  const idempotencyKey = `slot_variant_${variantId}`;
  
  // Try inserting slot; on conflict on variant_id (or idempotency_key), fetch existing row
  const insertQuery = `
    INSERT INTO schedule_slots (variant_id, scheduled_for, status, attempts, idempotency_key)
    VALUES ($1, $2, 'pending', 0, $3)
    ON CONFLICT (variant_id) DO NOTHING
    RETURNING id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
  `;
  const insertResult = await pool.query(insertQuery, [variantId, scheduledFor, idempotencyKey]);

  if (insertResult.rows.length > 0) {
    return insertResult.rows[0];
  }

  // Retrieve existing slot if duplicate schedule was requested
  const selectQuery = `
    SELECT id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
    FROM schedule_slots
    WHERE variant_id = $1
  `;
  const selectResult = await pool.query(selectQuery, [variantId]);
  return selectResult.rows[0];
}

/**
 * Retrieves all schedule slots that are pending and due for execution.
 * 
 * @returns {Promise<Array<Object>>} Due schedule slots
 */
export async function getDueSlots() {
  const query = `
    SELECT id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
    FROM schedule_slots
    WHERE status = 'pending' AND scheduled_for <= NOW()
    ORDER BY scheduled_for ASC
  `;
  const result = await pool.query(query);
  return result.rows;
}

/**
 * Atomically claims a pending slot for execution.
 * Increments attempts and changes status to 'processing'.
 * Returns null if the slot was already claimed or is not in 'pending' status.
 * 
 * @param {number|string} slotId - Schedule slot ID
 * @returns {Promise<Object|null>} Claimed slot record or null
 */
export async function claimSlot(slotId) {
  const query = `
    UPDATE schedule_slots
    SET status = 'processing', attempts = attempts + 1
    WHERE id = $1 AND status = 'pending'
    RETURNING id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
  `;
  const result = await pool.query(query, [slotId]);
  return result.rows[0] || null;
}

/**
 * Marks a schedule slot as successfully published.
 * 
 * @param {number|string} slotId - Schedule slot ID
 * @param {Object} [resultDetail] - Publish response detail
 * @returns {Promise<Object>} Updated slot record
 */
export async function markSlotDone(slotId, resultDetail = {}) {
  const query = `
    UPDATE schedule_slots
    SET status = 'done'
    WHERE id = $1
    RETURNING id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
  `;
  const result = await pool.query(query, [slotId]);
  return result.rows[0];
}

/**
 * Marks a schedule slot as failed.
 * If attempts < 3, resets status to 'pending' for retry;
 * if attempts >= 3, sets status to 'failed' and logs an alert.
 * 
 * @param {number|string} slotId - Schedule slot ID
 * @param {Object} [errorDetail] - Failure details
 * @returns {Promise<Object>} Updated slot record
 */
export async function markSlotFailed(slotId, errorDetail = {}) {
  const selectQuery = `SELECT attempts FROM schedule_slots WHERE id = $1`;
  const slotRes = await pool.query(selectQuery, [slotId]);
  const attempts = slotRes.rows[0]?.attempts || 1;

  let newStatus = 'pending';
  if (attempts >= 3) {
    newStatus = 'failed';
    console.error(`[ALERT] Schedule slot ${slotId} reached maximum retry limit (${attempts} attempts) and failed permanently:`, JSON.stringify(errorDetail));
  }

  const updateQuery = `
    UPDATE schedule_slots
    SET status = $2
    WHERE id = $1
    RETURNING id, variant_id, scheduled_for, status, attempts, idempotency_key, created_at
  `;
  const result = await pool.query(updateQuery, [slotId, newStatus]);
  return result.rows[0];
}
