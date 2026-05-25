const express = require('express');
const cors = require('cors');
const pool = require('./db');
const amqp = require('amqplib');
const axios = require('axios');
const crypto = require('crypto');
const verifyToken = require('./middleware/authMiddleware');
const requireRole = require('./middleware/roleMiddleware');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3002;
const SERVICE_NAME = 'Payment Service';
const EXCHANGE = 'payment.events';
const ROUTING_KEYS = {
  paymentCreated: 'payment.created',
  paymentStatusChanged: 'payment.status_changed',
};

let channel;

const generateId = () => crypto.randomUUID();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ensureSchema() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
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
      return;
    } catch (err) {
      retries += 1;
      console.log(`[${SERVICE_NAME}] PostgreSQL connect attempt ${retries}/${maxRetries} failed`);
      await wait(1000);
    }
  }

  throw new Error('PostgreSQL is not ready');
}

function toEventName(routingKey) {
  return routingKey
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

async function logEvent({ event, routingKey, serviceName, status, retryCount = 0, message }) {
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
      routingKey,
      serviceName,
      event.payment_id || event.order_id || null,
      status,
      retryCount,
      event,
      message || null,
    ]
  );
}

async function publishEvent(routingKey, payload) {
  if (!channel) {
    throw new Error('RabbitMQ channel is not ready');
  }

  const event = {
    event_id: generateId(),
    event_name: toEventName(routingKey),
    occurred_at: new Date().toISOString(),
    ...payload,
  };

  channel.publish(
    EXCHANGE,
    routingKey,
    Buffer.from(JSON.stringify(event)),
    {
      contentType: 'application/json',
      persistent: true,
      headers: {
        retry_count: 0,
      },
    }
  );

  await logEvent({
    event,
    routingKey,
    serviceName: SERVICE_NAME,
    status: 'PUBLISHED',
    message: `[Broker] Published ${event.event_name}`,
  });

  console.log(`[Broker] Published ${event.event_name}`);
  return event;
}

async function connectRabbitMQ() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://rabbitmq');
      channel = await connection.createChannel();

      await channel.assertExchange(EXCHANGE, 'topic', {
        durable: true,
      });

      await startPaymentProcessor(channel);
      console.log(`[${SERVICE_NAME}] Connected to RabbitMQ`);
      return;
    } catch (err) {
      retries += 1;
      console.log(`[${SERVICE_NAME}] RabbitMQ connect attempt ${retries}/${maxRetries} failed`);
      await wait(1000);
    }
  }

  console.error(`[${SERVICE_NAME}] Failed to connect to RabbitMQ`);
}

async function startPaymentProcessor(consumerChannel) {
  const queue = 'payment.processor.payment-created';

  await consumerChannel.assertQueue(queue, {
    durable: true,
  });
  await consumerChannel.bindQueue(queue, EXCHANGE, ROUTING_KEYS.paymentCreated);
  await consumerChannel.prefetch(1);

  console.log(`[${SERVICE_NAME}] Payment processor listening for PaymentCreated`);

  consumerChannel.consume(queue, async (msg) => {
    if (!msg) {
      return;
    }

    const event = JSON.parse(msg.content.toString());

    try {
      console.log(`[${SERVICE_NAME}] Consumed PaymentCreated`);
      await logEvent({
        event,
        routingKey: ROUTING_KEYS.paymentCreated,
        serviceName: `${SERVICE_NAME} Processor`,
        status: 'CONSUMED',
      });

      await pool.query(
        'UPDATE payments SET status = $1 WHERE id = $2',
        ['PROCESSING', event.payment_id]
      );

      await publishEvent(ROUTING_KEYS.paymentStatusChanged, {
        payment_id: event.payment_id,
        order_id: event.order_id,
        amount: event.amount,
        status: 'PROCESSING',
      });

      await wait(Number(process.env.PAYMENT_PROCESSING_DELAY_MS || 2500));

      const finalStatus = process.env.SIMULATE_PAYMENT_FAILURE === 'true'
        ? 'FAILED'
        : 'SUCCESS';

      await pool.query(
        'UPDATE payments SET status = $1 WHERE id = $2',
        [finalStatus, event.payment_id]
      );

      await publishEvent(ROUTING_KEYS.paymentStatusChanged, {
        payment_id: event.payment_id,
        order_id: event.order_id,
        amount: event.amount,
        status: finalStatus,
      });

      consumerChannel.ack(msg);
    } catch (err) {
      console.error(`[${SERVICE_NAME}] Processor failed: ${err.message}`);
      consumerChannel.nack(msg, false, true);
    }
  });
}

app.get('/', (req, res) => {
  res.send('Payment Service is running');
});

app.get('/payments/:id', verifyToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM payments WHERE id = $1', [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Payment not found' });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching payment');
  }
});

app.get('/events', verifyToken, requireRole('ADMIN'), async (req, res) => {
  try {
    const { payment_id, since, until, limit } = req.query;
    const filters = [];
    const values = [];
    const parsedLimit = Math.min(Number(limit) || 200, 500);

    if (payment_id) {
      values.push(payment_id);
      filters.push(`eh.aggregate_id = $${values.length}`);
    }

    if (since) {
      values.push(new Date(since));
      filters.push(`eh.created_at >= $${values.length}`);
    }

    if (until) {
      values.push(new Date(until));
      filters.push(`eh.created_at <= $${values.length}`);
    }

    values.push(parsedLimit);

    const whereClause = filters.length
      ? `WHERE ${filters.join(' AND ')}`
      : '';

    const baseQuery = `
      SELECT
        eh.*,
        p.order_id AS payment_order_id,
        p.amount AS payment_amount,
        p.status AS current_payment_status,
        o.user_id,
        o.customer_email,
        o.customer_name,
        u.email AS user_email,
        u.role AS user_role
      FROM event_history eh
      LEFT JOIN payments p
        ON p.id = eh.aggregate_id
        OR p.id = NULLIF(eh.payload->>'payment_id', '')::uuid
      LEFT JOIN orders o
        ON o.id = p.order_id
        OR o.id = NULLIF(eh.payload->>'order_id', '')::uuid
      LEFT JOIN users u
        ON u.id = o.user_id
    `;

    const result = await pool.query(
      `
      ${baseQuery}
      ${whereClause}
      ORDER BY eh.created_at DESC
      LIMIT $${values.length}
      `,
      values
    );

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching events');
  }
});

app.post('/payments', verifyToken, async (req, res) => {
  try {
    const { order_id, idempotency_key } = req.body;

    if (!order_id || !idempotency_key) {
      return res.status(400).json({
        message: 'order_id and idempotency_key are required',
      });
    }

    const existing = await pool.query(
      'SELECT * FROM payments WHERE idempotency_key = $1',
      [idempotency_key]
    );

    if (existing.rows.length > 0) {
      return res.json({
        message: 'Duplicate payment prevented',
        payment: existing.rows[0],
      });
    }

    const orderResponse = await axios.get(
      `http://order-service:3001/orders/${order_id}`,
      {
        headers: {
          Authorization: req.headers.authorization,
        },
      }
    );

    const order = orderResponse.data;

    if (req.user.role !== 'ADMIN' && order.user_id !== req.user.userId) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    if (order.status === 'PAID') {
      return res.status(400).json({ message: 'Order already paid' });
    }

    const paymentId = generateId();
    const amount = order.total_amount;

    const result = await pool.query(
      `
      INSERT INTO payments (id, order_id, amount, status, idempotency_key)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
      `,
      [paymentId, order_id, amount, 'PENDING', idempotency_key]
    );

    console.log(`[${SERVICE_NAME}] Payment created: ${paymentId}`);

    await publishEvent(ROUTING_KEYS.paymentCreated, {
      payment_id: paymentId,
      order_id,
      customer_email: order.customer_email,
      customer_name: order.customer_name,
      amount,
      status: 'PENDING',
    });

    res.status(202).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send('Payment error');
  }
});

app.get('/qr-pay/:orderId', (req, res, next) => {
  const { token } = req.query;

  if (!token) {
    return res.status(401).send('<h1>Missing payment token</h1>');
  }

  req.headers.authorization = `Bearer ${token}`;
  next();
}, verifyToken, async (req, res) => {
  try {
    const order_id = req.params.orderId;
    const idempotency_key = `qr-${order_id}`;

    const existing = await pool.query(
      'SELECT * FROM payments WHERE idempotency_key = $1',
      [idempotency_key]
    );

    if (existing.rows.length > 0) {
      return res.send(`
        <html>
          <body style="font-family: Arial; text-align: center; padding: 40px;">
            <h1>Payment already submitted</h1>
            <p>Status: ${existing.rows[0].status}</p>
            <p>You can close this page.</p>
          </body>
        </html>
      `);
    }

    const orderResponse = await axios.get(
      `http://order-service:3001/orders/${order_id}`,
      {
        headers: {
          Authorization: req.headers.authorization,
        },
      }
    );

    const order = orderResponse.data;

    if (req.user.role !== 'ADMIN' && order.user_id !== req.user.userId) {
      return res.status(403).send('<h1>Forbidden</h1>');
    }

    if (order.status === 'PAID') {
      return res.send(`
        <html>
          <body style="font-family: Arial; text-align: center; padding: 40px;">
            <h1>Order already paid</h1>
            <p>You can close this page.</p>
          </body>
        </html>
      `);
    }

    const paymentId = generateId();
    const amount = order.total_amount;

    await pool.query(
      `
      INSERT INTO payments (id, order_id, amount, status, idempotency_key)
      VALUES ($1, $2, $3, $4, $5)
      `,
      [paymentId, order_id, amount, 'PENDING', idempotency_key]
    );

    console.log(`[${SERVICE_NAME}] Payment created: ${paymentId}`);

    await publishEvent(ROUTING_KEYS.paymentCreated, {
      payment_id: paymentId,
      order_id,
      customer_email: order.customer_email,
      customer_name: order.customer_name,
      amount,
      status: 'PENDING',
    });

    res.send(`
      <html>
        <body style="font-family: Arial; text-align: center; padding: 40px;">
          <h1>Payment submitted</h1>
          <p>Payment ID: ${paymentId}</p>
          <p>Status will update asynchronously.</p>
          <p>You can close this page.</p>
        </body>
      </html>
    `);
  } catch (err) {
    console.error(err);
    res.status(500).send('<h1>QR payment error</h1>');
  }
});

app.listen(PORT, async () => {
  await ensureSchema();
  await connectRabbitMQ();
  console.log(`[${SERVICE_NAME}] Running on port ${PORT}`);
});
