import React from 'react';
import '../styles/admin-events.css';

function EventHistory({ events }) {
  if (!events.length) {
    return (
      <section className="event-panel">
        <h3>Event Log</h3>
        <p>No events loaded yet.</p>
      </section>
    );
  }

  return (
    <section className="event-panel">
      <h3>Event Log</h3>
      <div className="event-list">
        {events.map((event) => (
          <div key={event.id} className="event-row">
            <div>
              <strong>{event.service_name}</strong>
              <small>{new Date(event.created_at).toLocaleTimeString()}</small>
            </div>
            <div className="event-details">
              <span>{event.event_name} - {event.status}</span>
              <small>Order: {event.payload?.order_id || event.payment_order_id || '-'}</small>
              <small>Payment: {event.payload?.payment_id || '-'}</small>
              <small>User: {event.user_email || '-'} ({event.user_role || '-'})</small>
              <small>Customer: {event.customer_name || '-'} / {event.customer_email || '-'}</small>
            </div>
            <div className="event-meta">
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

export default EventHistory;
