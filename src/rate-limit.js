const { redis } = require('./redis');
const { rateLimitMax, rateLimitWindowMs } = require('./config');

// A Redis fixed-window counter; if Redis is down, allow the request so the API remains available.
async function rateLimit(req, res, next) {
  try {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const bucket = Math.floor(Date.now() / rateLimitWindowMs);
    const key = `rate:${ip}:${bucket}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.pexpire(key, rateLimitWindowMs);
    res.set('RateLimit-Limit', String(rateLimitMax));
    res.set('RateLimit-Remaining', String(Math.max(0, rateLimitMax - count)));
    if (count > rateLimitMax) return res.status(429).json({ error: 'Too many requests. Try again shortly.' });
  } catch (error) {
    console.warn('Rate limiter bypassed because Redis is unavailable:', error.message);
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
      return res.status(503).json({ error: 'Rate limiting is temporarily unavailable. Please retry shortly.' });
    }
  }
  next();
}

module.exports = { rateLimit };
