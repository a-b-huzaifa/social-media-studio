-- Migration: 001_init.sql
-- Description: Create initial schema for Social Media Studio

-- Posts: Root source content (blog posts / articles)
CREATE TABLE IF NOT EXISTS posts (
    id SERIAL PRIMARY KEY,
    source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('url', 'markdown')),
    source_url TEXT,
    content TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Variants: Platform-tailored copy variations derived from root posts
CREATE TABLE IF NOT EXISTS variants (
    id SERIAL PRIMARY KEY,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL CHECK (platform IN ('telegram', 'mock_x', 'mock_linkedin')),
    content TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected', 'published')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Schedule Slots: Queued publication time windows for approved variants
CREATE TABLE IF NOT EXISTS schedule_slots (
    id SERIAL PRIMARY KEY,
    variant_id INTEGER NOT NULL UNIQUE REFERENCES variants(id) ON DELETE CASCADE,
    scheduled_for TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    idempotency_key VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Publish Attempts: Execution audit log capturing every publishing attempt
CREATE TABLE IF NOT EXISTS publish_attempts (
    id SERIAL PRIMARY KEY,
    schedule_slot_id INTEGER NOT NULL REFERENCES schedule_slots(id) ON DELETE CASCADE,
    platform VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failure')),
    response_detail JSONB,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for performance & query optimization
CREATE INDEX IF NOT EXISTS idx_variants_post_id ON variants(post_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_schedule_slots_variant_id ON schedule_slots(variant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_schedule_slots_idempotency_key ON schedule_slots(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_schedule_slots_status ON schedule_slots(status);
CREATE INDEX IF NOT EXISTS idx_schedule_slots_polling ON schedule_slots(status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_publish_attempts_schedule_slot_id ON publish_attempts(schedule_slot_id);
