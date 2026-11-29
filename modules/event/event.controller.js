import Event from './event.model.js';
import Media from '../media/media.model.js';
import { getPagination } from '../../utils/pagination.js';
import { sanitizeHtml } from '../../utils/htmlSanitizer.js';
import { generateUniqueSlug, isValidIdentifier, slugify } from '../../utils/slugGenerator.js';

/**
 * Sanitize an event document's HTML description when reading from MongoDB
 * so legacy stored records are always safe before rendering.
 */
export const sanitizeEventDoc = (eventDoc) => {
  if (!eventDoc) return null;
  const obj = typeof eventDoc.toObject === 'function' ? eventDoc.toObject() : { ...eventDoc };
  obj.description = sanitizeHtml(obj.description || '');
  return obj;
};

export const getAllEvents = async (req, res) => {
  const { page, limit, skip } = getPagination(req.query, 10);
  const upcomingOnly = req.query.upcoming === 'true';
  try {
    const query = { status: { $ne: 'draft' } };
    if (upcomingOnly) {
      query.date = { $gte: new Date() };
    }
    const total = await Event.countDocuments(query);
    const events = await Event.find(query)
      .sort({ date: 1 })
      .skip(skip)
      .limit(limit);
    res.json({
      events: events.map(sanitizeEventDoc),
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalEvents: total
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const getEventByIdentifier = async (req, res) => {
  try {
    const rawIdentifier = (req.params.identifier || '').trim();
    if (!isValidIdentifier(rawIdentifier)) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const publishedFilter = { status: { $ne: 'draft' } };

    // 1. Check if identifier is a 24-char hex MongoDB ObjectId
    if (/^[0-9a-fA-F]{24}$/.test(rawIdentifier)) {
      const eventById = await Event.findOne({ _id: rawIdentifier, ...publishedFilter });
      if (eventById) {
        if (eventById.slug) {
          return res.json({
            redirect: `/event/${eventById.slug}`,
            permanent: true,
            event: sanitizeEventDoc(eventById)
          });
        }
        return res.json(sanitizeEventDoc(eventById));
      }
    }

    const normalizedSlug = rawIdentifier.toLowerCase();

    // 2. Match current canonical slug
    const event = await Event.findOne({ slug: normalizedSlug, ...publishedFilter });
    if (event) {
      return res.json(sanitizeEventDoc(event));
    }

    // 3. Match previousSlugs for 301 redirect to canonical slug
    const eventByPreviousSlug = await Event.findOne({
      previousSlugs: normalizedSlug,
      ...publishedFilter
    });
    if (eventByPreviousSlug && eventByPreviousSlug.slug) {
      return res.json({
        redirect: `/event/${eventByPreviousSlug.slug}`,
        permanent: true,
        event: sanitizeEventDoc(eventByPreviousSlug)
      });
    }

    return res.status(404).json({ message: 'Event not found' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createEvent = async (req, res) => {
  try {
    const rawData = { ...req.body };
    const title = (rawData.title || '').trim();
    if (!title) {
      return res.status(400).json({ message: 'Title is required' });
    }

    const uniqueSlug = await generateUniqueSlug(title, rawData.slug || null, {
      Model: Event,
      fallbackPrefix: 'event'
    });

    const sanitizedDescription = sanitizeHtml(rawData.description || '');

    const event = new Event({
      ...rawData,
      title,
      slug: uniqueSlug,
      description: sanitizedDescription,
      location: rawData.location ? String(rawData.location).trim() : '',
      status: rawData.status === 'draft' ? 'draft' : 'published'
    });

    const newEvent = await event.save();
    res.status(201).json(sanitizeEventDoc(newEvent));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

export const updateEvent = async (req, res) => {
  try {
    const oldEvent = await Event.findById(req.params.id);
    if (!oldEvent) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const updateData = { ...req.body };

    // If image is being replaced, mark old one as unused
    if (oldEvent.imagePublicId && updateData.imagePublicId && oldEvent.imagePublicId !== updateData.imagePublicId) {
      await Media.findOneAndUpdate({ public_id: oldEvent.imagePublicId }, { in_use: false });
    }

    if (updateData.title !== undefined) {
      updateData.title = String(updateData.title).trim();
    }

    if (updateData.description !== undefined) {
      updateData.description = sanitizeHtml(updateData.description);
    }

    if (updateData.location !== undefined) {
      updateData.location = String(updateData.location).trim();
    }

    // Preserve published slug stability:
    // Do NOT regenerate slug when event title is edited unless the document had no slug
    // or a different explicit slug was requested.
    const requestedSlug = updateData.slug ? slugify(updateData.slug) : null;
    if (!oldEvent.slug) {
      updateData.slug = await generateUniqueSlug(updateData.title || oldEvent.title, requestedSlug, {
        Model: Event,
        excludeId: oldEvent._id,
        fallbackPrefix: 'event'
      });
    } else if (requestedSlug && requestedSlug !== oldEvent.slug) {
      const newUniqueSlug = await generateUniqueSlug(updateData.title || oldEvent.title, requestedSlug, {
        Model: Event,
        excludeId: oldEvent._id,
        fallbackPrefix: 'event'
      });
      updateData.slug = newUniqueSlug;
      const prevSet = new Set(Array.isArray(oldEvent.previousSlugs) ? oldEvent.previousSlugs : []);
      prevSet.add(oldEvent.slug);
      prevSet.delete(newUniqueSlug);
      updateData.previousSlugs = Array.from(prevSet);
    } else {
      updateData.slug = oldEvent.slug;
    }

    const updatedEvent = await Event.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    );
    res.json(sanitizeEventDoc(updatedEvent));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

export const deleteEvent = async (req, res) => {
  try {
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });

    console.log(`[Event] Deleted event: ${event.title}, imagePublicId: ${event.imagePublicId}`);

    // Mark image as unused in Media
    if (event.imagePublicId) {
      const result = await Media.findOneAndUpdate({ public_id: event.imagePublicId }, { in_use: false });
      console.log(`[Media] Marked ${event.imagePublicId} as unused. Found record: ${!!result}`);
    }

    res.json({ message: 'Event deleted' });
  } catch (err) {
    console.error('Delete event error:', err);
    res.status(500).json({ message: err.message });
  }
};
