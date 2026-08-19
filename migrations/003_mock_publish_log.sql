-- Migration: 003_mock_publish_log.sql
-- Description: Create mock_publish_log table to store simulated publish events for mock adapters

CREATE TABLE IF NOT EXISTS mock_publish_log (
    id SERIAL PRIMARY KEY,
    platform VARCHAR(50) NOT NULL CHECK (platform IN ('mock_x', 'mock_linkedin')),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mock_publish_log_platform ON mock_publish_log(platform);
