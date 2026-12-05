const routes = require('../src/routes');
const { connectProducer } = require('../src/kafka');
void connectProducer();

module.exports = function createUrl(req, res) {
  req.url = '/api/urls';
  return routes.handle(req, res);
};
