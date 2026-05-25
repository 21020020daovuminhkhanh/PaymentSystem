const express = require('express');
const cors = require('cors');
const pool = require('./db');
const amqp = require('amqplib');
const crypto = require('crypto');
const verifyToken = require('./middleware/authMiddleware');
const requireRole = require('./middleware/roleMiddleware');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3001;

// Simple UUID-like generator
const generateId = () => crypto.randomUUID();

// Health check
app.get('/', (req, res) => {
  res.send('Order Service is running');
});

app.get('/products', async (req, res) => {
  try {
    const demoProducts = [
      {
        id: generateId(),
        name: 'Basic T-Shirt',
        description: 'Cotton shirt for daily use',
        price: 100,
        stock: 20,
      },
      {
        id: generateId(),
        name: 'Wireless Mouse',
        description: 'Compact mouse for study and work',
        price: 250,
        stock: 15,
      },
      {
        id: generateId(),
        name: 'Notebook',
        description: 'A5 notebook for quick notes',
        price: 50,
        stock: 30,
      },
      {
        id: generateId(),
        name: 'USB-C Cable',
        description: 'Charging cable for mobile devices',
        price: 80,
        stock: 25,
      },
      {
        id: generateId(),
        name: 'Keyboard',
        description: 'Basic keyboard for office work',
        price: 300,
        stock: 12,
      },
      {
        id: generateId(),
        name: 'Water Bottle',
        description: 'Reusable bottle for daily carry',
        price: 120,
        stock: 18,
      },
    ];

    for (const product of demoProducts) {
      await pool.query(
        `
        INSERT INTO products (id, name, description, price, stock)
        SELECT $1::uuid, $2::varchar, $3::text, $4::int, $5::int
        WHERE NOT EXISTS (
          SELECT 1 FROM products WHERE name = $2::varchar
        )
        `,
        [
          product.id,
          product.name,
          product.description,
          product.price,
          product.stock,
        ]
      );
    }

    const result = await pool.query(
      'SELECT * FROM products ORDER BY created_at DESC'
    );

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching products');
  }
});

app.post('/products', verifyToken, requireRole('SELLER', 'ADMIN'), async (req, res) => {
  try {
    const { name, description, price, stock } = req.body;

    if (!name || !price) {
      return res.status(400).json({
        message: 'Product name and price are required',
      });
    }

    const id = generateId();

    const result = await pool.query(
      `
      INSERT INTO products (
        id,
        seller_id,
        name,
        description,
        price,
        stock
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
      `,
      [
        id,
        req.user.userId,
        name,
        description || '',
        Number(price),
        Number(stock || 0),
      ]
    );

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error creating product');
  }
});

app.get('/orders/:id', verifyToken, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      'SELECT * FROM orders WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    const order = result.rows[0];

    if (req.user.role !== 'ADMIN' && order.user_id !== req.user.userId) {
      return res.status(403).json({
        message: 'Forbidden',
      });
    }

    res.json(order);

  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching order');
  }
});

// Create Order
app.post('/orders', verifyToken, async (req, res) => {
  try {
    const {
      customer_email,
      customer_name,
      items,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: 'Order items are required',
      });
    }

    const totalAmount = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    const id = generateId();

    const result = await pool.query(
      `
      INSERT INTO orders (
        id,
        user_id,
        customer_email,
        customer_name,
        total_amount,
        status
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
      `,
      [
        id,
        req.user.userId,
        customer_email,
        customer_name,
        totalAmount,
        'PENDING'
      ]
    );

    for (const item of items) {
      await pool.query(
        `
        INSERT INTO order_items (
          id,
          order_id,
          product_id,
          product_name,
          quantity,
          price_snapshot
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          generateId(),
          id,
          item.product_id,
          item.product_name,
          item.quantity,
          item.price
        ]
      );
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error creating order');
  }
});

// Get all orders
app.get('/orders', verifyToken, async (req, res) => {
  const result = req.user.role === 'ADMIN'
    ? await pool.query('SELECT * FROM orders ORDER BY created_at DESC')
    : await pool.query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC',
      [req.user.userId]
    );

  res.json(result.rows);
});

app.listen(PORT, () => {
  console.log(`Order Service running on port ${PORT}`);
});

async function startConsumer() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
      const connection = await amqp.connect('amqp://rabbitmq');
      const channel = await connection.createChannel();

      const exchange = 'payment.events';
      const queue = 'order.payment-status-changed';

      await channel.assertExchange(exchange, 'topic', {
        durable: true,
      });
      await channel.assertQueue(queue, {
        durable: true,
      });
      await channel.bindQueue(queue, exchange, 'payment.status_changed');

      console.log('Order Service listening for payment events...');

      channel.consume(queue, async (msg) => {
        const data = JSON.parse(msg.content.toString());

        if (data.status !== 'SUCCESS') {
          channel.ack(msg);
          return;
        }

        console.log('[Order Service] Consumed PaymentStatusChanged SUCCESS');
        console.log('Updating order status to PAID:', data.order_id);

        await pool.query(
          'UPDATE orders SET status = $1 WHERE id = $2',
          ['PAID', data.order_id]
        );

        channel.ack(msg);
      });

      return;
    } catch (err) {
      retries++;
      console.log(`Failed to connect to RabbitMQ (attempt ${retries}/${maxRetries}), retrying in 1s...`);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  console.error('Failed to connect to RabbitMQ after maximum retries');
}

startConsumer();
