# Payment EDA Demo Guide

## Recommended Folder Structure

```text
payment/
  docker-compose.yaml
  db/init.sql
  frontend/
  services/
    payment_service/        # REST API, event producer, async payment processor
    order_service/          # consumes PaymentStatusChanged
    notification_service/   # consumes PaymentCreated, retry/failure demo
    audit_service/          # consumes PaymentCreated and PaymentStatusChanged
    analytics_service/      # consumes PaymentCreated
```

## RabbitMQ Design

Exchange:

```text
payment.events (topic, durable)
```

Routing keys:

```text
payment.created
payment.status_changed
```

Queues:

```text
payment.processor.payment-created  -> payment.created
notification.payment-created       -> payment.created
analytics.payment-created          -> payment.created
audit.payment-events               -> payment.created, payment.status_changed
order.payment-status-changed       -> payment.status_changed
```

Event names use past-tense business facts:

```text
PaymentCreated
PaymentStatusChanged
```

## Why Each Part Matters

Payment Service saves the transaction as `PENDING` and publishes `PaymentCreated`. It does not call Notification, Audit, or Analytics directly.

RabbitMQ is the decoupling point. Each consumer has its own queue, so one service failing does not block the others.

The payment processor consumes `PaymentCreated` asynchronously and changes the payment status to `PROCESSING`, then `SUCCESS` or `FAILED`.

Notification retries failures 3 times and logs retry counts. This is the fault-isolation demo: payment still succeeds while notification fails.

`event_history` makes the event lifecycle visible in the UI and PostgreSQL.

## Demo Scenario

1. Start the stack:

```bash
docker compose up --build
```

2. Open:

```text
Frontend: http://localhost:3000
RabbitMQ UI: http://localhost:15672
RabbitMQ login: guest / guest
pgAdmin: http://localhost:5050
```

3. Register/login as a `BUYER`, add products, create an order, then click `Start Demo Payment`.

4. Explain the lifecycle:

```text
PENDING -> PaymentCreated -> PROCESSING -> PaymentStatusChanged -> SUCCESS
```

5. Register/login as an `ADMIN` and open:

```text
http://localhost:3000/admin/events
```

Use this page to show the event log outside the buyer checkout flow.

6. Watch logs:

```text
[Payment Service] Payment created: <payment_id>
[Broker] Published PaymentCreated
[Notification Service] Consumed PaymentCreated
[Analytics Service] Consumed PaymentCreated
[Audit Service] Consumed PaymentCreated
[Broker] Published PaymentStatusChanged
```

7. Failure isolation demo:

```bash
SIMULATE_NOTIFICATION_FAILURE=true docker compose up --build
```

Expected result:

```text
[Notification Service] Retry #1
[Notification Service] Retry #2
[Notification Service] Retry #3
```

Payment still reaches `SUCCESS`, and audit/analytics still consume their events.

## Architecture Diagram

```mermaid
flowchart LR
  UI[React Frontend] --> PS[Payment Service REST API]
  PS --> DB[(PostgreSQL)]
  PS -->|payment.created| MQ[(RabbitMQ topic exchange)]
  MQ --> PP[Payment Processor]
  MQ --> NS[Notification Service]
  MQ --> AS[Audit Service]
  MQ --> AN[Analytics Service]
  PP --> DB
  PP -->|payment.status_changed| MQ
  MQ --> OS[Order Service]
  OS --> DB
  NS --> DB
  AS --> DB
  AN --> DB
```

## Sequence Diagram

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant PS as Payment Service
  participant DB as PostgreSQL
  participant MQ as RabbitMQ
  participant PP as Payment Processor
  participant NS as Notification
  participant AU as Audit
  participant AN as Analytics
  participant OS as Order Service

  UI->>PS: POST /payments
  PS->>DB: Insert payment PENDING
  PS->>MQ: Publish PaymentCreated
  PS-->>UI: 202 Accepted
  MQ-->>PP: PaymentCreated
  MQ-->>NS: PaymentCreated
  MQ-->>AU: PaymentCreated
  MQ-->>AN: PaymentCreated
  PP->>DB: Update PROCESSING
  PP->>MQ: Publish PaymentStatusChanged(PROCESSING)
  PP->>DB: Update SUCCESS
  PP->>MQ: Publish PaymentStatusChanged(SUCCESS)
  MQ-->>OS: PaymentStatusChanged(SUCCESS)
  OS->>DB: Update order PAID
  UI->>PS: Poll /payments/:id and /events
```
