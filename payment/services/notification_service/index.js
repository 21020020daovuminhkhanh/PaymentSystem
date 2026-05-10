const amqp = require('amqplib');
const nodemailer = require('nodemailer');

const EMAIL_USER = process.env.EMAIL_USER;
const EMAIL_PASS = process.env.EMAIL_PASS;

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

async function sendPaymentEmail(data) {
  const transporter = createTransporter();

  if (!transporter) {
    console.log('Email config missing. Set EMAIL_USER and EMAIL_PASS.');
    console.log('Payment success event:', data);
    return;
  }

  if (!data.customer_email) {
    console.log('Payment event has no customer_email:', data);
    return;
  }

  await transporter.sendMail({
    from: EMAIL_USER,
    to: data.customer_email,
    subject: 'Payment successful',
    text: `Hello ${data.customer_name || 'customer'}, your payment for order ${data.order_id} was successful. Amount: ${data.amount}.`,
  });

  console.log(`Email sent to ${data.customer_email} for order ${data.order_id}`);
}

async function start() {
  let retries = 0;
  const maxRetries = 30;

  while (retries < maxRetries) {
    try {
      const connection = await amqp.connect('amqp://rabbitmq');
      const channel = await connection.createChannel();

      const exchange = 'payment.success';
      const queue = 'notification.payment.success';

      await channel.assertExchange(exchange, 'fanout', {
        durable: false,
      });
      await channel.assertQueue(queue);
      await channel.bindQueue(queue, exchange, '');

      console.log('Notification Service listening...');

      channel.consume(queue, async (msg) => {
        const data = JSON.parse(msg.content.toString());

        try {
          await sendPaymentEmail(data);
          channel.ack(msg);
        } catch (err) {
          console.error('Email send failed:', err.message);
          channel.ack(msg);
        }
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

start();
