import Darshan from './darshan.model.js';
import Media from '../media/media.model.js';
import { getPagination } from '../../utils/pagination.js';

export const getLatestDarshan = async (req, res) => {
  try {
    const latest = await Darshan.findOne().sort({ date: -1 });
    res.json(latest);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getAllDarshans = async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 10);
  try {
    const total = await Darshan.countDocuments();
    const darshans = await Darshan.find()
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit);
    res.json({
      darshans,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalDarshans: total
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const upsertDarshan = async (req, res) => {
  try {
    const { date, images } = req.body;
    const targetDate = new Date(date);
    targetDate.setUTCHours(0, 0, 0, 0);
    
    const existing = await Darshan.findOne({ date: targetDate });
    if (existing) {
      // Mark removed images as unused
      const oldPublicIds = existing.images.map(img => img.public_id);
      const newPublicIds = images.map(img => img.public_id);
      const removedPublicIds = oldPublicIds.filter(id => !newPublicIds.includes(id));
      
      if (removedPublicIds.length > 0) {
        console.log(`[Darshan] Marking ${removedPublicIds.length} removed images as unused`);
        await Media.updateMany(
          { public_id: { $in: removedPublicIds } },
          { in_use: false }
        );
      }

      existing.images = images;
      const updated = await existing.save();
      return res.json(updated);
    }
    const newDarshan = new Darshan({ date: targetDate, images });
    const saved = await newDarshan.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

export const deleteDarshan = async (req, res) => {
  try {
    const darshan = await Darshan.findByIdAndDelete(req.params.id);
    if (!darshan) return res.status(404).json({ message: 'Darshan not found' });

    console.log(`[Darshan] Deleted darshan for date ${darshan.date}, removing ${darshan.images?.length || 0} images`);

    // Mark all images as unused in Media
    if (darshan.images && darshan.images.length > 0) {
      const publicIds = darshan.images.map(img => img.public_id);
      const result = await Media.updateMany(
        { public_id: { $in: publicIds } },
        { in_use: false }
      );
      console.log(`[Media] Marked ${publicIds.length} images as unused. Matched: ${result.matchedCount}`);
    }

    res.json({ message: 'Darshan deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
