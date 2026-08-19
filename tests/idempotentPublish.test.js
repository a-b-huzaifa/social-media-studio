import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db.js';
import { createPost } from '../src/repositories/postRepository.js';
import { createVariant, updateVariantStatus } from '../src/repositories/variantRepository.js';
import { createScheduleSlot, claimSlot } from '../src/repositories/scheduleRepository.js';
import { processSlot } from '../src/services/schedulerService.js';

describe('Stage 6: Idempotent Scheduling & Execution Suite (Probe 5)', () => {
  let testPost;
  let draftVariant;
  let approvedXVariant;
  let approvedDiscordVariant;

  before(async () => {
    testPost = await createPost(
      'markdown',
      null,
      '# Atomic Distributed Schedulers\n\nIdempotent processing guarantees exactly-once side effects.',
      'Atomic Distributed Schedulers'
    );

    draftVariant = await createVariant(
      testPost.id,
      'mock_x',
      'Unapproved draft variant content #Draft',
      'draft'
    );

    approvedXVariant = await createVariant(
      testPost.id,
      'mock_x',
      'Approved mock X variant ready for scheduling #Idempotency #Probe5',
      'draft'
    );
    await updateVariantStatus(approvedXVariant.id, 'approved');

    approvedDiscordVariant = await createVariant(
      testPost.id,
      'discord',
      'Approved Discord variant #Probe5',
      'draft'
    );
    await updateVariantStatus(approvedDiscordVariant.id, 'approved');
  });

  after(async () => {
    if (testPost?.id) {
      await pool.query('DELETE FROM posts WHERE id = $1', [testPost.id]);
    }
    await pool.end();
  });

  describe('API: POST /variants/:id/schedule (Approval Gate & Idempotency)', () => {
    it('scheduling an unapproved (draft) variant returns 400 and creates no slot', async () => {
      const res = await request(app)
        .post(`/variants/${draftVariant.id}/schedule`)
        .send({ scheduled_for: new Date().toISOString() });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Validation failed');
      assert.match(res.body.message, /Only approved variants can be scheduled\. Current status: draft/);

      // Verify no schedule_slots row was created for this variant
      const slotRes = await pool.query('SELECT * FROM schedule_slots WHERE variant_id = $1', [draftVariant.id]);
      assert.equal(slotRes.rows.length, 0, 'No schedule slot should exist for unapproved variant');
    });

    it('scheduling an approved variant succeeds and creates a pending schedule slot', async () => {
      const scheduledTime = new Date(Date.now() + 60000).toISOString();
      const res = await request(app)
        .post(`/variants/${approvedXVariant.id}/schedule`)
        .send({ scheduled_for: scheduledTime });

      assert.equal(res.status, 201);
      assert.equal(res.body.variant_id, approvedXVariant.id);
      assert.equal(res.body.status, 'pending');
      assert.equal(res.body.attempts, 0);
      assert.equal(res.body.idempotency_key, `slot_variant_${approvedXVariant.id}`);
    });

    it('scheduling the SAME variant twice returns the SAME slot without creating duplicates', async () => {
      const scheduledTime = new Date().toISOString();
      
      // First call was made in previous test; trigger a second scheduling call for the same variant
      const res = await request(app)
        .post(`/variants/${approvedXVariant.id}/schedule`)
        .send({ scheduled_for: scheduledTime });

      assert.equal(res.status, 201);
      assert.equal(res.body.variant_id, approvedXVariant.id);

      // Direct database verification: exactly 1 slot must exist for this variant
      const dbSlots = await pool.query('SELECT * FROM schedule_slots WHERE variant_id = $1', [approvedXVariant.id]);
      assert.equal(dbSlots.rows.length, 1, 'Exactly one schedule slot must exist in the database');
      assert.equal(dbSlots.rows[0].id, res.body.id);
    });
  });

  describe('Unit/Service: claimSlot() Atomic Concurrency Check', () => {
    it('concurrently claiming the same pending slot yields exactly ONE winner and ONE null', async () => {
      const slot = await createScheduleSlot(approvedDiscordVariant.id, new Date().toISOString());

      // Simulate two competing worker processes or ticks calling claimSlot simultaneously
      const [claimResult1, claimResult2] = await Promise.all([
        claimSlot(slot.id),
        claimSlot(slot.id)
      ]);

      const winners = [claimResult1, claimResult2].filter(Boolean);
      const losers = [claimResult1, claimResult2].filter(res => res === null);

      assert.equal(winners.length, 1, 'Exactly one concurrent call must successfully claim the slot');
      assert.equal(losers.length, 1, 'The competing call must return null (zero rows updated)');
      assert.equal(winners[0].status, 'processing');
      assert.equal(winners[0].attempts, 1);
    });
  });

  describe('Service: processSlot() Exactly-Once Execution Verification', () => {
    it('calling processSlot TWICE in a row results in exactly ONE publish event and ONE audit log entry', async () => {
      // Clear logs to isolate this test
      await pool.query('DELETE FROM mock_publish_log WHERE platform = \'mock_x\'');
      
      // Retrieve the pending slot for approvedXVariant
      const slotRes = await pool.query('SELECT * FROM schedule_slots WHERE variant_id = $1', [approvedXVariant.id]);
      const slot = slotRes.rows[0];

      // SIMULATION:
      // Call 1: Worker processes the pending slot -> claims it, publishes to mock_x, marks 'done', logs attempt.
      const firstRun = await processSlot(slot);
      assert.equal(firstRun.processed, true);
      assert.equal(firstRun.success, true);

      // Call 2: Simulates a retry or duplicated trigger (e.g. worker restart or duplicate queue tick).
      // Because claimSlot checks status = 'pending', Call 2 is rejected immediately without republishing.
      const secondRun = await processSlot(slot);
      assert.equal(secondRun.processed, false);
      assert.match(secondRun.reason, /already claimed or no longer pending/);

      // PROOF: Verify mock_publish_log has exactly ONE entry
      const publishLogs = await pool.query('SELECT * FROM mock_publish_log WHERE content = $1', [approvedXVariant.content]);
      assert.equal(publishLogs.rows.length, 1, 'Exactly ONE publish side-effect must occur in mock_publish_log');

      // PROOF: Verify publish_attempts has exactly ONE attempt entry
      const auditAttempts = await pool.query('SELECT * FROM publish_attempts WHERE schedule_slot_id = $1', [slot.id]);
      assert.equal(auditAttempts.rows.length, 1, 'Exactly ONE publish_attempt audit record must exist');
      assert.equal(auditAttempts.rows[0].status, 'success');

      // PROOF: Verify variant status transitioned to 'published'
      const variantRes = await pool.query('SELECT status FROM variants WHERE id = $1', [approvedXVariant.id]);
      assert.equal(variantRes.rows[0].status, 'published');
    });
  });
});
