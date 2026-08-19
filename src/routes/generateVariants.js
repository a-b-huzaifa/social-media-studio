import { Router } from 'express';
import { getPostById } from '../repositories/postRepository.js';
import { createVariant } from '../repositories/variantRepository.js';
import { generateVariant, validateVariant } from '../services/variantService.js';
import { PLATFORM_CONSTRAINTS } from '../config/platforms.js';

const router = Router({ mergeParams: true });

const KNOWN_PLATFORMS = new Set(Object.keys(PLATFORM_CONSTRAINTS));

/**
 * POST /posts/:id/variants/generate
 * 
 * Generates platform-specific variants for a post, runs constraint validation,
 * stores valid variants in 'draft' status, and returns blocked variants without saving.
 */
router.post('/posts/:id/variants/generate', async (req, res, next) => {
  try {
    const postId = parseInt(req.params.id, 10);
    if (isNaN(postId)) {
      return res.status(400).json({ error: 'Invalid post ID' });
    }

    const { platforms } = req.body || {};

    if (!Array.isArray(platforms) || platforms.length === 0) {
      return res.status(400).json({
        error: 'Validation failed',
        message: 'Request body must include a non-empty "platforms" array'
      });
    }

    // Validate that all requested platforms are known
    for (const platform of platforms) {
      if (!KNOWN_PLATFORMS.has(platform)) {
        return res.status(400).json({
          error: 'Unknown platform requested',
          message: `Platform '${platform}' is not recognized. Supported platforms: ${Array.from(KNOWN_PLATFORMS).join(', ')}`
        });
      }
    }

    // Load root post
    const post = await getPostById(postId);
    if (!post) {
      return res.status(404).json({ error: `Post with ID ${postId} not found` });
    }

    const created = [];
    const blocked = [];

    // Process each platform
    for (const platform of platforms) {
      try {
        const content = generateVariant(post, platform);
        const validation = validateVariant(content, platform);

        if (validation.valid) {
          const variant = await createVariant(post.id, platform, content, 'draft');
          created.push(variant);
        } else {
          // Rule-breaking variants are NEVER persisted to the database
          blocked.push({
            platform,
            reason: validation.reason
          });
        }
      } catch (genError) {
        blocked.push({
          platform,
          reason: genError.message
        });
      }
    }

    return res.status(201).json({
      created,
      blocked
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
