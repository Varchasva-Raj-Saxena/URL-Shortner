const routes = require('../src/routes');
const { connectProducer } = require('../src/kafka');
void connectProducer();

module.exports = function redirect(req, res) {
  const alias = req.query.alias;
  if (typeof alias !== 'string') return res.status(400).send('Invalid alias.');
  req.url = `/${encodeURIComponent(alias)}`;
  return routes.handle(req, res);
};
