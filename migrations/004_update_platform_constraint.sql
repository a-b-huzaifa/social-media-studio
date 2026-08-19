-- Migration: 004_update_platform_constraint.sql
-- Description: Update variants platform check constraint from telegram to discord

ALTER TABLE variants DROP CONSTRAINT IF EXISTS variants_platform_check;
UPDATE variants SET platform = 'discord' WHERE platform = 'telegram';
ALTER TABLE variants ADD CONSTRAINT variants_platform_check CHECK (platform IN ('discord', 'mock_x', 'mock_linkedin'));
