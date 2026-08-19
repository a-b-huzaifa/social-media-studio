# Social Media Studio 🚀

**Social Media Studio** is an automated multi-platform social media distribution engine built with Node.js and PostgreSQL. It ingests long-form content (blog posts via URL or raw Markdown) and automatically repurposes it into platform-specific social campaign variants (Discord, X, LinkedIn) while enforcing strict character limits and hashtag constraint profiles. A built-in human review gate ensures only vetted and approved copy moves forward, while an idempotent scheduling engine and background polling worker guarantee that approved variants are published **exactly once**, even across worker crashes, network timeouts, or automatic retries.

---

## Architecture Diagram

```
+-----------------------------------------------------------------------+
|                             HTTP Clients                              |
|                    (Web UI / CLI / curl / Consumers)                  |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                             API Layer                                 |
|                         (Express Router)                              |
|   - Ingestion (/posts/ingest)          - Moderation (/variants/:id)   |
|   - Generation (/variants/generate)    - Scheduling (/schedule)       |
|   - History (/publish-history)         - Diagnostics (/health)        |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                            Service Layer                              |
|   - IngestService: URL HTML extraction & Markdown normalization       |
|   - VariantService: Constraint validation & deterministic formatting  |
|   - SchedulerService: Idempotent slot claiming & execution handler    |
+-----------------------------------------------------------------------+
                    |                                   |
                    v                                   v
+------------------------------------+  +-------------------------------+
|         Background Worker          |  |       Persistence Layer       |
|       (src/jobs/worker.js)         |  |   - PostgreSQL (pg pool)      |
|   - Sequential polling loop (5s)   |  |   - posts, variants,          |
|   - Atomic CAS claim lock          |  |     schedule_slots, attempts  |
|   - Durable crash recovery         |  |     mock_publish_log          |
+------------------------------------+  +-------------------------------+
                    |
                    v
+-----------------------------------------------------------------------+
|                       SocialPublisher Interface                       |
|                 (publish(content) -> Promise)                         |
+-----------------------------------------------------------------------+
            |                           |                       |
            v                           v                       v
+-----------------------+   +-----------------------+   +---------------+
|   DiscordPublisher    |   |     MockXPublisher    |   | MockLinkedIn  |
| (Live Discord Webhook |   | (Simulated network,   |   | Publisher     |
|  channel broadcast)   |   |  audit log entries)   |   | (Simulated)   |
+-----------------------+   +-----------------------+   +---------------+
```

---

## Setup Instructions

### 1. Install Dependencies
```bash
npm install
```

### 2. Start PostgreSQL via Docker
```bash
docker compose up -d
```

### 3. Run Database Migrations
```bash
node migrate.js
```

### 4. Seed Initial Blog Post
```bash
node seed.js
```

### 5. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Ensure your `.env` contains your database connection string and Discord Webhook URL:
```env
DATABASE_URL=postgres://postgres:dev@localhost:5432/social_studio
PORT=3000
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/your_webhook_id/your_webhook_token
```

> **Setting up a Discord Webhook**:
> 1. In your Discord server, open **Server Settings** (or Channel Settings) -> **Integrations** -> **Webhooks**.
> 2. Click **New Webhook**, select your desired channel, and click **Copy Webhook URL**.
> 3. Paste the URL into `DISCORD_WEBHOOK_URL` in `.env`.

### 6. Start Application & Background Worker
```bash
npm start
```
The server will boot on port `3000` and automatically start the background scheduler worker.

---

## Full Demo Lifecycle Walkthrough (curl)

Follow this step-by-step lifecycle from ingestion to live publication:

### 1. Ingest Raw Content
```bash
curl -X POST http://localhost:3000/posts/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "markdown": "# Zero Downtime Deployments\n\nBlue-green deployments ensure zero customer downtime by routing production traffic between identical staging and production environments."
  }'
```
*Response: 201 Created with post ID `1`.*

---

### 2. Generate Platform Variants & Enforce Constraints
Generate copy for Discord, Mock X, and Mock LinkedIn:
```bash
curl -X POST http://localhost:3000/posts/1/variants/generate \
  -H "Content-Type: application/json" \
  -d '{
    "platforms": ["discord", "mock_x", "mock_linkedin"]
  }'
```
*Response: 201 Created with `created` variants in `draft` status.*

#### Constraint Enforcement Demonstration (Probe 2 Proof):
If a post exceeds a platform's limits (or an edit violates constraints), it is **blocked in memory and never written to the database**:
```json
{
  "created": [
    { "id": 1, "platform": "discord", "status": "draft" }
  ],
  "blocked": [
    { "platform": "mock_x", "reason": "Content is 312 characters, exceeds mock_x limit of 280" }
  ]
}
```

---

### 3. Review & Moderate Variants (Human Review Gate)
List all variants currently awaiting review:
```bash
curl http://localhost:3000/variants?status=draft
```

View variant details alongside source article content:
```bash
curl http://localhost:3000/variants/1
```

Approve the variant (e.g. ID `1`):
```bash
curl -X POST http://localhost:3000/variants/1/approve
```
*Response: Variant status transitions to `approved`.*

---

### 4. Schedule for Publication
Schedule the approved variant with a timestamp:
```bash
curl -X POST http://localhost:3000/variants/1/schedule \
  -H "Content-Type: application/json" \
  -d '{
    "scheduled_for": "2026-08-20T00:00:00.000Z"
  }'
```
*Response: 201 Created with schedule slot in `pending` status.*

---

### 5. Inspect Publication & Audit Trail
Wait 5 seconds for the background worker to poll and execute the due slot. Then inspect the audit history:
```bash
curl http://localhost:3000/publish-history
```
*Response shows the live Discord publish with its external snowflake message ID (`external_id: "1539749403647152128"`).*

---

### 6. Demonstrate Adapter Swapping (Probe 6 Proof)
Approve and schedule a `mock_x` variant (e.g. ID `2`):
```bash
curl -X POST http://localhost:3000/variants/2/approve
curl -X POST http://localhost:3000/variants/2/schedule -H "Content-Type: application/json" -d '{}'
```
Inspect `GET /publish-history`: The worker used the exact same `SocialPublisher` interface, recording `mock_x_1` into `mock_publish_log` with zero business logic differences.

---

## Idempotency & Exactly-Once Delivery Guarantee

In distributed environments, server reboots, network timeouts, and duplicate queue triggers can easily cause accidental double-posting. **Social Media Studio guarantees exactly-once side effects** through three architectural defenses:

1. **Unique Idempotency Keys**: Every variant is constrained to a single active `schedule_slot` via database unique constraints on `variant_id` and `idempotency_key`. Repeating a schedule request returns the existing slot idempotently without creating duplicates.
2. **Atomic Compare-And-Swap Claiming (`claimSlot`)**:
   ```sql
   UPDATE schedule_slots
   SET status = 'processing', attempts = attempts + 1
   WHERE id = $1 AND status = 'pending'
   RETURNING *;
   ```
   If two worker processes (or overlapping intervals) attempt to process the same slot simultaneously, only **one** transaction succeeds. The competing transaction receives zero rows and skips execution immediately.
3. **Audit Log Persistence**: Every publish invocation records its raw payload or error in `publish_attempts`, ensuring complete observability.

---

## Limitations & Production Considerations

- **Mock Social Networks**: To satisfy the capstone scope without requiring real OAuth access, **X** and **LinkedIn** utilize simulated mock adapters (`MockXPublisher`, `MockLinkedInPublisher`) that log to `mock_publish_log`. **Discord** is implemented as a live external adapter.
- **Copy Generation**: Deterministic rule-based templates are used for copy adaptation. For production workloads, template engines can be seamlessly augmented with an LLM prompt pipeline.
- **Media Support**: The scope is strictly text/markdown ingestion and copy adaptation; image resizing and video encoding are not supported.
- **Single-Worker Polling**: The current worker runs an in-process sequential polling loop (`setInterval`). For horizontal multi-node production clusters, worker concurrency should be backed by Redis Redlock or a dedicated distributed queue like BullMQ / pg-boss.

---

## Test Suite Execution

Run all 38 automated tests across all 5 test suites:
```bash
npm test
```
All tests validate constraint profiles, review state machines, adapter decoupling, atomic slot claiming, and crash recovery.
