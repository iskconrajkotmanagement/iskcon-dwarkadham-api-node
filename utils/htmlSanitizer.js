/**
 * HTML Sanitizer & Escaping Utilities for blog articles, events, and SEO metadata.
 * Safely strips malicious tags (e.g., <script>, <iframe>, <object>, <embed>, <svg>, <math>),
 * inline event attributes (e.g., onclick, onerror, onload), and dangerous URI schemes (javascript:, data:, vbscript:).
 * Preserves safe HTML formatting tags commonly used in blog articles and event descriptions.
 */

// Allowed HTML tags for rich blog and event content
const ALLOWED_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
  'ul', 'ol', 'li',
  'blockquote', 'q', 'cite',
  'pre', 'code', 'kbd', 'samp',
  'a', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'div', 'span', 'br', 'hr', 'section', 'article'
]);

// Allowed attributes globally
const GLOBAL_ALLOWED_ATTRS = new Set(['class', 'id', 'title', 'lang', 'dir']);

// Allowed attributes per tag
const TAG_ALLOWED_ATTRS = {
  a: new Set(['href', 'target', 'rel', 'title']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  th: new Set(['scope', 'colspan', 'rowspan', 'align']),
  td: new Set(['colspan', 'rowspan', 'align']),
  blockquote: new Set(['cite']),
  q: new Set(['cite'])
};

/**
 * Decode basic numeric/named HTML entities used to obfuscate schemes like javascript:
 * @param {string} str
 * @returns {string}
 */
const decodeEntitiesForUrlCheck = (str) => {
  return String(str)
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);?/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
    .replace(/[\u0000-\u0020]+/g, '');
};

/**
 * Safe URL protocol validator
 * @param {string} urlStr
 * @returns {boolean}
 */
export const isSafeUrl = (urlStr) => {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const trimmed = urlStr.trim();
  if (!trimmed) return false;

  const normalized = decodeEntitiesForUrlCheck(trimmed).toLowerCase();
  if (/^(javascript|vbscript|data|file|blob):/i.test(normalized)) {
    return false;
  }

  // Allow http, https, mailto, tel, root-relative (/), or anchor (#)
  return /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(trimmed);
};

/**
 * Escape plain text for safe interpolation into HTML text nodes and attributes
 * @param {string} input
 * @returns {string}
 */
export const escapeHtml = (input) => {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Strip HTML tags and normalize whitespace to produce clean plain text for excerpts/meta descriptions
 * @param {string} rawHtml
 * @returns {string}
 */
export const stripHtmlToText = (rawHtml) => {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  return rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Safely serialize an object to JSON-LD string, escaping closing script tags and HTML-sensitive chars
 * @param {object|Array} data
 * @returns {string}
 */
export const safeJsonLdStringify = (data) => {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
};

/**
 * Sanitize raw HTML string
 * @param {string} rawHtml - Unsanitized HTML string
 * @returns {string} - Sanitized HTML safe for dangerouslySetInnerHTML and SSR injection
 */
export const sanitizeHtml = (rawHtml) => {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let html = rawHtml;

  // 1. Remove dangerous blocks completely (including their contents)
  const dangerousBlocks = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math', 'base', 'head', 'meta', 'link', 'template', 'noscript'];
  for (const tag of dangerousBlocks) {
    const blockRegex = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    const unclosedRegex = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
    html = html.replace(blockRegex, '');
    html = html.replace(unclosedRegex, '');
  }

  // 2. Remove HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // 3. Process each remaining HTML tag
  html = html.replace(/<\/?([a-zA-Z0-9:-]+)([^>]*)>/g, (match, rawTagName, rawAttrs) => {
    const tagName = rawTagName.toLowerCase();

    // If tag is not allowed, strip it completely
    if (!ALLOWED_TAGS.has(tagName)) {
      return '';
    }

    // Closing tag
    if (match.startsWith('</')) {
      if (['br', 'hr', 'img'].includes(tagName)) {
        return '';
      }
      return `</${tagName}>`;
    }

    // Opening or self-closing tag: parse and clean attributes
    const isSelfClosing = match.endsWith('/>') || ['br', 'hr', 'img'].includes(tagName);
    const cleanedAttrs = [];

    // Parse attributes: key="value", key='value', or key=value
    const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let attrMatch;

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1].toLowerCase();
      const attrValue = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';

      // Reject any inline event handlers (onclick, onload, onerror, etc.) or dangerous attributes
      if (attrName.startsWith('on') || attrName === 'srcdoc' || attrName === 'formaction' || attrName === 'style') {
        continue;
      }

      // Check if attribute is allowed on this tag
      const allowedOnTag = TAG_ALLOWED_ATTRS[tagName]?.has(attrName);
      const isGlobalAllowed = GLOBAL_ALLOWED_ATTRS.has(attrName);

      if (!allowedOnTag && !isGlobalAllowed) {
        continue;
      }

      // Check URL safety for href, src, and cite
      if ((attrName === 'href' || attrName === 'src' || attrName === 'cite') && !isSafeUrl(attrValue)) {
        continue;
      }

      // Security enforcement for external links
      if (tagName === 'a' && attrName === 'target') {
        if (attrValue === '_blank') {
          cleanedAttrs.push('target="_blank"');
          cleanedAttrs.push('rel="noopener noreferrer"');
        }
        continue;
      }

      // Skip manual rel if we enforce it via target="_blank"
      if (tagName === 'a' && attrName === 'rel' && cleanedAttrs.some(a => a.startsWith('rel='))) {
        continue;
      }

      // Escape quotes and angle brackets in attribute value
      const escapedValue = attrValue
        .replace(/&/g, '&amp;')
        .replace(/&amp;([a-zA-Z0-9#]+;)/g, '&$1')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      cleanedAttrs.push(`${attrName}="${escapedValue}"`);
    }

    // Ensure rel="noopener noreferrer" for links with target="_blank"
    if (tagName === 'a' && cleanedAttrs.some(a => a === 'target="_blank"') && !cleanedAttrs.some(a => a.startsWith('rel='))) {
      cleanedAttrs.push('rel="noopener noreferrer"');
    }

    const attrsString = cleanedAttrs.length > 0 ? ` ${cleanedAttrs.join(' ')}` : '';
    return isSelfClosing ? `<${tagName}${attrsString} />` : `<${tagName}${attrsString}>`;
  });

  return html.trim();
};

export default sanitizeHtml;
