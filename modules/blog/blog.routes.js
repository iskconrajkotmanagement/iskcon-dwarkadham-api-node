import express from 'express';
import * as blogController from './blog.controller.js';
import auth from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';

const router = express.Router();

router.get('/', blogController.getAllBlogs);
router.get('/:identifier', blogController.getBlogByIdentifier);
router.post('/', auth, requirePermission('blogs'), blogController.createBlog);
router.put('/:id', auth, requirePermission('blogs'), blogController.updateBlog);
router.delete('/:id', auth, requirePermission('blogs'), blogController.deleteBlog);

export default router;
