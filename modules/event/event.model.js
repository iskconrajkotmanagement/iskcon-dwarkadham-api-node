import mongoose from 'mongoose';
import { slugify, createFallbackSlug } from '../../utils/slugGenerator.js';

const EventSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  slug: {
    type: String,
    unique: true,
    lowercase: true,
    trim: true
  },
  previousSlugs: {
    type: [String],
    default: [],
    index: true
  },
  status: {
    type: String,
    enum: ['published', 'draft'],
    default: 'published',
    index: true
  },
  description: {
    type: String,
    required: true
  },
  date: {
    type: Date,
    required: true
  },
  location: {
    type: String,
    required: true
  },
  imageUrl: {
    type: String,
    default: ''
  },
  imagePublicId: {
    type: String,
    default: ''
  }
}, { timestamps: true });

// Pre-validate hook to generate a fallback slug only if missing
EventSchema.pre('validate', function() {
  if (this.title && !this.slug) {
    const generated = slugify(this.title);
    this.slug = generated || createFallbackSlug(this.title, 'event');
  }
});

export default mongoose.model('Event', EventSchema);
