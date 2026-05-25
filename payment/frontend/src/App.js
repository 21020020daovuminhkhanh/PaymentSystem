import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import axios from 'axios';
import QRCode from 'qrcode';

const USER_API = 'http://localhost:3003';
const ORDER_API = 'http://localhost:3001';
const PAYMENT_API = 'http://localhost:3002';

function getToken() {
  return localStorage.getItem('token');
}

function getAuthConfig() {
  return {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  };
}

function getUser() {
  return JSON.parse(localStorage.getItem('user') || '{}');
}

function getCart() {
  return JSON.parse(localStorage.getItem('cart') || '[]');
}

function saveCart(cart) {
  localStorage.setItem('cart', JSON.stringify(cart));
}

function ProtectedRoute({ children }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const login = async (event) => {
    event.preventDefault();

    try {
      const res = await axios.post(`${USER_API}/login`, {
        email,
        password,
      });

      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      navigate('/home');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Login failed');
    }
  };

  return (
    <main style={styles.page}>
      <section style={styles.panel}>
        <h1>Login</h1>

        <form onSubmit={login} style={styles.form}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button type="submit">Login</button>
        </form>

        <p>
          No account yet? <Link to="/register">Register</Link>
        </p>

        {message && <p>{message}</p>}
      </section>
    </main>
  );
}

function RegisterPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('BUYER');
  const [message, setMessage] = useState('');

  const register = async (event) => {
    event.preventDefault();

    try {
      await axios.post(`${USER_API}/register`, {
        email,
        password,
        role,
      });

      setMessage('Register success. Redirecting to login...');
      setTimeout(() => navigate('/login'), 700);
    } catch (err) {
      setMessage(err.response?.data?.message || 'Register failed');
    }
  };

  return (
    <main style={styles.page}>
      <section style={styles.panel}>
        <h1>Register</h1>

        <form onSubmit={register} style={styles.form}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password at least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="BUYER">BUYER</option>
            <option value="SELLER">SELLER</option>
            <option value="ADMIN">ADMIN</option>
          </select>

          <button type="submit">Create Account</button>
        </form>

        <p>
          Already have an account? <Link to="/login">Login</Link>
        </p>

        {message && <p>{message}</p>}
      </section>
    </main>
  );
}

function HomePage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState(getCart);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function fetchProducts() {
      try {
        const res = await axios.get(`${ORDER_API}/products`);
        setProducts(res.data);
      } catch (err) {
        setMessage('Cannot load products');
      }
    }

    fetchProducts();
  }, []);

  useEffect(() => {
    saveCart(cart);
  }, [cart]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const addToCart = (product) => {
    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === product.id);

      if (existing) {
        return currentCart.map((item) => (
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        ));
      }

      return [
        ...currentCart,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
        },
      ];
    });
  };

  const changeQuantity = (productId, quantity) => {
    const nextQuantity = Number(quantity);

    setCart((currentCart) => (
      currentCart
        .map((item) => (
          item.id === productId
            ? { ...item, quantity: nextQuantity }
            : item
        ))
        .filter((item) => item.quantity > 0)
    ));
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('cart');
    navigate('/login');
  };

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1>Commerce Home</h1>
          <p>Select products and prepare an order.</p>
        </div>
        <button onClick={logout}>Logout</button>
      </header>

      {message && <p>{message}</p>}

      <section style={styles.layout}>
        <div>
          <h2>Products</h2>

          <section style={styles.grid}>
            {products.map((product) => (
              <article key={product.id} style={styles.card}>
                <h3>{product.name}</h3>
                <p>{product.description}</p>
                <p>Price: {product.price}</p>
                <p>Stock: {product.stock}</p>
                <button onClick={() => addToCart(product)}>Add to Order</button>
              </article>
            ))}
          </section>
        </div>

        <aside style={styles.cart}>
          <h2>Order Draft</h2>

          {cart.length === 0 ? (
            <p>No items selected.</p>
          ) : (
            <div style={styles.cartItems}>
              {cart.map((item) => (
                <div key={item.id} style={styles.cartRow}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>Price: {item.price}</p>
                  </div>

                  <input
                    type="number"
                    min="0"
                    value={item.quantity}
                    onChange={(e) => changeQuantity(item.id, e.target.value)}
                    style={styles.quantityInput}
                  />
                </div>
              ))}

              <p>
                Items: {cartCount}
              </p>
              <h3>Total: {cartTotal}</h3>

              <button onClick={() => navigate('/checkout')} disabled={cart.length === 0}>
                Prepare Checkout
              </button>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}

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
  const [eventHistory, setEventHistory] = useState([]);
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

      const eventRes = await axios.get(
        `${PAYMENT_API}/events?payment_id=${activePayment.id}`,
        getAuthConfig()
      );
      setEventHistory(eventRes.data);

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
    <main style={styles.page}>
      <button onClick={() => navigate('/home')}>Back to Home</button>

      <section style={styles.panelWide}>
        <h1>Checkout</h1>

        {checkoutStep === 'form' && (
          <>
            <div style={styles.orderBox}>
              {cart.map((item) => (
                <div key={item.id} style={styles.checkoutRow}>
                  <span>{item.name}</span>
                  <span>{item.quantity} x {item.price}</span>
                  <strong>{item.quantity * item.price}</strong>
                </div>
              ))}

              <h2>Total: {total}</h2>
            </div>

            <form onSubmit={confirmOrder} style={styles.form}>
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
          <section style={styles.qrPanel}>
            <h2>Scan QR to Pay</h2>
            {qrImage ? (
              <img src={qrImage} alt="Payment QR code" style={styles.qrImage} />
            ) : (
              <div style={styles.qrPlaceholder}>Generating QR...</div>
            )}
            <p>Order ID: {createdOrder?.id}</p>
            <h3>Amount: {createdOrder?.total_amount}</h3>
            <button onClick={startDemoPayment} disabled={isProcessing || Boolean(activePayment)}>
              {isProcessing ? 'Submitting...' : 'Start Demo Payment'}
            </button>

            {activePayment && (
              <div style={styles.statusBox}>
                <strong>Payment Status: {activePayment.status}</strong>
                <span>Payment ID: {activePayment.id}</span>
              </div>
            )}

            <EventHistory events={eventHistory} />
          </section>
        )}

        {checkoutStep === 'success' && (
          <section style={styles.successPanel}>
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

function EventHistory({ events }) {
  if (!events.length) {
    return (
      <section style={styles.eventPanel}>
        <h3>Event Log</h3>
        <p>No events loaded yet.</p>
      </section>
    );
  }

  return (
    <section style={styles.eventPanel}>
      <h3>Event Log</h3>
      <div style={styles.eventList}>
        {events.map((event) => (
          <div key={event.id} style={styles.eventRow}>
            <strong>{event.service_name}</strong>
            <span>{event.event_name} - {event.status}</span>
            <small>Retry: {event.retry_count}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/home"
          element={(
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/checkout"
          element={(
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          )}
        />
        <Route path="*" element={<Navigate to={getToken() ? '/home' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

const styles = {
  page: {
    maxWidth: 1120,
    margin: '0 auto',
    padding: 32,
    fontFamily: 'Arial, sans-serif',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
  },
  panel: {
    maxWidth: 480,
    margin: '48px auto',
  },
  panelWide: {
    maxWidth: 720,
    margin: '32px auto',
  },
  form: {
    display: 'grid',
    gap: 12,
  },
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 320px',
    gap: 24,
    alignItems: 'start',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: 16,
  },
  card: {
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    background: '#fff',
  },
  cart: {
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    position: 'sticky',
    top: 16,
    background: '#fafafa',
  },
  cartItems: {
    display: 'grid',
    gap: 12,
  },
  cartRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 72px',
    gap: 12,
    alignItems: 'center',
    borderBottom: '1px solid #e5e5e5',
    paddingBottom: 8,
  },
  quantityInput: {
    width: 64,
  },
  orderBox: {
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
  },
  checkoutRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 120px 80px',
    gap: 12,
    padding: '8px 0',
    borderBottom: '1px solid #eee',
  },
  qrPanel: {
    display: 'grid',
    justifyItems: 'center',
    gap: 12,
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 24,
  },
  qrImage: {
    width: 220,
    height: 220,
    background: '#fff',
  },
  qrPlaceholder: {
    width: 220,
    height: 220,
    display: 'grid',
    placeItems: 'center',
    border: '1px solid #ddd',
    background: '#fff',
  },
  successPanel: {
    display: 'grid',
    justifyItems: 'center',
    gap: 12,
    border: '1px solid #c8e6c9',
    borderRadius: 8,
    padding: 24,
    background: '#f1f8f1',
  },
  statusBox: {
    display: 'grid',
    gap: 6,
    width: '100%',
    border: '1px solid #b8c7d9',
    borderRadius: 8,
    padding: 12,
    background: '#f8fbff',
  },
  eventPanel: {
    width: '100%',
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    background: '#fff',
  },
  eventList: {
    display: 'grid',
    gap: 8,
  },
  eventRow: {
    display: 'grid',
    gridTemplateColumns: '180px 1fr 80px',
    gap: 8,
    alignItems: 'center',
    borderBottom: '1px solid #eee',
    padding: '8px 0',
    fontSize: 14,
  },
};

export default App;
