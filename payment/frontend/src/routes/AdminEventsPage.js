import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { getAuthConfig, ORDER_API, PAYMENT_API } from '../api/config';
import EventHistory from '../components/EventHistory';
import { clearSession } from '../utils/storage';
import '../styles/layout.css';
import '../styles/admin-events.css';

function AdminEventsPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [message, setMessage] = useState('');

  const loadEvents = useCallback(async () => {
    try {
      const [orderRes, eventRes] = await Promise.all([
        axios.get(`${ORDER_API}/orders`, getAuthConfig()),
        axios.get(`${PAYMENT_API}/events`, {
          ...getAuthConfig(),
          params: {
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
  }, [selectedOrderId]);

  useEffect(() => {
    loadEvents();
    const timer = setInterval(loadEvents, 2000);

    return () => clearInterval(timer);
  }, [loadEvents]);

  const logout = () => {
    clearSession();
    navigate('/login');
  };

  const visibleEvents = useMemo(() => {
    const selectedOrderEvents = selectedOrderId
      ? events.filter((event) => (
        event.payload?.order_id === selectedOrderId
        || event.payment_order_id === selectedOrderId
      ))
      : events;

    return [...selectedOrderEvents].sort((a, b) => {
      const first = new Date(a.created_at).getTime();
      const second = new Date(b.created_at).getTime();

      return second - first;
    });
  }, [events, selectedOrderId]);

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
    <main className="app-page">
      <header className="page-header">
        <div>
          <h1>Admin Event Monitor</h1>
          <p>Payment event lifecycle and consumer processing logs.</p>
        </div>
        <div className="header-actions">
          <button onClick={() => navigate('/home')}>Home</button>
          <button onClick={loadEvents}>Refresh</button>
          <button onClick={logout}>Logout</button>
        </div>
      </header>

      {message && <p>{message}</p>}

      <section className="admin-shell">
        <aside className="order-list-panel">
          <h2>Orders</h2>
          <div className="order-list">
            {orderRows.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => setSelectedOrderId(order.id)}
                className={`order-list-item ${selectedOrderId === order.id ? 'order-list-item-active' : ''}`}
              >
                <strong>{order.customer_name || 'Customer'}</strong>
                <span>{order.customer_email || '-'}</span>
                <span>Order: {order.id}</span>
                <span>Status: {order.status} | Events: {order.eventCount}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="event-workspace">
          {selectedOrder && (
            <section className="selected-order-panel">
              <div>
                <h2>Order {selectedOrder.id}</h2>
                <p>{selectedOrder.customer_name || '-'} / {selectedOrder.customer_email || '-'}</p>
              </div>
              <div className="selected-order-meta">
                <strong>Status: {selectedOrder.status}</strong>
                <span>Total: {selectedOrder.total_amount}</span>
              </div>
            </section>
          )}

          <EventHistory events={visibleEvents} />
        </section>
      </section>
    </main>
  );
}

export default AdminEventsPage;
