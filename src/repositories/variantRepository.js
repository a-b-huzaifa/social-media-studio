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
    RETURNING id, post_id, platform, content, status, created_at, updated_at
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
    SELECT id, post_id, platform, content, status, created_at, updated_at
    FROM variants
    WHERE id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}

/**
 * Retrieves all variants for a given post ID.
 * 
 * @param {number|string} postId - Post ID
 * @returns {Promise<Array<Object>>} List of variant records
 */
export async function getVariantsByPostId(postId) {
  const query = `
    SELECT id, post_id, platform, content, status, created_at, updated_at
    FROM variants
    WHERE post_id = $1
    ORDER BY id ASC
  `;
  const result = await pool.query(query, [postId]);
  return result.rows;
}

/**
 * Updates a variant's editorial status.
 * 
 * @param {number|string} id - Variant ID
 * @param {string} status - New status
 * @returns {Promise<Object|null>} Updated variant record or null
 */
export async function updateVariantStatus(id, status) {
  const query = `
    UPDATE variants
    SET status = $2, updated_at = NOW()
    WHERE id = $1
    RETURNING id, post_id, platform, content, status, created_at, updated_at
  `;
  const result = await pool.query(query, [id, status]);
  return result.rows[0] || null;
}
