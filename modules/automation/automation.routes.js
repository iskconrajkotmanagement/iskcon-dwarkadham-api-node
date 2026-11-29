import express from 'express';
import { createAutomatedBlogPost } from './automation.controller.js';
import automationAuth from '../../middleware/automationAuth.js';
import automationRateLimiter from '../../middleware/rateLimiter.js';

const router = express.Router();

/**
 * @route   POST /api/automation/blog-posts
 * @desc    Publish a new blog post via external automation (e.g. Make.com)
 * @access  Private (Authenticated with X-Automation-Key)
 */
router.post('/blog-posts', automationRateLimiter, automationAuth, createAutomatedBlogPost);

export default router;
