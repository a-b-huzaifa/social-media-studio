import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db.js';
import { createPost } from '../src/repositories/postRepository.js';
import { createVariant, getVariantById } from '../src/repositories/variantRepository.js';

describe('Stage 3: Human Review Workflow Suite', () => {
  let testPost;
  let draftVariant;
  let draftXVariant;

  before(async () => {
    // Create isolated post for review workflow tests
    testPost = await createPost(
      'markdown',
      null,
      '# Database Sharding Patterns\n\nDatabase sharding partitions massive datasets across autonomous database nodes.',
      'Database Sharding Patterns'
    );

    // Create draft variants
    draftVariant = await createVariant(
      testPost.id,
      'telegram',
      '📢 Initial draft variant for Telegram channel #Tech #Database',
      'draft'
    );

    draftXVariant = await createVariant(
      testPost.id,
      'mock_x',
      'Initial draft tweet for Mock X #Tech #Database',
      'draft'
    );
  });

  after(async () => {
    if (testPost?.id) {
      await pool.query('DELETE FROM posts WHERE id = $1', [testPost.id]);
    }
    await pool.end();
  });

  describe('GET /variants & GET /variants/:id', () => {
    it('lists variants with parent post title and filters by status', async () => {
      const res = await request(app)
        .get('/variants?status=draft');

      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body));
      const found = res.body.find(v => v.id === draftVariant.id);
      assert.ok(found);
      assert.equal(found.post_title, 'Database Sharding Patterns');
    });

    it('retrieves full variant details with source post content', async () => {
      const res = await request(app)
        .get(`/variants/${draftVariant.id}`);

      assert.equal(res.status, 200);
      assert.equal(res.body.id, draftVariant.id);
      assert.equal(res.body.platform, 'telegram');
      assert.equal(res.body.post_title, 'Database Sharding Patterns');
      assert.match(res.body.post_content, /Database sharding partitions massive datasets/);
    });

    it('returns 404 for non-existent variant ID', async () => {
      const res = await request(app)
        .get('/variants/999999');

      assert.equal(res.status, 404);
    });
  });

  describe('POST /variants/:id/approve', () => {
    it('approving a draft variant succeeds and sets status to approved', async () => {
      const res = await request(app)
        .post(`/variants/${draftVariant.id}/approve`);

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'approved');

      // Verify in database
      const dbRecord = await getVariantById(draftVariant.id);
      assert.equal(dbRecord.status, 'approved');
    });

    it('approving an already-approved variant returns 400', async () => {
      const res = await request(app)
        .post(`/variants/${draftVariant.id}/approve`);

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Invalid state transition');
      assert.match(res.body.message, /Cannot approve variant in 'approved' status/);
    });
  });

  describe('POST /variants/:id/reject', () => {
    let rejectableVariant;

    before(async () => {
      rejectableVariant = await createVariant(
        testPost.id,
        'telegram',
        'Draft telegram copy to be rejected #Dev',
        'draft'
      );
    });

    it('rejecting a draft variant with a note stores the note and sets status to rejected', async () => {
      const res = await request(app)
        .post(`/variants/${rejectableVariant.id}/reject`)
        .send({ note: 'Tone is too informal for our channel' });

      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'rejected');
      assert.equal(res.body.review_note, 'Tone is too informal for our channel');

      // Verify in database
      const dbRecord = await getVariantById(rejectableVariant.id);
      assert.equal(dbRecord.status, 'rejected');
      assert.equal(dbRecord.review_note, 'Tone is too informal for our channel');
    });

    it('rejecting an already-rejected variant returns 400', async () => {
      const res = await request(app)
        .post(`/variants/${rejectableVariant.id}/reject`)
        .send({ note: 'Another note' });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Invalid state transition');
      assert.match(res.body.message, /Cannot reject variant in 'rejected' status/);
    });
  });

  describe('PATCH /variants/:id (Pre-approval Editing & Re-validation)', () => {
    it('editing a draft variant with valid content succeeds and re-validates', async () => {
      const validEdit = 'Updated tweet copy within 280 characters limit! #Tech #Dev';
      const res = await request(app)
        .patch(`/variants/${draftXVariant.id}`)
        .send({ content: validEdit });

      assert.equal(res.status, 200);
      assert.equal(res.body.content, validEdit);

      // Verify in database
      const dbRecord = await getVariantById(draftXVariant.id);
      assert.equal(dbRecord.content, validEdit);
    });

    it('editing a draft variant with content exceeding max_length is rejected with 400 and original content is unchanged', async () => {
      const originalBefore = (await getVariantById(draftXVariant.id)).content;
      const overLengthContent = 'X'.repeat(300) + ' #TooLong';

      const res = await request(app)
        .patch(`/variants/${draftXVariant.id}`)
        .send({ content: overLengthContent });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Validation failed');
      assert.match(res.body.reason, /exceeds mock_x limit of 280/);

      // Crucial verification: DB record must remain untouched
      const dbRecord = await getVariantById(draftXVariant.id);
      assert.equal(dbRecord.content, originalBefore);
    });

    it('editing a draft variant with too many hashtags is rejected with 400 and original content is unchanged', async () => {
      const originalBefore = (await getVariantById(draftXVariant.id)).content;
      const tooManyTags = 'Valid length but #one #two #three #four #five hashtags';

      const res = await request(app)
        .patch(`/variants/${draftXVariant.id}`)
        .send({ content: tooManyTags });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Validation failed');
      assert.match(res.body.reason, /Hashtag count is 5, exceeds mock_x limit of 3/);

      // DB record must remain untouched
      const dbRecord = await getVariantById(draftXVariant.id);
      assert.equal(dbRecord.content, originalBefore);
    });

    it('editing an already approved or rejected variant returns 400', async () => {
      const res = await request(app)
        .patch(`/variants/${draftVariant.id}`) // draftVariant was approved earlier
        .send({ content: 'Attempted edit after approval #Tech' });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Invalid state transition');
      assert.match(res.body.message, /Cannot edit variant in 'approved' status/);
    });
  });
});
