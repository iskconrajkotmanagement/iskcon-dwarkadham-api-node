import mongoose from 'mongoose';

const posterSchema = new mongoose.Schema({
  url: { type: String, required: true },
  public_id: { type: String, required: true },
  title: { type: String, trim: true, default: '' },
  order: { type: Number, default: 0 },
}, { timestamps: true });

export default mongoose.model('Poster', posterSchema);
