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

function AdminRoute({ children }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }

  if (getUser().role !== 'ADMIN') {
    return <Navigate to="/home" replace />;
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
      navigate(res.data.user.role === 'ADMIN' ? '/admin/events' : '/home');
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
  const user = getUser();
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
        <div style={styles.headerActions}>
          {user.role === 'ADMIN' && (
            <button onClick={() => navigate('/admin/events')}>Admin Events</button>
          )}
          <button onClick={logout}>Logout</button>
        </div>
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

function AdminEventsPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [timePreset, setTimePreset] = useState('last24h');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('15:00');
  const [message, setMessage] = useState('');

  const getTimeRange = useCallback(() => {
    const now = new Date();
    const sinceDate = new Date(now);
    const untilDate = new Date(now);

    if (timePreset === 'all') {
      return {};
    }

    if (timePreset === 'last1h') {
      sinceDate.setHours(now.getHours() - 1);
      return {
        since: sinceDate.toISOString(),
        until: now.toISOString(),
      };
    }

    if (timePreset === 'last24h') {
      sinceDate.setDate(now.getDate() - 1);
      return {
        since: sinceDate.toISOString(),
        until: now.toISOString(),
      };
    }

    if (timePreset === 'today') {
      sinceDate.setHours(0, 0, 0, 0);
      untilDate.setHours(23, 59, 59, 999);
      return {
        since: sinceDate.toISOString(),
        until: untilDate.toISOString(),
      };
    }

    const [startHour, startMinute] = startTime.split(':').map(Number);
    const [endHour, endMinute] = endTime.split(':').map(Number);
    sinceDate.setHours(startHour || 0, startMinute || 0, 0, 0);
    untilDate.setHours(endHour || 0, endMinute || 0, 59, 999);

    return {
      since: sinceDate.toISOString(),
      until: untilDate.toISOString(),
    };
  }, [endTime, startTime, timePreset]);

  const loadEvents = useCallback(async () => {
    try {
      const timeRange = getTimeRange();
      const [orderRes, eventRes] = await Promise.all([
        axios.get(`${ORDER_API}/orders`, getAuthConfig()),
        axios.get(`${PAYMENT_API}/events`, {
          ...getAuthConfig(),
          params: {
            ...timeRange,
            limit: 300,
          },
        }),
      ]);

      setOrders(orderRes.data);
      setEvents(eventRes.data);

      if (!selectedOrderId && orderRes.data.length > 0) {
        setSelectedOrderId(orderRes.data[0].id);
      }

      setMessage('');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Cannot load event log');
    }
  }, [getTimeRange, selectedOrderId]);

  useEffect(() => {
    loadEvents();
    const timer = setInterval(loadEvents, 2000);

    return () => clearInterval(timer);
  }, [loadEvents]);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('cart');
    navigate('/login');
  };

  const visibleEvents = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();

    const selectedOrderEvents = selectedOrderId
      ? events.filter((event) => (
        event.payload?.order_id === selectedOrderId
        || event.payment_order_id === selectedOrderId
      ))
      : events;

    const filteredEvents = normalizedSearch
      ? selectedOrderEvents.filter((event) => {
        const searchableText = [
          event.service_name,
          event.event_name,
          event.status,
          event.payload?.order_id,
          event.payload?.payment_id,
          event.payment_order_id,
          event.customer_name,
          event.customer_email,
          event.user_email,
          event.user_role,
          event.payload?.status,
          event.payload?.amount,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return searchableText.includes(normalizedSearch);
      })
      : selectedOrderEvents;

    return [...filteredEvents].sort((a, b) => {
      const first = new Date(a.created_at).getTime();
      const second = new Date(b.created_at).getTime();

      return sortOrder === 'newest'
        ? second - first
        : first - second;
    });
  }, [events, searchTerm, selectedOrderId, sortOrder]);

  const orderRows = useMemo(() => (
    orders.map((order) => {
      const orderEvents = events.filter((event) => (
        event.payload?.order_id === order.id
        || event.payment_order_id === order.id
      ));
      const latestEvent = orderEvents
        .map((event) => new Date(event.created_at).getTime())
        .sort((a, b) => b - a)[0];

      return {
        ...order,
        eventCount: orderEvents.length,
        latestEvent,
      };
    })
  ), [events, orders]);

  const selectedOrder = orders.find((order) => order.id === selectedOrderId);

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1>Admin Event Monitor</h1>
          <p>Payment event lifecycle and consumer processing logs.</p>
        </div>
        <div style={styles.headerActions}>
          <button onClick={() => navigate('/home')}>Home</button>
          <button onClick={loadEvents}>Refresh</button>
          <button onClick={logout}>Logout</button>
        </div>
      </header>

      {message && <p>{message}</p>}

      <section style={styles.adminShell}>
        <aside style={styles.orderListPanel}>
          <h2>Orders</h2>
          <div style={styles.orderList}>
            {orderRows.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => setSelectedOrderId(order.id)}
                style={{
                  ...styles.orderListItem,
                  ...(selectedOrderId === order.id ? styles.orderListItemActive : {}),
                }}
              >
                <strong>{order.customer_name || 'Customer'}</strong>
                <span>{order.customer_email || '-'}</span>
                <span>Order: {order.id}</span>
                <span>Status: {order.status} | Events: {order.eventCount}</span>
              </button>
            ))}
          </div>
        </aside>

        <section style={styles.eventWorkspace}>
          {selectedOrder && (
            <section style={styles.selectedOrderPanel}>
              <div>
                <h2>Order {selectedOrder.id}</h2>
                <p>{selectedOrder.customer_name || '-'} / {selectedOrder.customer_email || '-'}</p>
              </div>
              <div style={styles.selectedOrderMeta}>
                <strong>Status: {selectedOrder.status}</strong>
                <span>Total: {selectedOrder.total_amount}</span>
              </div>
            </section>
          )}

          <section style={styles.adminToolbar}>
            <input
              type="search"
              placeholder="Search payment, user, customer, service..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </section>

          <section style={styles.timeToolbar}>
            <select value={timePreset} onChange={(e) => setTimePreset(e.target.value)}>
              <option value="last24h">Last 24 hours</option>
              <option value="last1h">Last hour</option>
              <option value="today">Today</option>
              <option value="customToday">Custom today</option>
              <option value="all">All logs</option>
            </select>

            {timePreset === 'customToday' && (
              <>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </>
            )}
          </section>

          <EventHistory events={visibleEvents} />
        </section>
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
            <div>
              <strong>{event.service_name}</strong>
              <small>{new Date(event.created_at).toLocaleTimeString()}</small>
            </div>
            <div style={styles.eventDetails}>
              <span>{event.event_name} - {event.status}</span>
              <small>Order: {event.payload?.order_id || event.payment_order_id || '-'}</small>
              <small>Payment: {event.payload?.payment_id || '-'}</small>
              <small>User: {event.user_email || '-'} ({event.user_role || '-'})</small>
              <small>Customer: {event.customer_name || '-'} / {event.customer_email || '-'}</small>
            </div>
            <div style={styles.eventMeta}>
              <small>Status: {event.payload?.status || event.current_payment_status || '-'}</small>
              <small>Amount: {event.payload?.amount || event.payment_amount || '-'}</small>
              <small>Retry: {event.retry_count}</small>
            </div>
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
        <Route
          path="/admin/events"
          element={(
            <AdminRoute>
              <AdminEventsPage />
            </AdminRoute>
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
  headerActions: {
    display: 'flex',
    gap: 8,
    alignItems: 'center',
  },
  adminToolbar: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 160px',
    gap: 12,
    margin: '20px 0',
  },
  timeToolbar: {
    display: 'grid',
    gridTemplateColumns: '180px 120px 120px',
    gap: 12,
    margin: '0 0 20px',
  },
  adminShell: {
    display: 'grid',
    gridTemplateColumns: '360px minmax(0, 1fr)',
    gap: 20,
    alignItems: 'start',
  },
  orderListPanel: {
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    background: '#fafafa',
    position: 'sticky',
    top: 16,
  },
  orderList: {
    display: 'grid',
    gap: 8,
    maxHeight: 680,
    overflowY: 'auto',
  },
  orderListItem: {
    display: 'grid',
    gap: 4,
    textAlign: 'left',
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 10,
    background: '#fff',
    cursor: 'pointer',
    overflowWrap: 'anywhere',
  },
  orderListItemActive: {
    borderColor: '#3b6ea8',
    background: '#f0f6ff',
  },
  eventWorkspace: {
    minWidth: 0,
  },
  selectedOrderPanel: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 16,
    border: '1px solid #ddd',
    borderRadius: 8,
    padding: 16,
    background: '#fff',
  },
  selectedOrderMeta: {
    display: 'grid',
    gap: 6,
    textAlign: 'right',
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
    gridTemplateColumns: '220px minmax(0, 1fr) 150px',
    gap: 12,
    alignItems: 'start',
    borderBottom: '1px solid #eee',
    padding: '8px 0',
    fontSize: 14,
  },
  eventDetails: {
    display: 'grid',
    gap: 4,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  eventMeta: {
    display: 'grid',
    gap: 4,
  },
};

export default App;
