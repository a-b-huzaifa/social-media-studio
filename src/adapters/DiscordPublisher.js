import fetch from 'node-fetch';
import { SocialPublisher } from './SocialPublisher.js';

/**
 * Concrete SocialPublisher adapter for Discord channels using webhooks.
 * Sends messages directly to DISCORD_WEBHOOK_URL with ?wait=true
 * to receive the created message object and its snowflake ID.
 */
export class DiscordPublisher extends SocialPublisher {
  constructor(webhookUrl = process.env.DISCORD_WEBHOOK_URL) {
    super();
    this.webhookUrl = webhookUrl;
  }

  /**
   * Publishes message to the configured Discord webhook.
   * Enforces Discord's 2000 character limit via clean truncation.
   * 
   * @param {string} content - Message text
   * @returns {Promise<{ success: boolean, external_id: string | null, detail: object }>}
   */
  async publish(content) {
    if (!this.webhookUrl) {
      return {
        success: false,
        external_id: null,
        detail: {
          error: 'Missing Discord configuration: DISCORD_WEBHOOK_URL not set in environment'
        }
      };
    }

    // Discord message content max length is 2000 characters
    let postContent = content;
    let wasTruncated = false;

    if (postContent && postContent.length > 2000) {
      postContent = postContent.substring(0, 1997) + '...';
      wasTruncated = true;
    }

    // Append ?wait=true so Discord returns the created message JSON payload (including message ID)
    const separator = this.webhookUrl.includes('?') ? '&' : '?';
    const endpoint = `${this.webhookUrl}${separator}wait=true`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          content: postContent
        })
      });

      const responseText = await response.text();
      let responseData;
      try {
        responseData = JSON.parse(responseText);
      } catch {
        responseData = { raw: responseText };
      }

      if (response.ok && responseData?.id) {
        return {
          success: true,
          external_id: String(responseData.id),
          detail: {
            ...responseData,
            ...(wasTruncated ? { truncated: true, original_length: content.length } : {})
          }
        };
      }

      return {
        success: false,
        external_id: null,
        detail: {
          statusCode: response.status,
          discordError: responseData,
          ...(wasTruncated ? { truncated: true, original_length: content.length } : {})
        }
      };
    } catch (error) {
      return {
        success: false,
        external_id: null,
        detail: {
          networkError: error.message,
          code: error.code || 'NETWORK_FAILURE'
        }
      };
    }
  }
}

export default DiscordPublisher;
