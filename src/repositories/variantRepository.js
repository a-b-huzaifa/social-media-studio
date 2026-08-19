import { pool } from '../db.js';

/**
 * Inserts a new variant for a post.
 * 
 * @param {number|string} postId - Root post ID
 * @param {string} platform - 'telegram' | 'mock_x' | 'mock_linkedin'
 * @param {string} content - Variant text content
 * @param {string} status - Initial status ('draft' | 'approved' | 'rejected' | 'published')
 * @returns {Promise<Object>} Created variant record
 */
export async function createVariant(postId, platform, content, status = 'draft') {
  const query = `
    INSERT INTO variants (post_id, platform, content, status)
    VALUES ($1, $2, $3, $4)
    RETURNING id, post_id, platform, content, status, review_note, created_at, updated_at
  `;
  const values = [postId, platform, content, status];
  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Retrieves a variant by its ID.
 * 
 * @param {number|string} id - Variant ID
 * @returns {Promise<Object|null>} Variant record or null
 */
export async function getVariantById(id) {
  const query = `
    SELECT id, post_id, platform, content, status, review_note, created_at, updated_at
    FROM variants
    WHERE id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

/**
 * Retrieves a variant with full parent post information for reviewer comparison.
 * 
 * @param {number|string} id - Variant ID
 * @returns {Promise<Object|null>} Combined variant and post details
 */
export async function getVariantWithPost(id) {
  const query = `
    SELECT 
      v.id,
      v.post_id,
      v.platform,
      v.content,
      v.status,
      v.review_note,
      v.created_at,
      v.updated_at,
      p.title AS post_title,
      p.content AS post_content,
      p.source_type AS post_source_type,
      p.source_url AS post_source_url
    FROM variants v
    JOIN posts p ON v.post_id = p.id
    WHERE v.id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

/**
 * Retrieves all variants with parent post title, optionally filtered by status.
 * 
 * @param {string|null} status - Optional status filter
 * @returns {Promise<Array<Object>>} List of variant records with post_title
 */
export async function listVariants(status = null) {
  let query = `
    SELECT 
      v.id,
      v.post_id,
      v.platform,
      v.content,
      v.status,
      v.review_note,
      v.created_at,
      v.updated_at,
      p.title AS post_title
    FROM variants v
    JOIN posts p ON v.post_id = p.id
  `;
  const values = [];

  if (status) {
    query += ` WHERE v.status = $1`;
    values.push(status);
  }

  query += ` ORDER BY v.id ASC`;

  const result = await pool.query(query, values);
  return result.rows;
}

/**
 * Retrieves all variants for a given post ID.
 * 
 * @param {number|string} postId - Post ID
 * @returns {Promise<Array<Object>>} List of variant records
 */
export async function getVariantsByPostId(postId) {
  const query = `
    SELECT id, post_id, platform, content, status, review_note, created_at, updated_at
    FROM variants
    WHERE post_id = $1
    ORDER BY id ASC
  `;
  const result = await pool.query(query, [postId]);
  return result.rows;
}

/**
 * Updates a variant's editorial status and optional review note.
 * 
 * @param {number|string} id - Variant ID
 * @param {string} status - New status
 * @param {string|null} reviewNote - Optional reviewer note
 * @returns {Promise<Object|null>} Updated variant record or null
 */
export async function updateVariantStatus(id, status, reviewNote = null) {
  const query = `
    UPDATE variants
    SET status = $2, review_note = COALESCE($3, review_note), updated_at = NOW()
    WHERE id = $1
    RETURNING id, post_id, platform, content, status, review_note, created_at, updated_at
  `;
  const result = await pool.query(query, [id, status, reviewNote]);
  return result.rows[0] || null;
}

/**
 * Updates the content of a variant.
 * 
 * @param {number|string} id - Variant ID
 * @param {string} content - New content
 * @returns {Promise<Object|null>} Updated variant record or null
 */
export async function updateVariantContent(id, content) {
  const query = `
    UPDATE variants
    SET content = $2, updated_at = NOW()
    WHERE id = $1
    RETURNING id, post_id, platform, content, status, review_note, created_at, updated_at
  `;
  const result = await pool.query(query, [id, content]);
  return result.rows[0] || null;
}
