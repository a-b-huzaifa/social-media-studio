/**
 * Base abstract class defining the uniform SocialPublisher interface.
 * 
 * In accordance with the Dependency Inversion Principle, business logic
 * and scheduling workers only depend on this interface, never on concrete
 * adapter implementations.
 * 
 * Required Return Shape:
 * {
 *   success: boolean,
 *   external_id: string | null,
 *   detail: object
 * }
 */
export class SocialPublisher {
  /**
   * Publishes content to the designated social channel.
   * 
   * @param {string} content - Final approved post content to publish
   * @returns {Promise<{ success: boolean, external_id: string | null, detail: object }>}
   */
  async publish(content) {
    throw new Error(`SocialPublisher.publish() must be implemented by subclass: ${this.constructor.name}`);
  }
}

export default SocialPublisher;
