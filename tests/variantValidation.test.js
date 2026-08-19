import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../src/index.js';
import { pool } from '../src/db.js';
import { validateVariant, generateVariant } from '../src/services/variantService.js';
import { createPost } from '../src/repositories/postRepository.js';
import { getVariantsByPostId } from '../src/repositories/variantRepository.js';
import { PLATFORM_CONSTRAINTS } from '../src/config/platforms.js';

describe('Stage 2: Variant Validation & Generation Suite', () => {
  let testPost;

  before(async () => {
    // Insert a fresh test post to isolate integration tests
    testPost = await createPost(
      'markdown',
      null,
      `# High Throughput Message Brokers\n\nMessage brokers decouple producers and consumers in event-driven systems. By providing durability guarantees, partitioned topics, and consumer groups, systems like Kafka and RabbitMQ allow teams to scale independently and absorb traffic spikes without overwhelming downstream database systems.\n\nEnsuring idempotent consumers prevents duplicate message processing under failure and retry conditions.`,
      'High Throughput Message Brokers'
    );
  });

  after(async () => {
    // Clean up test data and close pool
    if (testPost?.id) {
      await pool.query('DELETE FROM posts WHERE id = $1', [testPost.id]);
    }
    await pool.end();
  });

  describe('Unit: validateVariant()', () => {
    it('passes validation for a variant within limits', () => {
      const content = 'Clean short tweet within limit #Tech #Code';
      const result = validateVariant(content, 'mock_x');
      assert.equal(result.valid, true);
      assert.equal(result.reason, undefined);
    });

    it('blocks a variant exceeding max_length with a clear reason mentioning actual length and limit', () => {
      const overLengthContent = 'A'.repeat(300) + ' #Tech';
      const result = validateVariant(overLengthContent, 'mock_x');
      assert.equal(result.valid, false);
      assert.match(
        result.reason,
        /Content is \d+ characters, exceeds mock_x limit of 280/
      );
      assert.ok(result.reason.includes('306') || result.reason.includes('300'));
      assert.ok(result.reason.includes('280'));
    });

    it('blocks a variant exceeding max_hashtags with a clear reason mentioning count and limit', () => {
      const tooManyHashtags = 'Short post but with too many tags #one #two #three #four';
      const result = validateVariant(tooManyHashtags, 'mock_x');
      assert.equal(result.valid, false);
      assert.match(
        result.reason,
        /Hashtag count is 4, exceeds mock_x limit of 3/
      );
    });

    it('blocks unknown platform with an informative message', () => {
      const result = validateVariant('Some content', 'nonexistent_platform');
      assert.equal(result.valid, false);
      assert.match(result.reason, /Unknown platform/);
    });
  });

  describe('API: POST /posts/ingest', () => {
    it('rejects with 400 when both url and markdown are provided', async () => {
      const res = await request(app)
        .post('/posts/ingest')
        .send({
          url: 'https://example.com/article',
          markdown: '# Heading\nSome content'
        });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Validation failed');
    });

    it('rejects with 400 when neither url nor markdown is provided', async () => {
      const res = await request(app)
        .post('/posts/ingest')
        .send({});

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Validation failed');
    });

    it('successfully ingests valid markdown content', async () => {
      const res = await request(app)
        .post('/posts/ingest')
        .send({
          markdown: '# Event Sourcing Patterns\n\nEvent sourcing models state as a stream of immutable events.'
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.source_type, 'markdown');
      assert.equal(res.body.title, 'Event Sourcing Patterns');
      assert.ok(res.body.id);

      // Clean up ingested post
      await pool.query('DELETE FROM posts WHERE id = $1', [res.body.id]);
    });
  });

  describe('API: POST /posts/:id/variants/generate', () => {
    it('returns 400 for an unknown platform request', async () => {
      const res = await request(app)
        .post(`/posts/${testPost.id}/variants/generate`)
        .send({
          platforms: ['telegram', 'instagram_unsupported']
        });

      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Unknown platform requested');
      assert.match(res.body.message, /instagram_unsupported/);
    });

    it('returns 404 for a non-existent post ID', async () => {
      const res = await request(app)
        .post('/posts/9999999/variants/generate')
        .send({
          platforms: ['telegram', 'mock_x']
        });

      assert.equal(res.status, 404);
    });

    it('successfully generates and saves valid variants with draft status', async () => {
      const res = await request(app)
        .post(`/posts/${testPost.id}/variants/generate`)
        .send({
          platforms: ['telegram', 'mock_x']
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.created.length, 2);
      assert.equal(res.body.blocked.length, 0);

      // Verify draft status in response
      const telegramVar = res.body.created.find(v => v.platform === 'telegram');
      const mockXVar = res.body.created.find(v => v.platform === 'mock_x');

      assert.ok(telegramVar);
      assert.equal(telegramVar.status, 'draft');
      assert.ok(mockXVar);
      assert.equal(mockXVar.status, 'draft');

      // Verify in database
      const dbVariants = await getVariantsByPostId(testPost.id);
      assert.equal(dbVariants.length, 2);
    });

    it('never inserts a rule-breaking variant into the database and returns it in blocked array', async () => {
      // Create a dedicated post for rule violation testing
      const postForViolation = await createPost(
        'markdown',
        null,
        '# Short Post\nContent that will trigger validation violation.',
        'Short Post'
      );

      // Temporarily lower mock_x limit in memory
      const originalLimit = PLATFORM_CONSTRAINTS.mock_x.max_length;
      PLATFORM_CONSTRAINTS.mock_x.max_length = 20; // Artificially low limit so generated variant fails length check

      try {
        const res = await request(app)
          .post(`/posts/${postForViolation.id}/variants/generate`)
          .send({
            platforms: ['telegram', 'mock_x']
          });

        assert.equal(res.status, 201);
        
        // Telegram should pass, mock_x should be blocked
        assert.equal(res.body.created.length, 1);
        assert.equal(res.body.created[0].platform, 'telegram');

        assert.equal(res.body.blocked.length, 1);
        assert.equal(res.body.blocked[0].platform, 'mock_x');
        assert.match(res.body.blocked[0].reason, /exceeds mock_x limit of 20/);

        // Crucial verification: Query database to verify mock_x was NEVER inserted into the variants table
        const dbVariants = await getVariantsByPostId(postForViolation.id);
        assert.equal(dbVariants.length, 1);
        assert.equal(dbVariants[0].platform, 'telegram');

        const mockXInDb = dbVariants.find(v => v.platform === 'mock_x');
        assert.equal(mockXInDb, undefined, 'Blocked variant must NEVER appear in the variants table');

      } finally {
        // Restore original constraint
        PLATFORM_CONSTRAINTS.mock_x.max_length = originalLimit;
        // Clean up
        await pool.query('DELETE FROM posts WHERE id = $1', [postForViolation.id]);
      }
    });
  });
});
