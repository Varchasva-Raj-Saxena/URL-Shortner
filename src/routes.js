const express = require('express');
const crypto = require('node:crypto');
const db = require('./db');
const { redis } = require('./redis');
const { publishClick } = require('./kafka');
const { baseUrl } = require('./config');
const { createUrlSchema, parseHttpUrl } = require('./validation');
const { rateLimit } = require('./rate-limit');

const router = express.Router();
const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
function randomAlias(length = 7) {
  let result = '';
  for (let i = 0; i < length; i++) result += chars[crypto.randomInt(chars.length)];
  return result;
}
function cacheTtl(expiresAt) {
  if (!expiresAt) return 60 * 60 * 24;
  return Math.max(1, Math.min(60 * 60 * 24, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
}
async function cacheUrl(alias, url, expiresAt) {
  const ttl = cacheTtl(expiresAt);
  await redis.set(`url:alias:${alias}`, JSON.stringify({ url, expiresAt }), 'EX', ttl);
  await redis.set(`url:long:${encodeURIComponent(url)}`, alias, 'EX', ttl);
}

router.post('/api/urls', rateLimit, async (req, res, next) => {
  const parsedBody = createUrlSchema.safeParse(req.body);
  if (!parsedBody.success) return res.status(400).json({ error: 'Invalid request', details: parsedBody.error.flatten() });
  const safeUrl = parseHttpUrl(parsedBody.data.url);
  if (!safeUrl) return res.status(400).json({ error: 'Only HTTP and HTTPS URLs are allowed.' });
  let expiresAt = parsedBody.data.expiresAt || null;
  if (expiresAt && new Date(expiresAt) <= new Date()) return res.status(400).json({ error: 'Expiry must be in the future.' });
  const alias = parsedBody.data.alias || randomAlias();
  try {
    const statsToken = crypto.randomBytes(32).toString('base64url');
    const statsTokenHash = crypto.createHash('sha256').update(statsToken).digest('hex');
    const result = await db.query(
      'INSERT INTO urls (alias, long_url, expires_at, stats_token_hash) VALUES ($1, $2, $3, $4) RETURNING id, alias, long_url, created_at, expires_at',
      [alias, safeUrl, expiresAt, statsTokenHash]
    );
    await cacheUrl(alias, safeUrl, expiresAt).catch((error) => console.warn('URL cache write failed:', error.message));
    return res.status(201).json({ ...result.rows[0], shortUrl: `${baseUrl}/${alias}`, statsToken });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'That alias is already in use.' });
    next(error);
  }
});

router.get('/api/stats/:alias', async (req, res, next) => {
  if (!/^[A-Za-z0-9]{1,8}$/.test(req.params.alias)) return res.status(400).json({ error: 'Invalid alias.' });
  try {
    const result = await db.query(`SELECT u.alias, u.long_url, u.created_at, u.expires_at, u.stats_token_hash,
      COUNT(c.id)::int AS clicks,
      COALESCE(json_agg(json_build_object('clickedAt', c.clicked_at, 'ip', c.ip_address, 'userAgent', c.user_agent)
        ORDER BY c.clicked_at DESC) FILTER (WHERE c.id IS NOT NULL), '[]') AS recentClicks
      FROM urls u LEFT JOIN clicks c ON c.url_id = u.id WHERE u.alias = $1
      GROUP BY u.id`, [req.params.alias]);
    if (!result.rowCount) return res.status(404).json({ error: 'Short URL not found.' });
    const authorization = req.get('authorization') || '';
    const suppliedToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    const suppliedHash = crypto.createHash('sha256').update(suppliedToken).digest();
    const storedHash = Buffer.from(result.rows[0].stats_token_hash || '', 'hex');
    if (storedHash.length !== suppliedHash.length || !crypto.timingSafeEqual(storedHash, suppliedHash)) {
      return res.status(401).json({ error: 'Stats access token is missing or invalid. Only the creator can view this dashboard.' });
    }
    delete result.rows[0].stats_token_hash;
    return res.json(result.rows[0]);
  } catch (error) { next(error); }
});

router.get('/:alias([A-Za-z0-9]{1,8})', async (req, res, next) => {
  const { alias } = req.params;
  try {
    let target;
    const cached = await redis.get(`url:alias:${alias}`).catch(() => null);
    if (cached) target = JSON.parse(cached);
    if (!target) {
      const result = await db.query('SELECT id, long_url, expires_at FROM urls WHERE alias = $1', [alias]);
      if (!result.rowCount) return res.status(404).send('Short URL not found.');
      target = { id: result.rows[0].id, url: result.rows[0].long_url, expiresAt: result.rows[0].expires_at };
      await cacheUrl(alias, target.url, target.expiresAt).catch((error) => console.warn('URL cache write failed:', error.message));
    }
    if (target.expiresAt && new Date(target.expiresAt) <= new Date()) {
      await db.query('DELETE FROM urls WHERE alias = $1', [alias]);
      await redis.del(`url:alias:${alias}`, `url:long:${encodeURIComponent(target.url)}`).catch(() => {});
      return res.status(410).send('This short URL has expired.');
    }
    const urlId = target.id || (await db.query('SELECT id FROM urls WHERE alias = $1', [alias])).rows[0]?.id;
    if (urlId) {
      const event = { urlId, alias, clickedAt: new Date().toISOString(), ip: req.ip, userAgent: req.get('user-agent') || '' };
      void publishClick(event);
    }
    return res.redirect(302, target.url);
  } catch (error) { next(error); }
});

module.exports = router;
