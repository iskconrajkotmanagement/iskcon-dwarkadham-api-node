import Blog from './blog.model.js';
import Media from '../media/media.model.js';
import { getPagination } from '../../utils/pagination.js';
import { sanitizeHtml, stripHtmlToText } from '../../utils/htmlSanitizer.js';
import { generateUniqueSlug, isValidIdentifier, slugify } from '../../utils/slugGenerator.js';

/**
 * Sanitize a blog document's HTML content when reading from MongoDB
 * so legacy stored records are always safe before rendering.
 */
export const sanitizeBlogDoc = (blogDoc) => {
  if (!blogDoc) return null;
  const obj = typeof blogDoc.toObject === 'function' ? blogDoc.toObject() : { ...blogDoc };
  obj.content = sanitizeHtml(obj.content || '');
  if (obj.excerpt) {
    obj.excerpt = stripHtmlToText(obj.excerpt);
  }
  return obj;
};

export const getAllBlogs = async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 10);
  try {
    const filter = { status: { $ne: 'draft' } };
    const total = await Blog.countDocuments(filter);
    const blogs = await Blog.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    res.json({
      blogs: blogs.map(sanitizeBlogDoc),
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalBlogs: total
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getBlogByIdentifier = async (req, res) => {
  try {
    const rawIdentifier = (req.params.identifier || '').trim();
    if (!isValidIdentifier(rawIdentifier)) {
      return res.status(404).json({ message: 'Blog not found' });
    }

    const publishedFilter = { status: { $ne: 'draft' } };

    // 1. Check if identifier is a 24-char hex MongoDB ObjectId
    if (/^[0-9a-fA-F]{24}$/.test(rawIdentifier)) {
      const blogById = await Blog.findOne({ _id: rawIdentifier, ...publishedFilter });
      if (blogById) {
        if (blogById.slug) {
          return res.json({
            redirect: `/blog/${blogById.slug}`,
            permanent: true,
            blog: sanitizeBlogDoc(blogById)
          });
        }
        return res.json(sanitizeBlogDoc(blogById));
      }
    }

    const normalizedSlug = rawIdentifier.toLowerCase();

    // 2. Match current canonical slug
    const blog = await Blog.findOne({ slug: normalizedSlug, ...publishedFilter });
    if (blog) {
      return res.json(sanitizeBlogDoc(blog));
    }

    // 3. Match previousSlugs for 301 redirect to canonical slug
    const blogByPreviousSlug = await Blog.findOne({
      previousSlugs: normalizedSlug,
      ...publishedFilter
    });
    if (blogByPreviousSlug && blogByPreviousSlug.slug) {
      return res.json({
        redirect: `/blog/${blogByPreviousSlug.slug}`,
        permanent: true,
        blog: sanitizeBlogDoc(blogByPreviousSlug)
      });
    }

    return res.status(404).json({ message: 'Blog not found' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createBlog = async (req, res) => {
  try {
    const rawData = { ...req.body };
    const title = (rawData.title || '').trim();
    if (!title) {
      return res.status(400).json({ message: 'Title is required' });
    }

    const uniqueSlug = await generateUniqueSlug(title, rawData.slug || null, {
      Model: Blog,
      fallbackPrefix: 'article'
    });

    const sanitizedContent = sanitizeHtml(rawData.content || '');
    const sanitizedExcerpt = rawData.excerpt
      ? stripHtmlToText(rawData.excerpt).slice(0, 600)
      : stripHtmlToText(sanitizedContent).slice(0, 160);

    const blog = new Blog({
      ...rawData,
      title,
      slug: uniqueSlug,
      content: sanitizedContent,
      excerpt: sanitizedExcerpt,
      metaTitle: rawData.metaTitle ? String(rawData.metaTitle).trim() : title,
      metaDescription: rawData.metaDescription
        ? stripHtmlToText(String(rawData.metaDescription)).slice(0, 320)
        : sanitizedExcerpt.slice(0, 160),
      status: rawData.status === 'draft' ? 'draft' : 'published'
    });

    const newBlog = await blog.save();
    res.status(201).json(sanitizeBlogDoc(newBlog));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

export const updateBlog = async (req, res) => {
  try {
    const oldBlog = await Blog.findById(req.params.id);
    if (!oldBlog) {
      return res.status(404).json({ message: 'Blog not found' });
    }

    const updateData = { ...req.body };

    // If image is being replaced, mark old one as unused
    if (oldBlog.imagePublicId && updateData.imagePublicId && oldBlog.imagePublicId !== updateData.imagePublicId) {
      console.log(`[Blog] Marking old image ${oldBlog.imagePublicId} as unused (replacement)`);
      await Media.findOneAndUpdate({ public_id: oldBlog.imagePublicId }, { in_use: false });
    }

    if (updateData.title !== undefined) {
      updateData.title = String(updateData.title).trim();
    }

    if (updateData.content !== undefined) {
      updateData.content = sanitizeHtml(updateData.content);
    }

    if (updateData.excerpt !== undefined) {
      updateData.excerpt = stripHtmlToText(updateData.excerpt).slice(0, 600);
    }

    if (updateData.metaTitle !== undefined) {
      updateData.metaTitle = String(updateData.metaTitle).trim();
    }

    if (updateData.metaDescription !== undefined) {
      updateData.metaDescription = stripHtmlToText(String(updateData.metaDescription)).slice(0, 320);
    }

    // Preserve published slug stability:
    // Do NOT regenerate slug when title is edited unless the document had no slug
    // or a different explicit slug was requested.
    const requestedSlug = updateData.slug ? slugify(updateData.slug) : null;
    if (!oldBlog.slug) {
      updateData.slug = await generateUniqueSlug(updateData.title || oldBlog.title, requestedSlug, {
        Model: Blog,
        excludeId: oldBlog._id,
        fallbackPrefix: 'article'
      });
    } else if (requestedSlug && requestedSlug !== oldBlog.slug) {
      const newUniqueSlug = await generateUniqueSlug(updateData.title || oldBlog.title, requestedSlug, {
        Model: Blog,
        excludeId: oldBlog._id,
        fallbackPrefix: 'article'
      });
      updateData.slug = newUniqueSlug;
      const prevSet = new Set(Array.isArray(oldBlog.previousSlugs) ? oldBlog.previousSlugs : []);
      prevSet.add(oldBlog.slug);
      prevSet.delete(newUniqueSlug);
      updateData.previousSlugs = Array.from(prevSet);
    } else {
      updateData.slug = oldBlog.slug;
    }

    const updatedBlog = await Blog.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    );
    res.json(sanitizeBlogDoc(updatedBlog));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

export const deleteBlog = async (req, res) => {
  try {
    const blog = await Blog.findByIdAndDelete(req.params.id);
    if (!blog) return res.status(404).json({ message: 'Blog not found' });

    console.log(`[Blog] Deleted blog: ${blog.title}, imagePublicId: ${blog.imagePublicId}`);

    // Mark image as unused in Media
    if (blog.imagePublicId) {
      const result = await Media.findOneAndUpdate({ public_id: blog.imagePublicId }, { in_use: false });
      console.log(`[Media] Marked ${blog.imagePublicId} as unused. Found record: ${!!result}`);
    }

    res.json({ message: 'Blog deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
