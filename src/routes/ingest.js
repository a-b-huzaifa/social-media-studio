import { Router } from 'express';
import { ingestPost } from '../services/ingestService.js';
import { ZodError } from 'zod';

const router = Router();

/**
 * POST /posts/ingest
 * 
 * Ingests content from either a URL or a markdown string.
 */
router.post('/posts/ingest', async (req, res, next) => {
  try {
    const post = await ingestPost(req.body);
    return res.status(201).json(post);
  } catch (error) {
    if (error instanceof ZodError || error.name === 'ZodError') {
      return res.status(400).json({
        error: 'Validation failed',
        details: error.issues ? error.issues.map(i => i.message) : [error.message]
      });
    }

    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }

    return next(error);
  }
});

export default router;
