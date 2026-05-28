import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';
import QRCode from 'qrcode';
import { getAuthConfig, ORDER_API, PAYMENT_API } from '../api/config';
import { getCart, getToken, getUser } from '../utils/storage';
import '../styles/layout.css';
import '../styles/checkout.css';

function CheckoutPage() {
  const navigate = useNavigate();
  const user = getUser();
  const [cart, setCart] = useState(getCart);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState(user.email || '');
  const [message, setMessage] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState('form');
  const [createdOrder, setCreatedOrder] = useState(null);
  const [activePayment, setActivePayment] = useState(null);
  const [qrImage, setQrImage] = useState('');

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const checkPaymentStatus = useCallback(async () => {
    if (!createdOrder) {
      return;
    }

    if (activePayment) {
      const paymentRes = await axios.get(
        `${PAYMENT_API}/payments/${activePayment.id}`,
        getAuthConfig()
      );
      setActivePayment(paymentRes.data);

      if (paymentRes.data.status === 'SUCCESS') {
        localStorage.removeItem('cart');
        setCart([]);
        setCheckoutStep('success');
        setMessage('Payment success. Event consumers processed asynchronously.');
      }

      if (paymentRes.data.status === 'FAILED') {
        setMessage('Payment failed. Check event history and service logs.');
      }

      return;
    }

    const orderRes = await axios.get(
      `${ORDER_API}/orders/${createdOrder.id}`,
      getAuthConfig()
    );

    if (orderRes.data.status === 'PAID') {
      localStorage.removeItem('cart');
      setCart([]);
      setCheckoutStep('success');
      setMessage('Payment success. Event consumers processed asynchronously.');
    }
  }, [activePayment, createdOrder]);

  useEffect(() => {
    if (checkoutStep !== 'qr' || !createdOrder) {
      return undefined;
    }

    let isActive = true;
    const qrPayload = `${PAYMENT_API}/qr-pay/${createdOrder.id}?token=${encodeURIComponent(getToken())}`;

    QRCode.toDataURL(qrPayload, {
      width: 220,
      margin: 2,
    }).then((dataUrl) => {
      if (isActive) {
        setQrImage(dataUrl);
      }
    });

    const timer = setInterval(() => {
      if (isActive) {
        checkPaymentStatus();
      }
    }, 2000);

    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [checkoutStep, createdOrder, activePayment, checkPaymentStatus]);

  if (cart.length === 0 && checkoutStep !== 'success') {
    return <Navigate to="/home" replace />;
  }

  const confirmOrder = async (event) => {
    event.preventDefault();
    setIsProcessing(true);
    setMessage('');

    try {
      const orderRes = await axios.post(
        `${ORDER_API}/orders`,
        {
          customer_name: customerName,
          customer_email: customerEmail,
          items: cart.map((item) => ({
            product_id: item.id,
            product_name: item.name,
            quantity: item.quantity,
            price: item.price,
          })),
        },
        getAuthConfig()
      );

      setCreatedOrder(orderRes.data);
      setCheckoutStep('qr');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Create order failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const startDemoPayment = async () => {
    if (!createdOrder) {
      return;
    }

    setIsProcessing(true);
    setMessage('');

    try {
      const paymentRes = await axios.post(
        `${PAYMENT_API}/payments`,
        {
          order_id: createdOrder.id,
          idempotency_key: `demo-${createdOrder.id}`,
        },
        getAuthConfig()
      );

      const payment = paymentRes.data.payment || paymentRes.data;
      setActivePayment(payment);
      setMessage('PaymentCreated event published. Watching async consumers...');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Create payment failed');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <main className="app-page">
      <button onClick={() => navigate('/home')}>Back to Home</button>

      <section className="checkout-panel">
        <h1>Checkout</h1>

        {checkoutStep === 'form' && (
          <>
            <div className="order-box">
              {cart.map((item) => (
                <div key={item.id} className="checkout-row">
                  <span>{item.name}</span>
                  <span>{item.quantity} x {item.price}</span>
                  <strong>{item.quantity * item.price}</strong>
                </div>
              ))}

              <h2>Total: {total}</h2>
            </div>

            <form onSubmit={confirmOrder} className="form-stack">
              <input
                type="text"
                placeholder="Customer name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />

              <input
                type="email"
                placeholder="Customer email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                required
              />

              <button type="submit" disabled={isProcessing}>
                {isProcessing ? 'Processing...' : 'Confirm'}
              </button>
            </form>
          </>
        )}

        {checkoutStep === 'qr' && (
          <section className="qr-panel">
            <h2>Scan QR to Pay</h2>
            {qrImage ? (
              <img src={qrImage} alt="Payment QR code" className="qr-image" />
            ) : (
              <div className="qr-placeholder">Generating QR...</div>
            )}
            <p>Order ID: {createdOrder?.id}</p>
            <h3>Amount: {createdOrder?.total_amount}</h3>
            <button onClick={startDemoPayment} disabled={isProcessing || Boolean(activePayment)}>
              {isProcessing ? 'Submitting...' : 'Start Demo Payment'}
            </button>

            {activePayment && (
              <div className="status-box">
                <strong>Payment Status: {activePayment.status}</strong>
                <span>Payment ID: {activePayment.id}</span>
              </div>
            )}
          </section>
        )}

        {checkoutStep === 'success' && (
          <section className="success-panel">
            <h2>Payment Successful</h2>
            <p>Your order has been paid successfully.</p>
            <button onClick={() => navigate('/home')}>Back to Home</button>
          </section>
        )}

        {message && <p>{message}</p>}
      </section>
    </main>
  );
}

export default CheckoutPage;
