import "dotenv/config";

/**
 * Middleware to authenticate server-to-server requests using an API Key.
 * Expected Header: x-api-key
 */
const apiKeyAuth = (req, res, next) => {
  const apiKey = req.header("x-api-key");
  const secretKey = process.env.VAPI_SECRET_KEY;

  if (!secretKey) {
    console.error("VAPI_SECRET_KEY is not defined in environment variables.");
    return res.status(500).json({ message: "Internal server configuration error" });
  }

  if (!apiKey || apiKey !== secretKey) {
    return res.status(401).json({ message: "Unauthorized: Invalid or missing API Key" });
  }

  next();
};

export default apiKeyAuth;
