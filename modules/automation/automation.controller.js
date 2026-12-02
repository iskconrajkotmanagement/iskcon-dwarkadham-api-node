import Blog from '../blog/blog.model.js';
import { sanitizeHtml, stripHtmlToText } from '../../utils/htmlSanitizer.js';
import { generateUniqueSlug } from '../../utils/slugGenerator.js';

/**
 * Validate automation blog creation payload
 * @param {object} body 
 * @returns {{ isValid: boolean, errors: Array<{ field: string, message: string }> }}
 */
export const validateAutomationPayload = (body) => {
  const errors = [];

  // Title: required, string, min 3, max 300
  if (!body.title || typeof body.title !== 'string' || body.title.trim().length < 3) {
    errors.push({ field: 'title', message: 'Title is required and must be at least 3 characters long.' });
  } else if (body.title.trim().length > 300) {
    errors.push({ field: 'title', message: 'Title must not exceed 300 characters.' });
  }

  // Content: required, string, minimum length
  if (!body.content || typeof body.content !== 'string' || body.content.trim().length < 10) {
    errors.push({ field: 'content', message: 'Content is required and must be at least 10 characters long.' });
  }

  // Slug: optional string, valid format
  if (body.slug !== undefined && body.slug !== null) {
    if (typeof body.slug !== 'string' || !/^[a-zA-Z0-9_-]*$/.test(body.slug.trim())) {
      errors.push({ field: 'slug', message: 'Slug must contain only alphanumeric characters, underscores, or hyphens.' });
    }
  }

  // Excerpt: optional string, max 600 chars
  if (body.excerpt !== undefined && body.excerpt !== null) {
    if (typeof body.excerpt !== 'string') {
      errors.push({ field: 'excerpt', message: 'Excerpt must be a string.' });
    } else if (body.excerpt.length > 600) {
      errors.push({ field: 'excerpt', message: 'Excerpt must not exceed 600 characters.' });
    }
  }

  // ImageUrl: optional string, valid URL format
  if (body.imageUrl) {
    if (typeof body.imageUrl !== 'string' || !/^https?:\/\/.+/i.test(body.imageUrl.trim())) {
      errors.push({ field: 'imageUrl', message: 'ImageUrl must be a valid http or https URL.' });
    }
  }

  // Category: optional string
  if (body.category !== undefined && body.category !== null && typeof body.category !== 'string') {
    errors.push({ field: 'category', message: 'Category must be a string.' });
  }

  // Tags: optional array of strings or comma-separated string
  if (body.tags !== undefined && body.tags !== null) {
    if (!Array.isArray(body.tags) && typeof body.tags !== 'string') {
      errors.push({ field: 'tags', message: 'Tags must be an array of strings or a comma-separated string.' });
    }
  }

  // MetaTitle: optional string, max 150 chars
  if (body.metaTitle !== undefined && body.metaTitle !== null && typeof body.metaTitle !== 'string') {
    errors.push({ field: 'metaTitle', message: 'MetaTitle must be a string.' });
  }

  // MetaDescription: optional string, max 350 chars
  if (body.metaDescription !== undefined && body.metaDescription !== null && typeof body.metaDescription !== 'string') {
    errors.push({ field: 'metaDescription', message: 'MetaDescription must be a string.' });
  }

  // Sources: optional array of objects { title, url }
  if (body.sources !== undefined && body.sources !== null) {
    if (!Array.isArray(body.sources)) {
      errors.push({ field: 'sources', message: 'Sources must be an array of { title, url } objects.' });
    } else {
      body.sources.forEach((source, index) => {
        if (!source || typeof source !== 'object') {
          errors.push({ field: `sources[${index}]`, message: 'Source item must be an object.' });
        } else if (source.url && !/^https?:\/\/.+/i.test(String(source.url).trim())) {
          errors.push({ field: `sources[${index}].url`, message: 'Source url must be a valid http/https URL.' });
        }
      });
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

/**
 * Controller to create an automated blog post from external services like Make.com.
 * Publishes immediately, validates input, sanitizes HTML, resolves slug collisions,
 * and handles idempotency to allow safe retries.
 */
export const createAutomatedBlogPost = async (req, res) => {
  try {
    const rawBody = req.body || {};

    // 1. Validation
    const validation = validateAutomationPayload(rawBody);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validation.errors
      });
    }

    // 2. Idempotency Check (via header or body)
    const idempotencyKey = (
      req.header('idempotency-key') ||
      req.header('x-idempotency-key') ||
      rawBody.idempotencyKey ||
      ''
    ).trim();

    const rawFrontendEnv = (process.env.FRONTEND_URL || 'https://iskcondwarkadham.com').replace(/\/$/, '');
    const frontendBase = rawFrontendEnv.includes('vercel.app') ? 'https://iskcondwarkadham.com' : rawFrontendEnv;

    if (idempotencyKey) {
      const existingByIdempotency = await Blog.findOne({ idempotencyKey });
      if (existingByIdempotency) {
        console.log(`[Automation] Idempotent hit: article already created for key "${idempotencyKey}" (ID: ${existingByIdempotency._id})`);
        return res.status(200).json({
          success: true,
          message: 'Article already published (idempotent replay)',
          idempotent: true,
          data: {
            id: existingByIdempotency._id,
            title: existingByIdempotency.title,
            slug: existingByIdempotency.slug,
            status: 'published',
            url: `${frontendBase}/blog/${existingByIdempotency.slug}`,
            publishedAt: existingByIdempotency.createdAt,
            imageUrl: existingByIdempotency.imageUrl || null
          }
        });
      }
    }

    // 3. Duplicate Prevention (same title published in last 24 hours without idempotency key)
    const normalizedTitle = rawBody.title.trim();
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentDuplicate = await Blog.findOne({
      title: new RegExp(`^${normalizedTitle.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&')}$`, 'i'),
      createdAt: { $gte: twentyFourHoursAgo }
    });

    if (recentDuplicate) {
      console.warn(`[Automation] Duplicate detected: An article with title "${normalizedTitle}" was published recently (ID: ${recentDuplicate._id})`);
      return res.status(409).json({
        success: false,
        message: 'A blog post with this title was already published within the last 24 hours.',
        conflict: true,
        existingPost: {
          id: recentDuplicate._id,
          title: recentDuplicate.title,
          slug: recentDuplicate.slug,
          url: `${frontendBase}/blog/${recentDuplicate.slug}`,
          publishedAt: recentDuplicate.createdAt
        }
      });
    }

    // 4. Sanitize HTML Content and Excerpt
    const sanitizedContent = sanitizeHtml(rawBody.content);
    const plainContentText = stripHtmlToText(sanitizedContent);
    const sanitizedExcerpt = rawBody.excerpt
      ? stripHtmlToText(rawBody.excerpt).slice(0, 600)
      : plainContentText.slice(0, 220);

    // 5. Generate Guaranteed Unique Slug
    const uniqueSlug = await generateUniqueSlug(normalizedTitle, rawBody.slug, {
      Model: Blog,
      fallbackPrefix: 'article'
    });

    // 6. Normalize Tags
    let normalizedTags = [];
    if (Array.isArray(rawBody.tags)) {
      normalizedTags = rawBody.tags.map(t => String(t).trim()).filter(Boolean);
    } else if (typeof rawBody.tags === 'string') {
      normalizedTags = rawBody.tags.split(',').map(t => t.trim()).filter(Boolean);
    }

    // 7. Normalize Sources
    const normalizedSources = Array.isArray(rawBody.sources)
      ? rawBody.sources.map(s => ({
          title: s.title ? String(s.title).trim() : 'Source',
          url: s.url ? String(s.url).trim() : ''
        })).filter(s => s.url)
      : [];

    // 8. Create and Save Blog Article (Published immediately)
    const blogData = {
      title: normalizedTitle,
      slug: uniqueSlug,
      status: 'published',
      content: sanitizedContent,
      imageUrl: rawBody.imageUrl ? rawBody.imageUrl.trim() : '',
      imagePublicId: rawBody.imagePublicId ? rawBody.imagePublicId.trim() : '',
      excerpt: sanitizedExcerpt,
      category: rawBody.category ? rawBody.category.trim() : 'Spiritual Life',
      tags: normalizedTags,
      metaTitle: rawBody.metaTitle ? rawBody.metaTitle.trim() : normalizedTitle,
      metaDescription: rawBody.metaDescription
        ? stripHtmlToText(rawBody.metaDescription).slice(0, 320)
        : sanitizedExcerpt.slice(0, 160),
      sources: normalizedSources,
      author: rawBody.author ? rawBody.author.trim() : 'ISKCON Dwarka Dham',
      idempotencyKey: idempotencyKey || undefined
    };

    const newBlog = new Blog(blogData);
    await newBlog.save();

    console.log(`[Automation] Successfully published blog: "${newBlog.title}" (Slug: ${newBlog.slug}, ID: ${newBlog._id})`);

    // 9. Return Detailed Response
    const articleUrl = `${frontendBase}/blog/${newBlog.slug}`;
    return res.status(201).json({
      success: true,
      message: 'Blog post published successfully',
      data: {
        id: newBlog._id,
        title: newBlog.title,
        slug: newBlog.slug,
        status: 'published',
        url: articleUrl,
        publishedAt: newBlog.createdAt,
        imageUrl: newBlog.imageUrl || null,
        category: newBlog.category,
        tags: newBlog.tags,
        sources: newBlog.sources
      }
    });

  } catch (error) {
    console.error('[Automation] Error creating blog post:', error);

    // Check for MongoDB duplicate key error (fallback if race condition occurred on slug or idempotencyKey)
    if (error.code === 11000) {
      if (error.keyPattern?.idempotencyKey) {
        return res.status(409).json({
          success: false,
          message: 'An article with this idempotency key has already been processed.'
        });
      }
      return res.status(409).json({
        success: false,
        message: 'A duplicate slug conflict occurred. Please retry with a unique slug or title.'
      });
    }

    return res.status(500).json({
      success: false,
      message: 'Internal server error while publishing blog article'
    });
  }
};
