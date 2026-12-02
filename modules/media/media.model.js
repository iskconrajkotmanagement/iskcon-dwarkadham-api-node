import mongoose from 'mongoose';

const MediaSchema = new mongoose.Schema({
  url: {
    type: String,
    required: true,
  },
  public_id: {
    type: String,
    required: true,
  },
  in_use: {
    type: Boolean,
    default: true,
  },
}, { timestamps: true });

export default mongoose.model('Media', MediaSchema);
