import express from 'express';
const router = express.Router();
import Poster from '../modules/poster/poster.model.js';
import Media from '../modules/media/media.model.js';
import auth from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';

// GET /api/posters — public
router.get('/', async (req, res) => {
  try {
    const posters = await Poster.find().sort({ order: 1, createdAt: -1 });
    res.json(posters);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/posters — admin protected
router.post('/', auth, requirePermission('posters'), async (req, res) => {
  try {
    const { url, public_id, title, order } = req.body;

    if (!url || !public_id) {
      return res.status(400).json({ message: 'url and public_id are required.' });
    }

    const poster = new Poster({ url, public_id, title: title || '', order: order || 0 });
    const saved = await poster.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/posters/:id — admin protected
router.delete('/:id', auth, requirePermission('posters'), async (req, res) => {
  try {
    const poster = await Poster.findById(req.params.id);
    if (!poster) return res.status(404).json({ message: 'Poster not found.' });

    console.log(`[Poster] Deleting poster: ${poster.title}, public_id: ${poster.public_id}`);

    // Mark as unused in Media
    if (poster.public_id) {
      const result = await Media.findOneAndUpdate({ public_id: poster.public_id }, { in_use: false });
      console.log(`[Media] Marked ${poster.public_id} as unused. Found record: ${!!result}`);
    }

    await Poster.findByIdAndDelete(req.params.id);
    res.json({ message: 'Poster deleted.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
