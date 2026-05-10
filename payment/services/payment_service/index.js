const express = require('express');
const cors = require('cors');
const pool = require('./db');
const amqp = require('amqplib');
const axios = require('axios');
const crypto = require('crypto');
const verifyToken = require('./middleware/authMiddleware');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 3002;

// Simple UUID-like generator
const generateId = () => crypto.randomUUID();

// Health check
app.get('/', (req, res) => {
    res.send('Payment Service is running');
});

// Payment API
app.post('/payments', verifyToken, async (req, res) => {
    try {
        const { order_id, idempotency_key } = req.body;

        if (!order_id || !idempotency_key) {
            return res.status(400).json({
                message: 'order_id and idempotency_key are required',
            });
        }

        //
        // 1. Check idempotency
        //
        const existing = await pool.query(
            'SELECT * FROM payments WHERE idempotency_key = $1',
            [idempotency_key]
        );

        if (existing.rows.length > 0) {
            const existingPayment = existing.rows[0];

            if (req.user.role !== 'ADMIN') {
                const existingOrder = await pool.query(
                    'SELECT user_id FROM orders WHERE id = $1',
                    [existingPayment.order_id]
                );

                if (
                    existingOrder.rows.length === 0
                    || existingOrder.rows[0].user_id !== req.user.userId
                ) {
                    return res.status(403).json({
                        message: 'Forbidden',
                    });
                }
            }

            return res.json({
                message: 'Duplicate payment prevented',
                payment: existingPayment,
            });
        }

        //
        // 2. Get order
        //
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
            return res.status(403).json({
                message: 'Forbidden',
            });
        }

        //
        // 3. Prevent double payment
        //
        if (order.status === 'PAID') {
            return res.status(400).json({
                message: 'Order already paid',
            });
        }

        //
        // 4. Get actual amount
        //
        const amount = order.total_amount;

        console.log('Processing payment with amount:', amount);

        //
        // 5. Fake payment processing
        //
        const paymentId = generateId();

        const result = await pool.query(
            `
            INSERT INTO payments (
                id,
                order_id,
                amount,
                status,
                idempotency_key
            )
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *
            `,
            [
                paymentId,
                order_id,
                amount,
                'SUCCESS',
                idempotency_key
            ]
        );

        //
        // 6. Update order status
        //
        await pool.query(
            `
            UPDATE orders
            SET status = $1
            WHERE id = $2
            `,
            ['PAID', order_id]
        );

        //
        // 7. Publish event
        //
        channel.publish(
            'payment.success',
            '',
            Buffer.from(
                JSON.stringify({
                    order_id,
                    payment_id: paymentId,
                    customer_email: order.customer_email,
                    customer_name: order.customer_name,
                    amount,
                    status: 'SUCCESS',
                })
            )
        );

        res.json(result.rows[0]);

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
                        <h1>Payment already completed</h1>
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

        const amount = order.total_amount;
        const paymentId = generateId();

        await pool.query(
            `
            INSERT INTO payments (
                id,
                order_id,
                amount,
                status,
                idempotency_key
            )
            VALUES ($1, $2, $3, $4, $5)
            `,
            [
                paymentId,
                order_id,
                amount,
                'SUCCESS',
                idempotency_key
            ]
        );

        await pool.query(
            `
            UPDATE orders
            SET status = $1
            WHERE id = $2
            `,
            ['PAID', order_id]
        );

        channel.publish(
            'payment.success',
            '',
            Buffer.from(
                JSON.stringify({
                    order_id,
                    payment_id: paymentId,
                    customer_email: order.customer_email,
                    customer_name: order.customer_name,
                    amount,
                    status: 'SUCCESS',
                })
            )
        );

        res.send(`
            <html>
                <body style="font-family: Arial; text-align: center; padding: 40px;">
                    <h1>Payment successful</h1>
                    <p>Order ${order_id} has been paid.</p>
                    <p>You can close this page.</p>
                </body>
            </html>
        `);
    } catch (err) {
        console.error(err);
        res.status(500).send('<h1>QR payment error</h1>');
    }
});

app.listen(PORT, () => {
    console.log(`Payment Service running on port ${PORT}`);
});

let channel;

async function connectRabbitMQ() {
    let retries = 0;
    const maxRetries = 30;
    
    while (retries < maxRetries) {
        try {
            const connection = await amqp.connect('amqp://rabbitmq');
            channel = await connection.createChannel();

            await channel.assertExchange('payment.success', 'fanout', {
                durable: false,
            });

            console.log('Connected to RabbitMQ');
            return;
        } catch (err) {
            retries++;
            console.log(`Failed to connect to RabbitMQ (attempt ${retries}/${maxRetries}), retrying in 1s...`);
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
    }
    
    console.error('Failed to connect to RabbitMQ after maximum retries');
}

connectRabbitMQ();
