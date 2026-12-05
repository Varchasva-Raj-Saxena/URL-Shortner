const db = require('./db');
const { kafka } = require('./kafka');
const { kafkaTopic, kafkaClientId } = require('./config');

async function start() {
  const consumer = kafka.consumer({ groupId: `${kafkaClientId}-analytics` });
  await consumer.connect();
  await consumer.subscribe({ topic: kafkaTopic, fromBeginning: false });
  console.log(`Analytics worker consuming ${kafkaTopic}`);
  await consumer.run({ eachMessage: async ({ message }) => {
    const event = JSON.parse(message.value.toString());
    await db.query('INSERT INTO clicks (url_id, clicked_at, ip_address, user_agent) VALUES ($1, $2, $3, $4)',
      [event.urlId, event.clickedAt, event.ip || null, event.userAgent || null]);
  } });
  const shutdown = async () => { await consumer.disconnect(); await db.close(); process.exit(0); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((error) => { console.error('Analytics worker failed:', error); process.exit(1); });
