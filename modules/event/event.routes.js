import express from 'express';
import * as eventController from './event.controller.js';
import auth from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';

const router = express.Router();

router.get('/', eventController.getAllEvents);
router.get('/:identifier', eventController.getEventByIdentifier);
router.post('/', auth, requirePermission('events'), eventController.createEvent);
router.put('/:id', auth, requirePermission('events'), eventController.updateEvent);
router.delete('/:id', auth, requirePermission('events'), eventController.deleteEvent);

export default router;
