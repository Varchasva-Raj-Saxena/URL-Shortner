require('dotenv').config();

module.exports = {
  port: Number(process.env.PORT || 3000),
  baseUrl: (process.env.BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`) || 'http://localhost:3000').replace(/\/$/, ''),
  databaseUrl: process.env.DATABASE_URL || 'postgres://shortener:shortener@localhost:5432/shortener',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  kafkaBrokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((s) => s.trim()),
  kafkaTopic: process.env.KAFKA_TOPIC || 'url-clicks',
  kafkaClientId: process.env.KAFKA_CLIENT_ID || 'url-shortener',
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 20),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000)
};
