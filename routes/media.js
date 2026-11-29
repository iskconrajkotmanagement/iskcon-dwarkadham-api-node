import express from 'express';
const router = express.Router();
import cloudinary from '../config/cloudinary.js';
import upload from '../middleware/upload.js';
import Media from '../modules/media/media.model.js';
import auth from '../middleware/auth.js';
import { Readable } from 'stream';
import sharp from 'sharp';

const SIZE_LIMIT_BYTES = 3 * 1024 * 1024; // 3 MB — auto-compress if exceeded

// Compress image buffer with sharp if it exceeds the size limit
const maybeCompress = async (buffer, mimetype) => {
  if (buffer.length <= SIZE_LIMIT_BYTES) return buffer;
  console.log(`[Upload] Image is ${(buffer.length / 1024 / 1024).toFixed(2)} MB — auto-compressing...`);
  const compressed = await sharp(buffer)
    .resize({ width: 2048, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  console.log(`[Upload] Compressed to ${(compressed.length / 1024 / 1024).toFixed(2)} MB.`);
  return compressed;
};

// Helper: upload buffer to Cloudinary via stream
const uploadToCloudinary = (buffer, mimetype) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'iskcon-dwarkadham',
        resource_type: 'image',
        quality: 'auto',
        fetch_format: 'auto',
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    Readable.from(buffer).pipe(stream);
  });
};

// POST /api/media/upload — upload image (protected)
// optional query param: ?replacePublicId=<old_public_id>
router.post('/upload', auth, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No image file provided' });
    }

    // Auto-compress if over 3 MB, then upload to Cloudinary
    const finalBuffer = await maybeCompress(req.file.buffer, req.file.mimetype);
    const result = await uploadToCloudinary(finalBuffer, req.file.mimetype);

    // Save new media record
    const media = new Media({
      url: result.secure_url,
      public_id: result.public_id,
      in_use: true,
    });
    await media.save();
    console.log(`[Media] Saved record for ${result.public_id}`);

    // Mark old image as unused (if provided)
    const { replacePublicId } = req.query;
    if (replacePublicId) {
      console.log(`[Media] Marking ${replacePublicId} as unused (replacement)`);
      await Media.findOneAndUpdate(
        { public_id: replacePublicId },
        { in_use: false }
      );
    }

    res.status(201).json({
      url: result.secure_url,
      public_id: result.public_id,
    });
  } catch (err) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File too large. Maximum accepted size is 10 MB.' });
    }
    console.error('Media upload error:', err);
    res.status(500).json({ message: err.message || 'Upload failed' });
  }
});

// PATCH /api/media/:publicId/unused — mark image as no longer in use (protected)
router.patch('/:publicId/unused', auth, async (req, res) => {
  try {
    const publicId = decodeURIComponent(req.params.publicId);
    const media = await Media.findOneAndUpdate(
      { public_id: publicId },
      { in_use: false },
      { returnDocument: "after" }
    );
    if (!media) return res.status(404).json({ message: 'Media record not found' });
    res.json({ message: 'Marked as unused', public_id: publicId });
  } catch (err) {
    console.error('Mark unused error:', err);
    res.status(500).json({ message: err.message });
  }
});

export default router;
