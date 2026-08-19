import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db.js';
import { createPost } from '../src/repositories/postRepository.js';
import { createVariant, updateVariantStatus } from '../src/repositories/variantRepository.js';
import { createScheduleSlot, getDueSlots } from '../src/repositories/scheduleRepository.js';
import { processSlot } from '../src/services/schedulerService.js';

describe('Stage 7: Worker Durable Scheduling & Crash-Recovery Suite', () => {
  let testPost;
  let variants = [];
  let slots = [];

  before(async () => {
    // Clear mock logs for clean counts
    await pool.query('DELETE FROM mock_publish_log WHERE platform = \'mock_x\'');

    testPost = await createPost(
      'markdown',
      null,
      '# Resilient Worker Orchestration\n\nCrash recovery ensures workers resume mid-batch without double publishing.',
      'Resilient Worker Orchestration'
    );

    // 1. Seed 3 approved mock_x variants
    for (let i = 1; i <= 3; i++) {
      const v = await createVariant(
        testPost.id,
        'mock_x',
        `Durable worker test variant #${i} #CrashRecovery #Probe5`,
        'draft'
      );
      await updateVariantStatus(v.id, 'approved');
      variants.push(v);

      // Schedule for 10 seconds in the past so they are immediately due
      const pastTime = new Date(Date.now() - 10000).toISOString();
      const s = await createScheduleSlot(v.id, pastTime);
      slots.push(s);
    }
  });

  after(async () => {
    if (testPost?.id) {
      await pool.query('DELETE FROM posts WHERE id = $1', [testPost.id]);
    }
    await pool.end();
  });

  it('verifies all 3 seeded slots are immediately due', async () => {
    const due = await getDueSlots();
    const testSlotIds = slots.map(s => s.id);
    const matchedDue = due.filter(d => testSlotIds.includes(d.id));

    assert.equal(matchedDue.length, 3, 'All 3 seeded slots must initially be returned as due');
  });

  it('processes the first slot only, simulating a worker crash mid-batch', async () => {
    const firstSlot = slots[0];
    const result = await processSlot(firstSlot);

    assert.equal(result.processed, true);
    assert.equal(result.success, true);

    // Confirm first slot is marked 'done'
    const dbSlot = await pool.query('SELECT status FROM schedule_slots WHERE id = $1', [firstSlot.id]);
    assert.equal(dbSlot.rows[0].status, 'done');

    // Confirm mock_publish_log has 1 entry
    const logRes = await pool.query('SELECT * FROM mock_publish_log WHERE content = $1', [variants[0].content]);
    assert.equal(logRes.rows.length, 1);
  });

  it('simulates worker restart: getDueSlots() now returns only the REMAINING 2 slots', async () => {
    const due = await getDueSlots();
    const testSlotIds = slots.map(s => s.id);
    const remainingDue = due.filter(d => testSlotIds.includes(d.id));

    assert.equal(
      remainingDue.length,
      2,
      'Restarted worker must see only the remaining 2 pending slots (slot 1 is done)'
    );
    assert.equal(
      remainingDue.some(d => d.id === slots[0].id),
      false,
      'Already-processed slot 1 must be excluded from due slots'
    );
  });

  it('processes remaining slots and confirms EXACTLY 3 total publish events with zero duplicates', async () => {
    // Process remaining 2 slots
    const result2 = await processSlot(slots[1]);
    const result3 = await processSlot(slots[2]);

    assert.equal(result2.processed, true);
    assert.equal(result3.processed, true);

    // CRITICAL PROOF: mock_publish_log must contain EXACTLY 3 rows total for these variants
    const allLogs = await pool.query(
      'SELECT * FROM mock_publish_log WHERE content LIKE $1',
      ['%Durable worker test variant%']
    );
    assert.equal(
      allLogs.rows.length,
      3,
      'Total published entries in mock_publish_log must be exactly 3 with zero duplicate posts'
    );

    // publish_attempts must also have exactly 3 entries
    const testSlotIds = slots.map(s => s.id);
    const attempts = await pool.query(
      'SELECT * FROM publish_attempts WHERE schedule_slot_id = ANY($1::int[])',
      [testSlotIds]
    );
    assert.equal(attempts.rows.length, 3, 'Exactly 3 publish_attempt records must exist');
  });

  describe('API: GET /publish-history & GET /variants/:id/history', () => {
    it('GET /publish-history returns full chronological audit log with post title', async () => {
      const res = await request(app).get('/publish-history');

      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.ok(res.body.length >= 3);

      const sample = res.body[0];
      assert.ok(sample.schedule_slot_id);
      assert.ok(sample.platform);
      assert.ok(sample.status);
      assert.ok(sample.attempted_at);
      assert.ok(sample.post_title);
    });

    it('GET /variants/:id/history returns attempts for a specific variant', async () => {
      const targetVariant = variants[0];
      const res = await request(app).get(`/variants/${targetVariant.id}/history`);

      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.equal(res.body.length, 1);
      assert.equal(res.body[0].status, 'success');
    });
  });
});
