const { removeExpiredUrls } = require('../src/cleanup');
const { connect } = require('../src/redis');

module.exports = async function cleanup(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'Cleanup is not configured.' });
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized.' });
  try {
    await connect();
    await removeExpiredUrls();
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Scheduled cleanup failed:', error);
    return res.status(500).json({ error: 'Cleanup failed.' });
  }
};
