import crypto from 'crypto';
import Blog from '../modules/blog/blog.model.js';

/**
 * Common Gujarati and Hindi (Devanagari) character transliteration map
 * so Indic titles produce readable, SEO-friendly ASCII slugs where possible,
 * with a deterministic hash fallback if any non-Latin title remains empty.
 */
const INDIC_TRANSLIT_MAP = {
  // Gujarati vowels & consonants
  'અ': 'a', 'આ': 'aa', 'ઇ': 'i', 'ઈ': 'ee', 'ઉ': 'u', 'ઊ': 'oo', 'ઋ': 'ri',
  'એ': 'e', 'ઐ': 'ai', 'ઓ': 'o', 'ઔ': 'au', 'અં': 'am', 'અઃ': 'ah',
  'ા': 'a', 'િ': 'i', 'ી': 'ee', 'ુ': 'u', 'ૂ': 'oo', 'ૃ': 'ri',
  'ે': 'e', 'ૈ': 'ai', 'ો': 'o', 'ૌ': 'au', 'ં': 'n', 'ઃ': 'h', '્': '',
  'ક': 'k', 'ખ': 'kh', 'ગ': 'g', 'ઘ': 'gh', 'ચ': 'ch', 'છ': 'chh', 'જ': 'j', 'ઝ': 'jh',
  'ટ': 't', 'ઠ': 'th', 'ડ': 'd', 'ઢ': 'dh', 'ણ': 'n', 'ત': 't', 'થ': 'th', 'દ': 'd', 'ધ': 'dh', 'ન': 'n',
  'પ': 'p', 'ફ': 'ph', 'બ': 'b', 'ભ': 'bh', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'વ': 'v',
  'શ': 'sh', 'ષ': 'sh', 'સ': 's', 'હ': 'h', 'ળ': 'l', 'ક્ષ': 'ksh', 'જ્ઞ': 'gn',
  '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4', '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  // Hindi / Sanskrit Devanagari vowels & consonants
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '',
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9'
};

/**
 * Transliterate Indic & accented Latin characters to ASCII
 * @param {string} text
 * @returns {string}
 */
const transliterateToAscii = (text) => {
  if (!text || typeof text !== 'string') return '';
  // Normalize Latin diacritics (e.g. Śrīla Prabhupāda -> Srila Prabhupada)
  const normalized = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

  // Check if string has non-ASCII characters (such as Gujarati or Hindi)
  if (!/[^\u0000-\u007f]/.test(normalized)) {
    return normalized;
  }

  let out = '';
  for (const ch of normalized) {
    if (INDIC_TRANSLIT_MAP[ch] !== undefined) {
      out += INDIC_TRANSLIT_MAP[ch];
    } else {
      out += ch;
    }
  }
  return out;
};

/**
 * Convert string to a clean URL-friendly slug
 * @param {string} text
 * @returns {string}
 */
export const slugify = (text) => {
  if (!text || typeof text !== 'string') return '';
  const ascii = transliterateToAscii(text);
  const slug = ascii
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '') // remove non-word chars
    .replace(/[\s_]+/g, '-')  // replace spaces and underscores with -
    .replace(/-+/g, '-')      // collapse consecutive hyphens
    .replace(/^-+|-+$/g, '')  // trim - from edges
    .slice(0, 120)
    .replace(/-+$/g, '');

  return slug;
};

/**
 * Create a deterministic fallback slug when title contains only unsupported non-Latin symbols
 * @param {string} text
 * @param {string} prefix
 * @returns {string}
 */
export const createFallbackSlug = (text, prefix = 'post') => {
  const cleanPrefix = slugify(prefix) || 'post';
  if (text && typeof text === 'string' && text.trim()) {
    const hash = crypto.createHash('sha1').update(text.trim()).digest('hex').slice(0, 8);
    return `${cleanPrefix}-${hash}`;
  }
  return `${cleanPrefix}-${Date.now()}`;
};

/**
 * Validate whether an incoming route parameter is a safe slug or MongoDB ObjectId
 * @param {string} identifier
 * @returns {boolean}
 */
export const isValidIdentifier = (identifier) => {
  if (!identifier || typeof identifier !== 'string') return false;
  const trimmed = identifier.trim();
  if (!trimmed || trimmed.length > 200) return false;
  // Allow alphanumeric, hyphens, underscores
  return /^[a-zA-Z0-9_-]+$/.test(trimmed);
};

/**
 * Generate a guaranteed unique slug for a Blog or Event document.
 * Checks both `slug` and `previousSlugs` in MongoDB, appending numeric suffix (-2, -3, etc.) on collision.
 *
 * @param {string} title - Article or event title
 * @param {string|null} [customSlug=null] - Optional requested slug
 * @param {object} [options={}] - Options: { Model = Blog, excludeId = null, fallbackPrefix = 'article' }
 * @returns {Promise<string>} - Unique slug
 */
export const generateUniqueSlug = async (title, customSlug = null, options = {}) => {
  const {
    Model = Blog,
    excludeId = null,
    fallbackPrefix = 'article'
  } = options;

  let baseSlug = customSlug ? slugify(customSlug) : slugify(title);

  // Fallback if baseSlug is empty (e.g. title is in non-Latin script with no transliterable chars)
  if (!baseSlug) {
    baseSlug = createFallbackSlug(title, fallbackPrefix);
  }

  let candidate = baseSlug;
  let counter = 2;

  const buildCollisionQuery = (slugCandidate) => {
    const query = {
      $or: [
        { slug: slugCandidate },
        { previousSlugs: slugCandidate }
      ]
    };
    if (excludeId) {
      query._id = { $ne: excludeId };
    }
    return query;
  };

  while (await Model.exists(buildCollisionQuery(candidate))) {
    candidate = `${baseSlug}-${counter}`;
    counter++;
  }

  return candidate;
};

export default generateUniqueSlug;
