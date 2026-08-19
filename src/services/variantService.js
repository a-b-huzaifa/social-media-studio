import { PLATFORM_CONSTRAINTS } from '../config/platforms.js';

/**
 * Strips common markdown markers to create clean readable plain text.
 */
function cleanMarkdownText(markdown) {
  return markdown
    .replace(/^#+\s+/gm, '') // Remove heading symbols
    .replace(/\*\*(.*?)\*\*/g, '$1') // Remove bold
    .replace(/\*(.*?)\*/g, '$1') // Remove italic
    .replace(/__(.*?)__/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`{1,3}(.*?)`{1,3}/gs, '$1') // Remove code blocks
    .replace(/^>\s+/gm, '') // Remove blockquotes
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Convert markdown links to text
    .trim();
}

/**
 * Derives a clean excerpt that cuts cleanly at sentence/word boundaries.
 */
function getExcerpt(text, targetLength) {
  if (text.length <= targetLength) return text;
  const cut = text.substring(0, targetLength);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.substring(0, lastSpace) : cut) + '...';
}

/**
 * Generates platform-tailored copy using deterministic templates
 * aligned with each platform's constraint profile.
 * 
 * @param {Object} post - Post object ({ title, content })
 * @param {string} platform - Platform key ('telegram' | 'mock_x' | 'mock_linkedin')
 * @returns {string} Platform-specific formatted text
 */
export function generateVariant(post, platform) {
  const cleanBody = cleanMarkdownText(post.content || '');
  const title = post.title || 'Tech Update';

  switch (platform) {
    case 'mock_x': {
      // Limit to ~230 chars to leave space for hashtags while strictly staying under 280 chars
      const excerpt = getExcerpt(cleanBody, 220);
      const hashtags = '#Tech #Dev #Systems';
      return `${excerpt}\n\n${hashtags}`;
    }

    case 'mock_linkedin': {
      // Professional framing with multi-paragraph summary and discussion hook
      const header = `💼 Industry Insights: ${title}\n\n`;
      const footer = `\n\nWhat are your thoughts on this architecture? Let's discuss below!\n\n#Engineering #Cloud #SoftwareArchitecture #DevOps #Innovation`;
      const availableLength = 3000 - header.length - footer.length;
      const excerpt = getExcerpt(cleanBody, Math.max(availableLength, 500));
      return `${header}${excerpt}${footer}`;
    }

    case 'telegram': {
      // Community channel broadcast with rich formatting and takeaways
      const header = `📢 ${title}\n\n`;
      const footer = `\n\n🔗 Follow along for more deep dives!\n\n#DevCommunity #SoftwareEngineering #Architecture #Backend #Tech`;
      const availableLength = 4096 - header.length - footer.length;
      const excerpt = getExcerpt(cleanBody, Math.max(availableLength, 800));
      return `${header}${excerpt}${footer}`;
    }

    default:
      throw new Error(`Unsupported platform for generation: ${platform}`);
  }
}

/**
 * Validates variant copy against the platform's constraint profile.
 * Checks maximum length and hashtag counts.
 * 
 * @param {string} content - Variant text content
 * @param {string} platform - Target platform key
 * @returns {{ valid: boolean, reason?: string }} Validation result
 */
export function validateVariant(content, platform) {
  const profile = PLATFORM_CONSTRAINTS[platform];
  if (!profile) {
    return {
      valid: false,
      reason: `Unknown platform: '${platform}'. Supported platforms: ${Object.keys(PLATFORM_CONSTRAINTS).join(', ')}`
    };
  }

  // 1. Validate character length
  if (content.length > profile.max_length) {
    return {
      valid: false,
      reason: `Content is ${content.length} characters, exceeds ${platform} limit of ${profile.max_length}`
    };
  }

  // 2. Validate hashtag count (occurrences of # followed by word characters or count of '#' occurrences)
  const hashtagMatches = content.match(/#\w+/g) || [];
  const hashtagCount = hashtagMatches.length;

  if (hashtagCount > profile.max_hashtags) {
    return {
      valid: false,
      reason: `Hashtag count is ${hashtagCount}, exceeds ${platform} limit of ${profile.max_hashtags}`
    };
  }

  return { valid: true };
}
