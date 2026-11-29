import crypto from 'crypto';
import 'dotenv/config';

/**
 * Middleware to authenticate external automation services (e.g. Make.com).
 * Expected Header: X-Automation-Key
 * Expected Secret in Env: AUTOMATION_API_KEY
 */
const automationAuth = (req, res, next) => {
  const apiKey = req.header('x-automation-key') || req.header('X-Automation-Key');
  const secretKey = process.env.AUTOMATION_API_KEY;

  if (!secretKey) {
    console.error('[Automation Auth] AUTOMATION_API_KEY is not defined in server environment variables.');
    return res.status(500).json({
      success: false,
      message: 'Internal server configuration error: automation API key is not configured.'
    });
  }

  if (!apiKey) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: Missing X-Automation-Key header.'
    });
  }

  // Timing-safe comparison to prevent timing attacks
  try {
    const keyBuffer = Buffer.from(apiKey);
    const secretBuffer = Buffer.from(secretKey);

    if (keyBuffer.length !== secretBuffer.length || !crypto.timingSafeEqual(keyBuffer, secretBuffer)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Invalid automation key.'
      });
    }
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: Invalid automation key.'
    });
  }

  // Log successful authorization without exposing secrets
  console.log(`[Automation Auth] Authorized request to ${req.originalUrl} at ${new Date().toISOString()}`);
  next();
};

export default automationAuth;
