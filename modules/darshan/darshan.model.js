import mongoose from 'mongoose';

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  public_id: { type: String, required: true },
  title: { type: String }
});

const darshanSchema = new mongoose.Schema({
  date: { type: Date, required: true, unique: true },
  images: [imageSchema]
}, { timestamps: true });

export default mongoose.model('Darshan', darshanSchema);
