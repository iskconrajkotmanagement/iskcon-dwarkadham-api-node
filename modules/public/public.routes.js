import express from 'express';
import * as publicController from './public.controller.js';

const router = express.Router();

router.get('/home', publicController.getHomeData);
router.get('/sitemap-data', publicController.getSitemapData);
router.get('/seo/blog/:identifier', publicController.getBlogSeoData);
router.get('/seo/event/:identifier', publicController.getEventSeoData);

export default router;
