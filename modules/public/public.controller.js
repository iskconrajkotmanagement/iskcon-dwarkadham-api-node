import Blog from '../blog/blog.model.js';
import Event from '../event/event.model.js';
import Video from '../video/video.model.js';
import Darshan from '../darshan/darshan.model.js';
import { sanitizeHtml, stripHtmlToText } from '../../utils/htmlSanitizer.js';
import { isValidIdentifier } from '../../utils/slugGenerator.js';

const PUBLIC_BLOG_FIELDS = 'title slug content excerpt imageUrl category tags metaTitle metaDescription sources author createdAt updatedAt';
const PUBLIC_EVENT_FIELDS = 'title slug description date location imageUrl createdAt updatedAt';

const formatPublicBlog = (doc) => {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const sanitizedContent = sanitizeHtml(obj.content || '');
  const cleanExcerpt = obj.excerpt
    ? stripHtmlToText(obj.excerpt)
    : stripHtmlToText(sanitizedContent).slice(0, 160);

  return {
    _id: obj._id,
    title: obj.title || '',
    slug: obj.slug || '',
    content: sanitizedContent,
    excerpt: cleanExcerpt,
    imageUrl: obj.imageUrl || '',
    category: obj.category || 'Spiritual Life',
    tags: Array.isArray(obj.tags) ? obj.tags : [],
    metaTitle: obj.metaTitle || obj.title || '',
    metaDescription: obj.metaDescription ? stripHtmlToText(obj.metaDescription) : cleanExcerpt,
    sources: Array.isArray(obj.sources) ? obj.sources : [],
    author: obj.author || 'ISKCON Dwarka Dham',
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt || obj.createdAt
  };
};

const formatPublicEvent = (doc) => {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const sanitizedDescription = sanitizeHtml(obj.description || '');
  const cleanSummary = stripHtmlToText(sanitizedDescription).slice(0, 160);

  return {
    _id: obj._id,
    title: obj.title || '',
    slug: obj.slug || '',
    description: sanitizedDescription,
    summary: cleanSummary,
    date: obj.date,
    location: obj.location || 'ISKCON Temple, Sri Sri Rukminidevi Dwarkadhish Dham, Ramdhun Rd, Dwarka',
    imageUrl: obj.imageUrl || '',
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt || obj.createdAt
  };
};

export const getHomeData = async (req, res) => {
  try {
    const publishedFilter = { status: { $ne: 'draft' } };
    const [latestBlogs, upcomingEvents, featuredVideos, latestDarshan] = await Promise.all([
      Blog.find(publishedFilter)
        .sort({ createdAt: -1 })
        .limit(3)
        .select('title slug imageUrl excerpt createdAt'),

      Event.find({ ...publishedFilter, date: { $gte: new Date() } })
        .sort({ date: 1 })
        .limit(3)
        .select('title slug imageUrl description location date'),

      Video.find({ isFeatured: true })
        .sort({ createdAt: -1 })
        .limit(1)
        .select('title youtubeLink'),

      Darshan.findOne().sort({ date: -1 })
    ]);

    const sanitizedEvents = upcomingEvents.map((ev) => {
      const obj = ev.toObject();
      if (obj.description) {
        obj.description = sanitizeHtml(obj.description);
      }
      return obj;
    });

    res.json({
      blogs: latestBlogs,
      events: sanitizedEvents,
      featuredVideo: featuredVideos.length > 0 ? featuredVideos[0] : null,
      darshan: latestDarshan
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * Lightweight endpoint for dynamic /sitemap.xml generation.
 * Fetches ONLY slug and timestamp fields (never full article bodies).
 */
export const getSitemapData = async (req, res) => {
  try {
    const publishedFilter = { status: { $ne: 'draft' }, slug: { $exists: true, $ne: '' } };
    const [blogs, events] = await Promise.all([
      Blog.find(publishedFilter)
        .sort({ createdAt: -1 })
        .select('slug updatedAt createdAt -_id')
        .lean(),
      Event.find(publishedFilter)
        .sort({ date: -1 })
        .select('slug updatedAt createdAt date -_id')
        .lean()
    ]);

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    res.json({
      blogs: blogs.map((b) => ({
        slug: b.slug,
        lastmod: b.updatedAt || b.createdAt || null
      })),
      events: events.map((e) => ({
        slug: e.slug,
        lastmod: e.updatedAt || e.createdAt || e.date || null
      }))
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load sitemap data' });
  }
};

/**
 * Lightweight public SEO endpoint for a blog post by slug, previousSlug, or legacy ObjectId.
 */
export const getBlogSeoData = async (req, res) => {
  try {
    const rawIdentifier = (req.params.identifier || '').trim();
    if (!isValidIdentifier(rawIdentifier)) {
      return res.status(404).json({ message: 'Blog not found' });
    }

    const publishedFilter = { status: { $ne: 'draft' } };

    if (/^[0-9a-fA-F]{24}$/.test(rawIdentifier)) {
      const blogById = await Blog.findOne({ _id: rawIdentifier, ...publishedFilter })
        .select(PUBLIC_BLOG_FIELDS);
      if (blogById && blogById.slug) {
        return res.json({
          redirect: `/blog/${blogById.slug}`,
          permanent: true,
          blog: formatPublicBlog(blogById)
        });
      }
    }

    const normalizedSlug = rawIdentifier.toLowerCase();
    const blog = await Blog.findOne({ slug: normalizedSlug, ...publishedFilter })
      .select(PUBLIC_BLOG_FIELDS);

    if (blog) {
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=600');
      return res.json({ blog: formatPublicBlog(blog) });
    }

    const blogByPrevSlug = await Blog.findOne({ previousSlugs: normalizedSlug, ...publishedFilter })
      .select(PUBLIC_BLOG_FIELDS);
    if (blogByPrevSlug && blogByPrevSlug.slug) {
      return res.json({
        redirect: `/blog/${blogByPrevSlug.slug}`,
        permanent: true,
        blog: formatPublicBlog(blogByPrevSlug)
      });
    }

    return res.status(404).json({ message: 'Blog not found' });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to retrieve blog SEO data' });
  }
};

/**
 * Lightweight public SEO endpoint for an event by slug, previousSlug, or legacy ObjectId.
 */
export const getEventSeoData = async (req, res) => {
  try {
    const rawIdentifier = (req.params.identifier || '').trim();
    if (!isValidIdentifier(rawIdentifier)) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const publishedFilter = { status: { $ne: 'draft' } };

    if (/^[0-9a-fA-F]{24}$/.test(rawIdentifier)) {
      const eventById = await Event.findOne({ _id: rawIdentifier, ...publishedFilter })
        .select(PUBLIC_EVENT_FIELDS);
      if (eventById && eventById.slug) {
        return res.json({
          redirect: `/event/${eventById.slug}`,
          permanent: true,
          event: formatPublicEvent(eventById)
        });
      }
    }

    const normalizedSlug = rawIdentifier.toLowerCase();
    const event = await Event.findOne({ slug: normalizedSlug, ...publishedFilter })
      .select(PUBLIC_EVENT_FIELDS);

    if (event) {
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=600');
      return res.json({ event: formatPublicEvent(event) });
    }

    const eventByPrevSlug = await Event.findOne({ previousSlugs: normalizedSlug, ...publishedFilter })
      .select(PUBLIC_EVENT_FIELDS);
    if (eventByPrevSlug && eventByPrevSlug.slug) {
      return res.json({
        redirect: `/event/${eventByPrevSlug.slug}`,
        permanent: true,
        event: formatPublicEvent(eventByPrevSlug)
      });
    }

    return res.status(404).json({ message: 'Event not found' });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to retrieve event SEO data' });
  }
};
