const amqp = require('amqplib');
const crypto = require('crypto');
const pool = require('./db');

const SERVICE_NAME = 'Audit Service';
const EXCHANGE = 'payment.events';
const QUEUE = 'audit.payment-events';
const BINDINGS = ['payment.created', 'payment.status_changed'];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const generateId = () => crypto.randomUUID();

async function logEvent(event, routingKey, status, message) {
  await pool.query(
    `
    INSERT INTO event_history (
      id, event_id, event_name, routing_key, service_name,
      aggregate_id, status, retry_count, payload, message
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9)
    `,
    [
      generateId(),
      event.event_id,
      event.event_name,
      routingKey,
      SERVICE_NAME,
      event.payment_id || null,
      status,
      event,
      message || null,
    ]
  );
}

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS event_history (
      id UUID PRIMARY KEY,
      event_id UUID NOT NULL,
      event_name VARCHAR(100) NOT NULL,
      routing_key VARCHAR(100) NOT NULL,
      service_name VARCHAR(100) NOT NULL,
      aggregate_id UUID,
      status VARCHAR(50) NOT NULL,
      retry_count INT NOT NULL DEFAULT 0,
      payload JSONB NOT NULL,
      message TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

async function start() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
      await ensureSchema();
      const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://rabbitmq');
      const channel = await connection.createChannel();

      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      await channel.assertQueue(QUEUE, { durable: true });

      for (const binding of BINDINGS) {
        await channel.bindQueue(QUEUE, EXCHANGE, binding);
      }

      console.log(`[${SERVICE_NAME}] Listening for payment events`);

      channel.consume(QUEUE, async (msg) => {
        if (!msg) {
          return;
        }

        const event = JSON.parse(msg.content.toString());
        const routingKey = msg.fields.routingKey;

        console.log(`[${SERVICE_NAME}] Consumed ${event.event_name}`);
        await logEvent(event, routingKey, 'CONSUMED', `[${SERVICE_NAME}] Audit record saved`);
        channel.ack(msg);
      });

      return;
    } catch (err) {
      retries += 1;
      console.log(`[${SERVICE_NAME}] RabbitMQ connect attempt ${retries}/${maxRetries} failed`);
      await wait(1000);
    }
  }

  console.error(`[${SERVICE_NAME}] Failed to connect to RabbitMQ`);
}

start();
