import { DiscordPublisher } from './DiscordPublisher.js';
import { MockXPublisher } from './MockXPublisher.js';
import { MockLinkedInPublisher } from './MockLinkedInPublisher.js';

/**
 * Registry mapping platform keys to concrete adapter instances.
 * This factory function is the ONLY place in the codebase that knows
 * about concrete adapter classes.
 */
const publisherInstances = {
  discord: new DiscordPublisher(),
  mock_x: new MockXPublisher(),
  mock_linkedin: new MockLinkedInPublisher()
};

/**
 * Returns the SocialPublisher adapter for the specified platform.
 * 
 * @param {string} platformKey - 'discord' | 'mock_x' | 'mock_linkedin'
 * @returns {import('./SocialPublisher.js').SocialPublisher}
 */
export function getPublisher(platformKey) {
  const publisher = publisherInstances[platformKey];
  if (!publisher) {
    throw new Error(`No publisher adapter registered for platform: '${platformKey}'`);
  }
  return publisher;
}

export default getPublisher;
