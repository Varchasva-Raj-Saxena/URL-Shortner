const { Kafka, logLevel } = require('kafkajs');
const { kafkaBrokers, kafkaClientId, kafkaTopic } = require('./config');

const kafka = new Kafka({ clientId: kafkaClientId, brokers: kafkaBrokers, logLevel: logLevel.ERROR,
  retry: { initialRetryTime: 250, retries: 2 } });
const producer = kafka.producer({ allowAutoTopicCreation: true });
let producerReady = false;

async function connectProducer() {
  try {
    await producer.connect();
    producerReady = true;
    console.log('Kafka analytics producer connected');
  } catch (error) {
    producerReady = false;
    console.error('Kafka unavailable; redirects will continue without analytics:', error.message);
  }
}

async function publishClick(event) {
  if (!producerReady) return false;
  try {
    await producer.send({ topic: kafkaTopic, messages: [{ key: String(event.urlId), value: JSON.stringify(event) }] });
    return true;
  } catch (error) {
    producerReady = false;
    console.error('Could not publish click event:', error.message);
    return false;
  }
}

async function closeProducer() {
  if (producerReady) await producer.disconnect();
}

module.exports = { kafka, producer, connectProducer, publishClick, closeProducer };
