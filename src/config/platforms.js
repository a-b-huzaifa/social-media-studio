/**
 * Platform Constraint Profiles
 * 
 * Defines the validation and generation constraints for each supported social platform.
 * These rules will be enforced during variant generation, manual editing, and pre-publish validation.
 */
export const PLATFORM_CONSTRAINTS = {
  // Telegram: Long-form messaging suited for community channels and newsletters
  telegram: {
    // max_length: Standard character limit for a single Telegram message payload
    max_length: 4096,
    // tone: Conversational, community-focused, and narrative style
    tone: 'casual',
    // max_hashtags: Maximum recommended hashtags to prevent channel notification spam
    max_hashtags: 5
  },

  // Mock X (formerly Twitter): Micro-blogging focused on concise hooks and brevity
  mock_x: {
    // max_length: Strict character limit per individual post/tweet
    max_length: 280,
    // tone: High-impact, punchy, and direct call-to-attention
    tone: 'punchy',
    // max_hashtags: Strict limit to avoid algorithmic dilution and character waste
    max_hashtags: 3
  },

  // Mock LinkedIn: Professional B2B thought-leadership network
  mock_linkedin: {
    // max_length: Standard character limit for organic LinkedIn status updates
    max_length: 3000,
    // tone: Industry-focused, insight-driven, and professional thought leadership
    tone: 'professional',
    // max_hashtags: Maximum relevant topic hashtags for discovery without appearing spammy
    max_hashtags: 5
  }
};

export default PLATFORM_CONSTRAINTS;
