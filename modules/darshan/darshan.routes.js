import express from 'express';
import * as darshanController from './darshan.controller.js';
import auth from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';

const router = express.Router();

router.get('/latest', darshanController.getLatestDarshan);
router.get('/admin', auth, requirePermission('darshan'), darshanController.getAllDarshans);
router.post('/', auth, requirePermission('darshan'), darshanController.upsertDarshan);
router.delete('/:id', auth, requirePermission('darshan'), darshanController.deleteDarshan);

export default router;
