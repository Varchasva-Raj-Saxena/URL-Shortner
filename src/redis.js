const Redis = require('ioredis');
const { redisUrl } = require('./config');

const redis = new Redis(redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy: (attempt) => Math.min(attempt * 250, 3000)
});
redis.on('error', (error) => console.error('Redis unavailable:', error.message));

async function connect() {
  if (redis.status === 'wait') await redis.connect();
}

module.exports = { redis, connect };
