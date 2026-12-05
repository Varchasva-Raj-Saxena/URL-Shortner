const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const db = require('./db');
const { redis, connect: connectRedis } = require('./redis');
const { connectProducer, closeProducer } = require('./kafka');
const { startCleanup } = require('./cleanup');
const { port } = require('./config');
const routes = require('./routes');

async function start() {
  await db.query('SELECT 1');
  try { await connectRedis(); } catch (error) { console.warn('Starting without Redis:', error.message); }
  void connectProducer();

  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], imgSrc: ["'self'", 'data:'] } } }));
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.get('/stats/:alias', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
  app.use(routes);
  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'Internal server error.' });
  });
  const cleanupTimer = startCleanup();
  const server = app.listen(port, () => console.log(`URL shortener listening on http://localhost:${port}`));

  const shutdown = () => {
    clearInterval(cleanupTimer);
    server.close(async () => {
      await closeProducer().catch(() => {});
      await redis.quit().catch(() => {});
      await db.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((error) => { console.error('Application failed to start:', error); process.exit(1); });
