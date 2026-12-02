import express from 'express';
const router = express.Router();
import GalleryImage from '../modules/gallery/gallery.model.js';
import Media from '../modules/media/media.model.js';
import auth from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { getPagination } from '../utils/pagination.js';

// GET /api/gallery — public with pagination
router.get('/', async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 12);

  try {
    const total = await GalleryImage.countDocuments();
    const images = await GalleryImage.find()
      .sort({ order: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      images,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalImages: total
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/gallery — admin protected, add a new gallery image
router.post('/', auth, requirePermission('gallery'), async (req, res) => {
  try {
    const { url, public_id, title, category, order } = req.body;

    if (!url || !public_id || !title) {
      return res.status(400).json({ message: 'url, public_id, and title are required.' });
    }

    const image = new GalleryImage({ url, public_id, title, category: category || '', order: order || 0 });
    const saved = await image.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/gallery/:id — admin protected, delete a gallery image
router.delete('/:id', auth, requirePermission('gallery'), async (req, res) => {
  try {
    const image = await GalleryImage.findById(req.params.id);
    if (!image) return res.status(404).json({ message: 'Gallery image not found.' });

    console.log(`[Gallery] Deleting image: ${image.title}, public_id: ${image.public_id}`);

    // Mark as unused in Media so cleanup job can delete it from Cloudinary
    if (image.public_id) {
      const result = await Media.findOneAndUpdate({ public_id: image.public_id }, { in_use: false });
      console.log(`[Media] Marked ${image.public_id} as unused. Found record: ${!!result}`);
    }

    await GalleryImage.findByIdAndDelete(req.params.id);
    res.json({ message: 'Gallery image deleted.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
