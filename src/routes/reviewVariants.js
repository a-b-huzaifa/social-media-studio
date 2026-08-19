import { Router } from 'express';
import {
  getVariantById,
  getVariantWithPost,
  listVariants,
  updateVariantStatus,
  updateVariantContent
} from '../repositories/variantRepository.js';
import { validateVariant } from '../services/variantService.js';

const router = Router();

/**
 * GET /variants
 * 
 * Lists variants with their parent post title, optionally filtered by status.
 * Example: /variants?status=draft
 */
router.get('/variants', async (req, res, next) => {
  try {
    const { status } = req.query;
    const variants = await listVariants(status || null);
    return res.status(200).json(variants);
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /variants/:id
 * 
 * Retrieves full detail of a variant alongside the parent post's full content
 * so human reviewers can compare copy against the source article.
 */
router.get('/variants/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const variant = await getVariantWithPost(id);
    if (!variant) {
      return res.status(404).json({ error: `Variant with ID ${id} not found` });
    }

    return res.status(200).json(variant);
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /variants/:id/approve
 * 
 * Workflow Rule: A variant represents a one-way state transition.
 * Only a variant in 'draft' status may be approved. Variants that have
 * already been approved, rejected, or published cannot be transitioned again.
 */
router.post('/variants/:id/approve', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const variant = await getVariantById(id);
    if (!variant) {
      return res.status(404).json({ error: `Variant with ID ${id} not found` });
    }

    // State machine rule: only 'draft' variants can be approved
    if (variant.status !== 'draft') {
      return res.status(400).json({
        error: 'Invalid state transition',
        message: `Cannot approve variant in '${variant.status}' status. Only 'draft' variants may be approved.`
      });
    }

    const updated = await updateVariantStatus(id, 'approved');
    return res.status(200).json(updated);
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /variants/:id/reject
 * 
 * Workflow Rule: Only a variant in 'draft' status may be rejected.
 * Accepts an optional { "note": "..." } to provide feedback on rejection.
 */
router.post('/variants/:id/reject', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const variant = await getVariantById(id);
    if (!variant) {
      return res.status(404).json({ error: `Variant with ID ${id} not found` });
    }

    // State machine rule: only 'draft' variants can be rejected
    if (variant.status !== 'draft') {
      return res.status(400).json({
        error: 'Invalid state transition',
        message: `Cannot reject variant in '${variant.status}' status. Only 'draft' variants may be rejected.`
      });
    }

    const note = req.body?.note || null;
    const updated = await updateVariantStatus(id, 'rejected', note);
    return res.status(200).json(updated);
  } catch (error) {
    return next(error);
  }
});

/**
 * PATCH /variants/:id
 * 
 * Allows human reviewers to edit the copy of a 'draft' variant BEFORE approval.
 * Edits are strictly re-validated against the platform's constraint profile.
 * If validation fails, the edit is rejected with 400 and the original content is untouched.
 */
router.patch('/variants/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid variant ID' });
    }

    const { content } = req.body || {};
    if (typeof content !== 'string' || content.trim().length === 0) {
      return res.status(400).json({
        error: 'Validation failed',
        message: 'Request body must include non-empty string "content"'
      });
    }

    const variant = await getVariantById(id);
    if (!variant) {
      return res.status(404).json({ error: `Variant with ID ${id} not found` });
    }

    // Only 'draft' variants may be edited
    if (variant.status !== 'draft') {
      return res.status(400).json({
        error: 'Invalid state transition',
        message: `Cannot edit variant in '${variant.status}' status. Only 'draft' variants can be edited.`
      });
    }

    // Re-run constraint profile validation on edited content
    const validation = validateVariant(content, variant.platform);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Validation failed',
        reason: validation.reason
      });
    }

    const updated = await updateVariantContent(id, content);
    return res.status(200).json(updated);
  } catch (error) {
    return next(error);
  }
});

export default router;
