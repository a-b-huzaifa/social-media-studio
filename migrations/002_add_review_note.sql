-- Migration: 002_add_review_note.sql
-- Description: Add review_note column to variants table for reviewer feedback

ALTER TABLE variants
ADD COLUMN IF NOT EXISTS review_note TEXT;
