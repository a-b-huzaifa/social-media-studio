# Social Media Studio — Build Log & Agent Collaboration Record

This log documents the iterative engineering stages, architectural decisions, and agent-assisted problem resolutions throughout the development of **Social Media Studio**.

---

## Stage 1: Design & Persistence Setup
- **Goal**: Formulate the architectural blueprint and establish the foundational PostgreSQL schema without API or publishing code.
- **Implemented**:
  - `DESIGN.md`: Problem definition, relational data models, REST route signatures, ASCII layered architecture diagram, and explicit non-goals.
  - `migrations/001_init.sql`: Tables for `posts`, `variants`, `schedule_slots`, and `publish_attempts` with indexes, foreign key cascades, and unique constraints.
  - `src/config/platforms.js`: Structured constraint profiles (`max_length`, `tone`, `max_hashtags`).
  - `src/db.js`: Configured `pg` Pool using `DATABASE_URL`.
  - `migrate.js` & `seed.js`: Initial migration executor and seed data populating a distributed systems article.
- **Issues & Corrections**:
  - Local Postgres instance required `social_studio` database creation, resolved automatically via scripted database initialization.

---

## Stage 2: Ingestion & Platform Constraint Enforcement (Probe 2)
- **Goal**: Ingest blog posts from URLs or Markdown and generate platform-tailored variants while strictly blocking non-compliant copy before it can ever be stored.
- **Implemented**:
  - `src/services/ingestService.js`: Zod schema validating mutually exclusive `url` or `markdown` inputs. Lightweight HTML text/title parser.
  - `src/services/variantService.js`: Deterministic templates for platform adaptations and `validateVariant()` enforcing character and hashtag limits with human-readable error reasons.
  - `src/routes/generateVariants.js`: Evaluates variants against constraint profiles; valid variants are stored with status `draft`, while rule-breaking variants are returned under a `blocked` array and **never persisted to the database**.
  - `tests/variantValidation.test.js`: 11 unit and integration tests confirming validation and database exclusion.

---

## Stage 3: Human Review Workflow & Pre-Approval Editing
- **Goal**: Establish the human review gate ensuring only vetted copy moves forward, and enable pre-approval copy adjustments.
- **Implemented**:
  - `migrations/002_add_review_note.sql`: Added `review_note` column to `variants`.
  - `migrate.js`: Upgraded to discover and run all `.sql` migrations in ascending sequence.
  - `src/routes/reviewVariants.js`:
    - `GET /variants?status=draft`: Filtered listing with parent post title.
    - `GET /variants/:id`: Full variant detail alongside raw source post content for reviewer comparison.
    - `POST /variants/:id/approve` & `POST /variants/:id/reject`: Enforces single-direction workflow state transitions (rejects repeated decisions with 400).
    - `PATCH /variants/:id`: Permits copy editing on `draft` variants, strictly re-running `validateVariant` before updating PostgreSQL.
  - `tests/reviewWorkflow.test.js`: 11 integration tests covering approval/rejection state guards and edit re-validation.

---

## Stage 4: Adapter Architecture & Decoupling (Probe 6)
- **Goal**: Decouple domain logic from concrete social network platforms using the `SocialPublisher` interface and factory pattern.
- **Implemented**:
  - `src/adapters/SocialPublisher.js`: Abstract base class enforcing uniform `{ success, external_id, detail }` return contract.
  - `src/adapters/MockXPublisher.js` & `src/adapters/MockLinkedInPublisher.js`: Mock adapters logging simulated publish events to `mock_publish_log`.
  - `src/adapters/publisherFactory.js`: The sole module aware of concrete adapter classes.
  - `tests/adapterSwap.test.js`: Demonstrated polymorphic swapping via `runPublishFlow` with zero concrete adapter references in caller code.

---

## Stage 4 Revision: Telegram to Discord Adapter Migration
- **Issue Encountered**: The user's ISP blocked Telegram API access (`ECONNRESET`), preventing live Telegram testing.
- **Correction Applied**:
  - Replaced `TelegramPublisher` with `DiscordPublisher` using Discord Webhooks with `?wait=true` to retrieve real snowflake message IDs.
  - Renamed platform key to `discord` across `platforms.js` (adjusted `max_length` to 2000), `variantService.js`, and test suites.
  - Created `migrations/004_update_platform_constraint.sql` to update PostgreSQL check constraints and migrate existing rows.
  - Fixed SQL migration ordering (dropping check constraint before updating rows, then adding new constraint).
  - Verified live Discord publish returning message ID `1539749403647152128`.

---

## Stage 6: Idempotent Scheduling & Atomic Claiming (Probe 5)
- **Goal**: Guarantee exactly-once publication under retries, timeouts, and concurrent workers.
- **Implemented**:
  - `src/repositories/scheduleRepository.js`:
    - `createScheduleSlot`: Generates unique `idempotency_key` and handles conflicts by returning the existing slot.
    - `claimSlot`: Atomic CAS operation (`UPDATE schedule_slots SET status = 'processing', attempts = attempts + 1 WHERE id = $1 AND status = 'pending' RETURNING *`).
  - `src/services/schedulerService.js`:
    - `scheduleVariant`: Strictly enforces approval gate (rejects non-approved variants with 400).
    - `processSlot`: Safe against duplicate execution ticks.
  - `tests/idempotentPublish.test.js`: Proves unapproved variant rejection, slot deduplication, concurrent atomic claims, and exactly-once execution.

---

## Stage 7: Durable Sequential Polling Worker & Audit History
- **Goal**: Implement background worker loop with crash-safe resumption and complete audit trail.
- **Implemented**:
  - `src/jobs/worker.js`: Sequential polling worker (`pollDueSlots`, `startWorker`, `stopWorker`) ensuring deterministic crash recovery.
  - `src/routes/publishHistory.js`: `GET /publish-history` and `GET /variants/:id/history` exposing chronological attempt history.
  - `src/index.js`: Mounted history router and initialized worker on application boot.
  - `tests/workerResilience.test.js`: Proves worker crash mid-batch excludes completed slots upon restart, producing zero duplicate posts.

---

## Summary of Verification & Quality Metrics
- **Total Automated Tests**: 38 / 38 passing across 5 test suites.
- **Zero Decoupling Leaks**: Concrete adapter classes isolated exclusively to `src/adapters/`.
- **Zero Duplicate Side Effects**: Proven via atomic claiming and durable slot exclusion.
