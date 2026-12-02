import express from 'express';
import * as videoController from './video.controller.js';
import auth from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';

const router = express.Router();

router.get('/', videoController.getAllVideos);
router.post('/', auth, requirePermission('videos'), videoController.createVideo);
router.put('/:id', auth, requirePermission('videos'), videoController.updateVideo);
router.delete('/:id', auth, requirePermission('videos'), videoController.deleteVideo);

export default router;
