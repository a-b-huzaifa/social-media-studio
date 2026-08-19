import fetch from 'node-fetch';
import { SocialPublisher } from './SocialPublisher.js';

/**
 * Concrete SocialPublisher adapter for Telegram channels.
 * Broadcasts messages via the official Telegram Bot API (sendMessage).
 */
export class TelegramPublisher extends SocialPublisher {
  constructor(botToken = process.env.TELEGRAM_BOT_TOKEN, chatId = process.env.TELEGRAM_CHAT_ID) {
    super();
    this.botToken = botToken;
    this.chatId = chatId;
  }

  /**
   * Publishes message to the configured Telegram channel.
   * 
   * @param {string} content - Message text
   * @returns {Promise<{ success: boolean, external_id: string | null, detail: object }>}
   */
  async publish(content) {
    if (!this.botToken || !this.chatId) {
      return {
        success: false,
        external_id: null,
        detail: {
          error: 'Missing Telegram configuration: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set'
        }
      };
    }

    const endpoint = `https://api.telegram.org/bot${this.botToken}/sendMessage`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: this.chatId,
          text: content
        })
      });

      const data = await response.json();

      if (response.ok && data.ok && data.result) {
        return {
          success: true,
          external_id: String(data.result.message_id),
          detail: data.result
        };
      }

      return {
        success: false,
        external_id: null,
        detail: {
          statusCode: response.status,
          telegramError: data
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

export default TelegramPublisher;
