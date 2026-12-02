import mongoose from 'mongoose';
import { slugify, createFallbackSlug } from '../../utils/slugGenerator.js';

const BlogSchema = new mongoose.Schema({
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
  content: {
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
  },
  excerpt: {
    type: String,
    trim: true,
    default: ''
  },
  category: {
    type: String,
    trim: true,
    default: 'Spiritual Life'
  },
  tags: {
    type: [String],
    default: []
  },
  metaTitle: {
    type: String,
    trim: true,
    default: ''
  },
  metaDescription: {
    type: String,
    trim: true,
    default: ''
  },
  sources: [
    {
      title: { type: String, trim: true },
      url: { type: String, trim: true }
    }
  ],
  author: {
    type: String,
    trim: true,
    default: 'ISKCON Dwarka Dham'
  },
  idempotencyKey: {
    type: String,
    unique: true,
    sparse: true,
    trim: true
  }
}, { timestamps: true });

// Pre-validate hook to generate a fallback slug only if missing
BlogSchema.pre('validate', function() {
  if (this.title && !this.slug) {
    const generated = slugify(this.title);
    this.slug = generated || createFallbackSlug(this.title, 'article');
  }
});

export default mongoose.model('Blog', BlogSchema);
