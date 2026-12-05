const db = require('./db');
const { redis } = require('./redis');

async function removeExpiredUrls() {
  try {
    const result = await db.query('DELETE FROM urls WHERE expires_at IS NOT NULL AND expires_at <= NOW() RETURNING alias, long_url');
    for (const row of result.rows) {
      await redis.del(`url:alias:${row.alias}`, `url:long:${encodeURIComponent(row.long_url)}`).catch(() => {});
    }
    if (result.rowCount) console.log(`Removed ${result.rowCount} expired URL(s)`);
  } catch (error) { console.error('Expired URL cleanup failed:', error.message); }
}

function startCleanup() {
  void removeExpiredUrls();
  return setInterval(removeExpiredUrls, 60 * 60 * 1000);
}

module.exports = { startCleanup, removeExpiredUrls };
