import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getPublisher } from '../src/adapters/publisherFactory.js';
import { pool } from '../src/db.js';

/**
 * Universal publication flow harness.
 * Demonstrates Dependency Inversion: this function has ZERO knowledge of
 * concrete adapter classes and strictly interacts with the SocialPublisher interface.
 */
async function runPublishFlow(platformKey, content) {
  const publisher = getPublisher(platformKey);
  return await publisher.publish(content);
}

describe('Stage 4: Adapter Architecture & Swap Proof Suite (Probe 6)', () => {
  before(async () => {
    // Clear mock logs before test run
    await pool.query('DELETE FROM mock_publish_log');
  });

  after(async () => {
    await pool.query('DELETE FROM mock_publish_log');
    await pool.end();
  });

  it('verifies runPublishFlow contains ZERO direct references to concrete adapter classes', () => {
    const harnessCode = runPublishFlow.toString();
    assert.equal(
      harnessCode.includes('MockXPublisher'),
      false,
      'runPublishFlow must not reference MockXPublisher'
    );
    assert.equal(
      harnessCode.includes('MockLinkedInPublisher'),
      false,
      'runPublishFlow must not reference MockLinkedInPublisher'
    );
    assert.equal(
      harnessCode.includes('TelegramPublisher'),
      false,
      'runPublishFlow must not reference TelegramPublisher'
    );
  });

  it('calling runPublishFlow with mock_x succeeds and creates a mock_publish_log row', async () => {
    const content = 'Test tweet content via mock X adapter #Probe6';
    const result = await runPublishFlow('mock_x', content);

    assert.equal(result.success, true);
    assert.match(result.external_id, /^mock_x_\d+$/);
    assert.equal(result.detail.simulated, true);
    assert.equal(result.detail.platform, 'mock_x');

    // Query mock_publish_log in database to verify persistence
    const dbRes = await pool.query(
      'SELECT * FROM mock_publish_log WHERE platform = $1 ORDER BY id DESC LIMIT 1',
      ['mock_x']
    );
    assert.equal(dbRes.rows.length, 1);
    assert.equal(dbRes.rows[0].platform, 'mock_x');
    assert.equal(dbRes.rows[0].content, content);
  });

  it('calling runPublishFlow with mock_linkedin succeeds and creates a mock_linkedin log row', async () => {
    const content = 'Test LinkedIn post content via mock LinkedIn adapter #Probe6';
    const result = await runPublishFlow('mock_linkedin', content);

    assert.equal(result.success, true);
    assert.match(result.external_id, /^mock_linkedin_\d+$/);
    assert.equal(result.detail.simulated, true);
    assert.equal(result.detail.platform, 'mock_linkedin');

    // Query mock_publish_log in database to verify persistence
    const dbRes = await pool.query(
      'SELECT * FROM mock_publish_log WHERE platform = $1 ORDER BY id DESC LIMIT 1',
      ['mock_linkedin']
    );
    assert.equal(dbRes.rows.length, 1);
    assert.equal(dbRes.rows[0].platform, 'mock_linkedin');
    assert.equal(dbRes.rows[0].content, content);
  });

  it('throws a clean error when an unsupported platform key is requested', () => {
    assert.throws(
      () => getPublisher('unknown_platform'),
      /No publisher adapter registered for platform: 'unknown_platform'/
    );
  });

  it('TelegramPublisher returns uniform error shape without throwing on invalid credentials', async () => {
    // Unit test Telegram error resilience using invalid token instance without hitting real API
    const { TelegramPublisher } = await import('../src/adapters/TelegramPublisher.js');
    const dummyPublisher = new TelegramPublisher(null, null);
    const res = await dummyPublisher.publish('Test message');

    assert.equal(res.success, false);
    assert.equal(res.external_id, null);
    assert.ok(res.detail.error);
  });
});
