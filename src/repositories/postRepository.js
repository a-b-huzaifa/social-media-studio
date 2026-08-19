import { pool } from '../db.js';

/**
 * Inserts a new post into the database.
 * 
 * @param {string} sourceType - 'url' or 'markdown'
 * @param {string|null} sourceUrl - Source URL if available
 * @param {string} content - Extracted text or markdown content
 * @param {string} title - Title of the post
 * @returns {Promise<Object>} Created post record
 */
export async function createPost(sourceType, sourceUrl, content, title) {
  const query = `
    INSERT INTO posts (source_type, source_url, content, title)
    VALUES ($1, $2, $3, $4)
    RETURNING id, source_type, source_url, content, title, created_at
  `;
  const values = [sourceType, sourceUrl || null, content, title];
  const result = await pool.query(query, values);
  return result.rows[0];
}

/**
 * Retrieves a post by its ID.
 * 
 * @param {number|string} id - Post ID
 * @returns {Promise<Object|null>} Post record or null if not found
 */
export async function getPostById(id) {
  const query = `
    SELECT id, source_type, source_url, content, title, created_at
    FROM posts
    WHERE id = $1
  `;
  const result = await pool.query(query, [id]);
  return result.rows[0] || null;
}
