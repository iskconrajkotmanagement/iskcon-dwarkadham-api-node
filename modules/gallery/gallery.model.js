import mongoose from 'mongoose';

const galleryImageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  public_id: { type: String, required: true },
  title: { type: String, required: true, trim: true },
  category: { type: String, trim: true, default: '' },
  order: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.model('GalleryImage', galleryImageSchema);
