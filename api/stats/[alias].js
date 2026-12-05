const routes = require('../../src/routes');
const { connectProducer } = require('../../src/kafka');
void connectProducer();

module.exports = function getStats(req, res) {
  const alias = req.query.alias;
  if (typeof alias !== 'string') return res.status(400).json({ error: 'Invalid alias.' });
  req.url = `/api/stats/${encodeURIComponent(alias)}`;
  return routes.handle(req, res);
};
