import { getDueSlots } from '../repositories/scheduleRepository.js';
import { processSlot } from '../services/schedulerService.js';

let workerTimer = null;
let isPolling = false;

/**
 * Executes a single polling iteration across all currently due schedule slots.
 * Slots are processed strictly sequentially to maintain deterministic state
 * transitions and simplify crash-recovery reasoning.
 * 
 * @returns {Promise<{ processedCount: number, errorsCount: number }>}
 */
export async function pollDueSlots() {
  if (isPolling) {
    return { processedCount: 0, errorsCount: 0, skipped: true };
  }

  isPolling = true;
  let processedCount = 0;
  let errorsCount = 0;

  try {
    const dueSlots = await getDueSlots();

    // Process sequentially (one by one) to prevent race conditions and ensure clean failure recovery
    for (const slot of dueSlots) {
      try {
        const result = await processSlot(slot);
        if (result.processed) {
          processedCount++;
        }
      } catch (slotError) {
        errorsCount++;
        console.error(`[Worker] Error processing slot ${slot.id}:`, slotError.message);
        // Continue loop: one failing slot MUST NOT halt the batch for other due slots
      }
    }
  } catch (batchError) {
    console.error('[Worker] Fatal error during getDueSlots polling batch:', batchError.message);
  } finally {
    isPolling = false;
  }

  return { processedCount, errorsCount, skipped: false };
}

/**
 * Starts the background polling worker loop.
 * 
 * @param {number} [intervalMs=5000] - Polling interval in milliseconds (default: 5000ms)
 * @returns {NodeJS.Timeout} Timer handle
 */
export function startWorker(intervalMs = 5000) {
  if (workerTimer) {
    return workerTimer;
  }

  console.log(`[Worker] Background scheduler worker started (polling every ${intervalMs}ms)`);
  
  // Initial immediate poll
  pollDueSlots().catch(err => console.error('[Worker] Initial poll error:', err));

  workerTimer = setInterval(() => {
    pollDueSlots().catch(err => console.error('[Worker] Interval poll error:', err));
  }, intervalMs);

  return workerTimer;
}

/**
 * Stops the background polling worker cleanly.
 */
export function stopWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
    console.log('[Worker] Background scheduler worker stopped.');
  }
}

export default {
  startWorker,
  stopWorker,
  pollDueSlots
};
