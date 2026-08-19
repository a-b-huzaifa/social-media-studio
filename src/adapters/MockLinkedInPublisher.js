import { pool } from '../db.js';
import { SocialPublisher } from './SocialPublisher.js';

/**
 * Concrete SocialPublisher mock adapter for LinkedIn.
 * Simulates publication by recording entries into mock_publish_log table.
 */
export class MockLinkedInPublisher extends SocialPublisher {
  /**
   * Simulates publishing an article/update to LinkedIn.
   * 
   * @param {string} content - Post content
   * @returns {Promise<{ success: boolean, external_id: string | null, detail: object }>}
   */
  async publish(content) {
    try {
      const query = `
        INSERT INTO mock_publish_log (platform, content)
        VALUES ('mock_linkedin', $1)
        RETURNING id, platform, content, created_at
      `;
      const result = await pool.query(query, [content]);
      const row = result.rows[0];

      return {
        success: true,
        external_id: `mock_linkedin_${row.id}`,
        detail: {
          simulated: true,
          platform: 'mock_linkedin',
          preview: content,
          logged_id: row.id,
          timestamp: row.created_at
        }
      };
    } catch (error) {
      return {
        success: false,
        external_id: null,
        detail: {
          error: error.message,
          platform: 'mock_linkedin'
        }
      };
    }
  }
}

export default MockLinkedInPublisher;
