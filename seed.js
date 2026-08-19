import { pool } from './src/db.js';

async function seed() {
  const examplePost = {
    source_type: 'markdown',
    source_url: 'https://engineering.example.com/posts/mastering-distributed-task-queues',
    title: 'Mastering Distributed Task Queues and Exactly-Once Semantics',
    content: `# Mastering Distributed Task Queues and Exactly-Once Semantics

Distributed background jobs are the backbone of modern cloud applications, handling everything from video encoding to multi-platform notification delivery. However, designing reliable asynchronous pipelines introduces severe concurrency and fault-tolerance challenges.

## The Idempotency Imperative
In distributed systems, networks fail, servers reboot unexpectedly, and timeout thresholds get crossed while downstream operations succeed. Because achieving physical "exactly-once" delivery across network boundaries is impossible under arbitrary network partitions, systems achieve logical exactly-once execution through at-least-once delivery coupled with idempotent consumers.

By attaching unique idempotency keys to individual execution slots and storing state transitions inside atomic database transactions, workers can safely retry transient failures without producing duplicate side-effects.

## Worker Leases and State Transitions
A resilient task poller must implement row-level locking (e.g., SELECT ... FOR UPDATE SKIP LOCKED) to prevent competing worker instances from contending for the same pending job. Combined with exponential backoff and explicit audit logs of each attempt, distributed queues achieve enterprise-grade reliability.`
  };

  try {
    console.log('Seeding initial blog post...');
    const result = await pool.query(
      `INSERT INTO posts (source_type, source_url, title, content)
       VALUES ($1, $2, $3, $4)
       RETURNING id, title, source_type, created_at`,
      [examplePost.source_type, examplePost.source_url, examplePost.title, examplePost.content]
    );

    console.log('Seed post created successfully:');
    console.log(result.rows[0]);
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
