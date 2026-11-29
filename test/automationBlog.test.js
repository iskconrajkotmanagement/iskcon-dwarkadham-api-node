import assert from 'assert';
import { sanitizeHtml, escapeHtml, stripHtmlToText, safeJsonLdStringify } from '../utils/htmlSanitizer.js';
import { slugify, createFallbackSlug, isValidIdentifier } from '../utils/slugGenerator.js';
import { validateAutomationPayload } from '../modules/automation/automation.controller.js';
import automationAuth from '../middleware/automationAuth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';

/**
 * Self-contained unit & integration test runner for Automation Blog Publishing & SEO Security.
 * Uses Node.js assert without requiring external test runners.
 */

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

const runTest = async (testName, testFn) => {
  totalTests++;
  try {
    await testFn();
    console.log(`  ✓ PASS: ${testName}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${testName}`);
    console.error(`    ${err.message}`);
    failedTests++;
  }
};

const mockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
      return this;
    }
  };
  return res;
};

const runAllTests = async () => {
  console.log('\n========================================');
  console.log('Running Automation & SEO Security Tests');
  console.log('========================================\n');

  // --------------------------------------------------------------------------
  // 1. AUTHENTICATION TESTS
  // --------------------------------------------------------------------------
  console.log('--- 1. Authentication Middleware Tests ---');

  await runTest('Reject request when AUTOMATION_API_KEY is not configured in env', async () => {
    const originalEnv = process.env.AUTOMATION_API_KEY;
    delete process.env.AUTOMATION_API_KEY;

    const req = { header: () => 'some-key', originalUrl: '/api/automation/blog-posts' };
    const res = mockRes();
    let nextCalled = false;

    automationAuth(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, 'Next should not be called');
    assert.strictEqual(res.statusCode, 500, 'Expected status 500');
    assert.match(res.body.message, /Internal server configuration error/i);

    process.env.AUTOMATION_API_KEY = originalEnv;
  });

  await runTest('Reject request when X-Automation-Key header is missing', async () => {
    process.env.AUTOMATION_API_KEY = 'test-secret-key-123';

    const req = { header: () => undefined, originalUrl: '/api/automation/blog-posts' };
    const res = mockRes();
    let nextCalled = false;

    automationAuth(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, 'Next should not be called');
    assert.strictEqual(res.statusCode, 401, 'Expected status 401');
    assert.match(res.body.message, /Missing X-Automation-Key/i);
  });

  await runTest('Reject request when X-Automation-Key is incorrect', async () => {
    process.env.AUTOMATION_API_KEY = 'test-secret-key-123';

    const req = { header: (h) => (h.toLowerCase() === 'x-automation-key' ? 'wrong-key-456' : null), originalUrl: '/api/automation/blog-posts' };
    const res = mockRes();
    let nextCalled = false;

    automationAuth(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, false, 'Next should not be called');
    assert.strictEqual(res.statusCode, 401, 'Expected status 401');
    assert.match(res.body.message, /Invalid automation key/i);
  });

  await runTest('Pass request when X-Automation-Key matches secret', async () => {
    process.env.AUTOMATION_API_KEY = 'test-secret-key-123';

    const req = { header: (h) => (h.toLowerCase() === 'x-automation-key' ? 'test-secret-key-123' : null), originalUrl: '/api/automation/blog-posts' };
    const res = mockRes();
    let nextCalled = false;

    automationAuth(req, res, () => { nextCalled = true; });

    assert.strictEqual(nextCalled, true, 'Next should be called');
    assert.strictEqual(res.statusCode, 200, 'Status should remain 200');
  });

  // --------------------------------------------------------------------------
  // 2. VALIDATION TESTS
  // --------------------------------------------------------------------------
  console.log('\n--- 2. Request Body Validation Tests ---');

  await runTest('Reject empty payload or missing title & content', async () => {
    const result = validateAutomationPayload({});
    assert.strictEqual(result.isValid, false);
    const fields = result.errors.map(e => e.field);
    assert.ok(fields.includes('title'), 'Missing title error expected');
    assert.ok(fields.includes('content'), 'Missing content error expected');
  });

  await runTest('Reject short title (< 3 chars)', async () => {
    const result = validateAutomationPayload({ title: 'ab', content: '<p>Valid content here...</p>' });
    assert.strictEqual(result.isValid, false);
    assert.ok(result.errors.some(e => e.field === 'title' && /at least 3 characters/i.test(e.message)));
  });

  await runTest('Reject title exceeding 300 characters', async () => {
    const longTitle = 'A'.repeat(301);
    const result = validateAutomationPayload({ title: longTitle, content: '<p>Valid content here...</p>' });
    assert.strictEqual(result.isValid, false);
    assert.ok(result.errors.some(e => e.field === 'title' && /exceed 300/i.test(e.message)));
  });

  await runTest('Reject short content (< 10 chars)', async () => {
    const result2 = validateAutomationPayload({ title: 'Valid Title', content: 'short' });
    assert.strictEqual(result2.isValid, false);
    assert.ok(result2.errors.some(e => e.field === 'content'));
  });

  await runTest('Reject invalid imageUrl format', async () => {
    const result = validateAutomationPayload({
      title: 'Valid Title',
      content: '<p>Valid content of sufficient length...</p>',
      imageUrl: 'ftp://invalidscheme.com/pic.jpg'
    });
    assert.strictEqual(result.isValid, false);
    assert.ok(result.errors.some(e => e.field === 'imageUrl'));
  });

  await runTest('Reject invalid source url format', async () => {
    const result = validateAutomationPayload({
      title: 'Valid Title',
      content: '<p>Valid content of sufficient length...</p>',
      sources: [{ title: 'Invalid Source', url: 'javascript:alert(1)' }]
    });
    assert.strictEqual(result.isValid, false);
    assert.ok(result.errors.some(e => e.field.includes('sources')));
  });

  await runTest('Accept complete valid automation payload', async () => {
    const result = validateAutomationPayload({
      title: 'The Glories of Bhagavad Gita',
      slug: 'glories-of-bhagavad-gita',
      excerpt: 'A brief summary of timeless wisdom.',
      content: '<p>The Bhagavad-gita is universally renowned as the jewel of India\'s spiritual wisdom.</p>',
      category: 'Spiritual Life',
      tags: ['Bhagavad-gita', 'Practical Spirituality'],
      metaTitle: 'The Glories of Bhagavad Gita | ISKCON Dwarka Dham',
      metaDescription: 'A brief summary of timeless wisdom from the Bhagavad-gita.',
      imageUrl: 'https://images.unsplash.com/photo-1544717305-2782549b5136',
      sources: [
        { title: 'Bhagavad Gita As It Is', url: 'https://vedabase.io/en/library/bg/' }
      ]
    });
    assert.strictEqual(result.isValid, true, 'Payload should be valid');
    assert.strictEqual(result.errors.length, 0);
  });

  // --------------------------------------------------------------------------
  // 3. HTML SANITIZATION & ESCAPING TESTS
  // --------------------------------------------------------------------------
  console.log('\n--- 3. HTML Sanitization & Escaping Tests ---');

  await runTest('Strip malicious <script> and <svg> tags completely', async () => {
    const input = '<p>Spiritual message</p><script>alert("Hacked!");</script><svg onload="alert(2)"></svg><p>Conclusion</p>';
    const cleaned = sanitizeHtml(input);
    assert.strictEqual(cleaned.includes('<script>'), false);
    assert.strictEqual(cleaned.includes('<svg'), false);
    assert.strictEqual(cleaned.includes('alert('), false);
    assert.ok(cleaned.includes('<p>Spiritual message</p>'));
    assert.ok(cleaned.includes('<p>Conclusion</p>'));
  });

  await runTest('Strip inline event handlers (onload, onerror, onclick)', async () => {
    const input = '<img src="https://example.com/pic.jpg" onerror="alert(1)" onload="fetch(\'/stolen\')" alt="Photo" />';
    const cleaned = sanitizeHtml(input);
    assert.strictEqual(cleaned.includes('onerror'), false);
    assert.strictEqual(cleaned.includes('onload'), false);
    assert.ok(cleaned.includes('src="https://example.com/pic.jpg"'));
    assert.ok(cleaned.includes('alt="Photo"'));
  });

  await runTest('Strip dangerous and entity-obfuscated javascript: URL schemes from links', async () => {
    const input = '<a href="javascript:stealCookie()">Click</a> <a href="&#106;avascript:alert(1)">Obfuscated</a> and <a href="https://vedabase.io">Vedabase</a>';
    const cleaned = sanitizeHtml(input);
    assert.strictEqual(cleaned.includes('javascript:'), false);
    assert.strictEqual(cleaned.includes('stealCookie'), false);
    assert.strictEqual(cleaned.includes('alert(1)'), false);
    assert.ok(cleaned.includes('href="https://vedabase.io"'));
  });

  await runTest('Enforce rel="noopener noreferrer" on target="_blank" links', async () => {
    const input = '<a href="https://iskcondwarkadham.com" target="_blank">ISKCON Dwarka Dham</a>';
    const cleaned = sanitizeHtml(input);
    assert.ok(cleaned.includes('target="_blank"'));
    assert.ok(cleaned.includes('rel="noopener noreferrer"'));
  });

  await runTest('Preserve safe blog formatting tags (p, h1, blockquote, ul, li, strong)', async () => {
    const input = '<h1>Title</h1><p>Text with <strong>bold</strong></p><blockquote>Quote</blockquote><ul><li>Bullet 1</li></ul>';
    const cleaned = sanitizeHtml(input);
    assert.strictEqual(cleaned, input);
  });

  await runTest('Safely escape HTML attributes and JSON-LD script breakouts', async () => {
    const escaped = escapeHtml('"><script>alert(1)</script>');
    assert.strictEqual(escaped, '&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');

    const jsonLd = safeJsonLdStringify({ title: '</script><script>alert(1)</script>' });
    assert.strictEqual(jsonLd.includes('</script>'), false);
    assert.ok(jsonLd.includes('\\u003c/script\\u003e'));

    const plain = stripHtmlToText('<p>Hare <strong>Krishna</strong> &amp; Welcome!</p>');
    assert.strictEqual(plain, 'Hare Krishna & Welcome!');
  });

  // --------------------------------------------------------------------------
  // 4. SLUG GENERATION & NORMALIZATION TESTS
  // --------------------------------------------------------------------------
  console.log('\n--- 4. Slug Generator Tests ---');

  await runTest('Slugify title into clean URL-safe string', async () => {
    const slug = slugify('  Chanting Hare Krishna: The Sublime Method!  ');
    assert.strictEqual(slug, 'chanting-hare-krishna-the-sublime-method');
  });

  await runTest('Slugify special symbols and multiple spaces', async () => {
    const slug = slugify('Srila Prabhupada\'s @ ISKCON Dwarka Dham #1 (2026)');
    assert.strictEqual(slug, 'srila-prabhupadas-iskcon-dwarka-dham-1-2026');
  });

  await runTest('Handle Gujarati and Hindi titles safely with transliteration and fallback', async () => {
    const gujaratiSlug = slugify('હરે કૃષ્ણ મહામંત્ર');
    assert.ok(gujaratiSlug.length > 0 && /^[a-z0-9-]+$/.test(gujaratiSlug), `Expected valid ASCII slug for Gujarati, got: ${gujaratiSlug}`);

    const hindiSlug = slugify('हरे कृष्ण महामंत्र');
    assert.ok(hindiSlug.length > 0 && /^[a-z0-9-]+$/.test(hindiSlug), `Expected valid ASCII slug for Hindi, got: ${hindiSlug}`);

    const fallback = createFallbackSlug('🕉️🪷', 'article');
    assert.match(fallback, /^article-[0-9a-f]{8}$/);
  });

  await runTest('Validate safe identifiers and reject injection payloads', async () => {
    assert.strictEqual(isValidIdentifier('glories-of-bhagavad-gita-2026'), true);
    assert.strictEqual(isValidIdentifier('65f1a2b3c4d5e6f7a8b9c0d1'), true);
    assert.strictEqual(isValidIdentifier('../etc/passwd'), false);
    assert.strictEqual(isValidIdentifier('{"$gt":""}'), false);
  });

  // --------------------------------------------------------------------------
  // 5. RATE LIMITING TESTS
  // --------------------------------------------------------------------------
  console.log('\n--- 5. Rate Limiting Tests ---');

  await runTest('Allow requests within rate limit and block requests exceeding limit', async () => {
    const limiter = createRateLimiter({
      windowMs: 60 * 1000,
      maxRequests: 2,
      message: 'Rate limit exceeded'
    });

    const req = { header: () => 'automation-client-1', ip: '127.0.0.1' };
    let calls = 0;
    const next = () => { calls++; };

    // Request 1: Allowed
    const res1 = mockRes();
    limiter(req, res1, next);
    assert.strictEqual(calls, 1);
    assert.strictEqual(res1.statusCode, 200);

    // Request 2: Allowed
    const res2 = mockRes();
    limiter(req, res2, next);
    assert.strictEqual(calls, 2);
    assert.strictEqual(res2.statusCode, 200);

    // Request 3: Blocked (429)
    const res3 = mockRes();
    limiter(req, res3, next);
    assert.strictEqual(calls, 2, 'Next should NOT be called on 3rd request');
    assert.strictEqual(res3.statusCode, 429, 'Expected status 429');
    assert.strictEqual(res3.body.success, false);
    assert.ok(res3.headers['retry-after'], 'Retry-After header expected');
  });

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log('\n========================================');
  console.log(`Test Results: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('========================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
};

runAllTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
