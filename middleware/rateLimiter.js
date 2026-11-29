/**
 * Lightweight in-memory rate limiter for automation routes.
 * Prevents runaway loops or rapid repeated submissions without external Redis dependencies.
 */

export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000, // 15 minutes default
  maxRequests = 30,          // 30 requests per window
  message = 'Too many requests. Please try again later.'
} = {}) => {
  const ipHits = new Map();

  // Periodically clean up expired entries every 10 minutes to prevent memory leaks
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of ipHits.entries()) {
      if (now > record.resetTime) {
        ipHits.delete(key);
      }
    }
  }, 10 * 60 * 1000).unref(); // unref so it won't keep the event loop open

  return (req, res, next) => {
    const clientKey = req.header('x-automation-key') || req.ip || req.connection?.remoteAddress || 'unknown';
    const now = Date.now();

    let record = ipHits.get(clientKey);

    if (!record || now > record.resetTime) {
      record = {
        count: 1,
        resetTime: now + windowMs
      };
      ipHits.set(clientKey, record);
      return next();
    }

    record.count++;

    if (record.count > maxRequests) {
      const retryAfterSec = Math.ceil((record.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfterSec);
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds: retryAfterSec
      });
    }

    next();
  };
};

export const automationRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many automation requests. Please try again later.'
});

export default automationRateLimiter;
