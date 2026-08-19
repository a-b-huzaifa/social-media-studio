import { getVariantById, updateVariantStatus } from '../repositories/variantRepository.js';
import {
  createScheduleSlot,
  claimSlot,
  markSlotDone,
  markSlotFailed
} from '../repositories/scheduleRepository.js';
import { recordAttempt } from '../repositories/publishAttemptRepository.js';
import { getPublisher } from '../adapters/publisherFactory.js';

export class UnapprovedVariantError extends Error {
  constructor(status) {
    super(`Only approved variants can be scheduled. Current status: ${status}`);
    this.name = 'UnapprovedVariantError';
    this.statusCode = 400;
  }
}

/**
 * Schedules an approved variant for publication.
 * Refuses if the variant is not in 'approved' status.
 * 
 * @param {number|string} variantId - Variant ID
 * @param {Date|string} scheduledFor - Scheduled ISO timestamp
 * @returns {Promise<Object>} Schedule slot record
 */
export async function scheduleVariant(variantId, scheduledFor) {
  const variant = await getVariantById(variantId);
  if (!variant) {
    const error = new Error(`Variant with ID ${variantId} not found`);
    error.statusCode = 404;
    throw error;
  }

  // Human Review Gate: only 'approved' variants can be scheduled
  if (variant.status !== 'approved') {
    throw new UnapprovedVariantError(variant.status);
  }

  const slot = await createScheduleSlot(variant.id, scheduledFor);
  return slot;
}

/**
 * Idempotently executes publication for a given schedule slot.
 * Enforces exactly-once execution using atomic slot claiming.
 * 
 * @param {Object} slot - Schedule slot record
 * @returns {Promise<{ processed: boolean, success?: boolean, result?: Object, reason?: string }>}
 */
export async function processSlot(slot) {
  // 1. Atomic claim check — if already claimed or done, returns null and skips execution
  const claimed = await claimSlot(slot.id);
  if (!claimed) {
    return {
      processed: false,
      reason: 'Slot already claimed or no longer pending'
    };
  }

  // 2. Load variant details
  const variant = await getVariantById(slot.variant_id);
  if (!variant) {
    const errorDetail = { error: `Associated variant ${slot.variant_id} not found` };
    await recordAttempt(slot.id, 'unknown', 'failure', errorDetail);
    await markSlotFailed(slot.id, errorDetail);
    return {
      processed: true,
      success: false,
      result: errorDetail
    };
  }

  // 3. Retrieve decoupled publisher adapter via factory
  const publisher = getPublisher(variant.platform);

  // 4. Publish content
  const publishResult = await publisher.publish(variant.content);

  // 5. Record attempt into immutable audit log
  await recordAttempt(
    slot.id,
    variant.platform,
    publishResult.success ? 'success' : 'failure',
    publishResult.detail
  );

  // 6. Handle state transitions
  if (publishResult.success) {
    await markSlotDone(slot.id, publishResult.detail);
    await updateVariantStatus(variant.id, 'published');
    return {
      processed: true,
      success: true,
      result: publishResult
    };
  } else {
    await markSlotFailed(slot.id, publishResult.detail);
    return {
      processed: true,
      success: false,
      result: publishResult
    };
  }
}
