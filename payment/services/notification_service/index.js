const amqp = require('amqplib');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const pool = require('./db');

const SERVICE_NAME = 'Notification Service';
const EXCHANGE = 'payment.events';
const ROUTING_KEY = 'payment.created';
const QUEUE = 'notification.payment-created';
const MAX_RETRIES = 3;

const EMAIL_USER = process.env.EMAIL_USER;
const EMAIL_PASS = process.env.EMAIL_PASS;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const generateId = () => crypto.randomUUID();

function createTransporter() {
  if (!EMAIL_USER || !EMAIL_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: EMAIL_USER,
      pass: EMAIL_PASS,
    },
  });
}

async function logEvent({ event, status, retryCount = 0, message }) {
  await pool.query(
    `
    INSERT INTO event_history (
      id, event_id, event_name, routing_key, service_name,
      aggregate_id, status, retry_count, payload, message
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `,
    [
      generateId(),
      event.event_id,
      event.event_name,
      ROUTING_KEY,
      SERVICE_NAME,
      event.payment_id,
      status,
      retryCount,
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

async function sendPaymentEmail(event) {
  if (process.env.SIMULATE_NOTIFICATION_FAILURE === 'true') {
    throw new Error('Simulated notification failure');
  }

  const transporter = createTransporter();

  if (!transporter) {
    console.log(`[${SERVICE_NAME}] Email config missing. Demo log only.`);
    return;
  }

  if (!event.customer_email) {
    console.log(`[${SERVICE_NAME}] Payment event has no customer_email`);
    return;
  }

  await transporter.sendMail({
    from: EMAIL_USER,
    to: event.customer_email,
    subject: 'Payment created',
    text: `Hello ${event.customer_name || 'customer'}, payment ${event.payment_id} was created for order ${event.order_id}. Amount: ${event.amount}.`,
  });
}

async function retryMessage(channel, msg, event, retryCount) {
  const nextRetry = retryCount + 1;
  console.log(`[${SERVICE_NAME}] Retry #${nextRetry}`);

  await logEvent({
    event,
    status: 'RETRY',
    retryCount: nextRetry,
    message: `[${SERVICE_NAME}] Retry #${nextRetry}`,
  });

  setTimeout(() => {
    channel.sendToQueue(QUEUE, msg.content, {
      contentType: 'application/json',
      persistent: true,
      headers: {
        retry_count: nextRetry,
      },
    });
  }, 1000);

  channel.ack(msg);
}

async function start() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
      await ensureSchema();
      const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://rabbitmq');
      const channel = await connection.createChannel();

      await channel.assertExchange(EXCHANGE, 'topic', {
        durable: true,
      });
      await channel.assertQueue(QUEUE, {
        durable: true,
      });
      await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);

      console.log(`[${SERVICE_NAME}] Listening for PaymentCreated`);

      channel.consume(QUEUE, async (msg) => {
        if (!msg) {
          return;
        }

        const event = JSON.parse(msg.content.toString());
        const retryCount = Number(msg.properties.headers?.retry_count || 0);

        try {
          console.log(`[${SERVICE_NAME}] Consumed PaymentCreated`);
          await logEvent({ event, status: 'CONSUMED', retryCount });
          await sendPaymentEmail(event);
          await logEvent({ event, status: 'COMPLETED', retryCount });
          channel.ack(msg);
        } catch (err) {
          console.error(`[${SERVICE_NAME}] Failed: ${err.message}`);

          if (retryCount < MAX_RETRIES) {
            await retryMessage(channel, msg, event, retryCount);
            return;
          }

          await logEvent({
            event,
            status: 'FAILED',
            retryCount,
            message: err.message,
          });
          channel.ack(msg);
        }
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
