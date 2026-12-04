# Messaging: Kafka or RabbitMQ

🇬🇧 English | [🇹🇷 Türkçe](messaging.tr.md)

This document covers how work and events move asynchronously between parts of a system: whether a message broker is needed at all, and if so, whether it is RabbitMQ or Kafka. The choice depends on project scale. Small projects use no broker; medium projects use RabbitMQ; large projects that need high-volume event streaming use Kafka. The transactional outbox is used at every scale (see section 11 of [REST API Design](../../api/rest/rest-api-design.md)). For when to poll and when to react to events, see [Polling or Events](polling-vs-events.md).

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small | No broker: transactional outbox + database-backed queue | The database already exists; one less service to run, back up and monitor. |
| Medium | RabbitMQ | Flexible routing, per-message acknowledgement, retries and dead-lettering with modest operational cost. |
| Large | Kafka | High-volume event streams, replay, and many independent consumers reading the same data. |

## Default choice and why

**Start without a broker.** Most small projects need only a few background jobs: send an email, generate a PDF, call a webhook. A table in the main database ([PostgreSQL or SQLite](database.md)) covers this. The job is written in the same transaction as the business data, so nothing is lost and nothing is sent for a rolled-back operation. Workers claim jobs with `SELECT ... FOR UPDATE SKIP LOCKED`, so several workers can run in parallel without taking the same row.

```sql
-- Worker claims a batch of pending jobs
SELECT id, type, payload
FROM outbox_messages
WHERE status = 'PENDING' AND available_at <= now()
ORDER BY id
LIMIT 50
FOR UPDATE SKIP LOCKED;
```

When the project becomes a product with one team, several modules and a growing number of asynchronous flows, **RabbitMQ** is added. The outbox stays: the outbox worker now publishes to RabbitMQ instead of running the job itself.

**Kafka** is chosen only at large scale, when events are a shared, durable stream that many teams read, replay and process at high volume.

## Options

### No broker: outbox + database-backed queue

- **When to choose it:** Small projects, a single server, a few kinds of background jobs, low message volume.
- **Signals it fits:** Jobs are counted in thousands per hour, not per second. One application owns both producer and consumer.
- **Trade-offs:** No routing or fan-out out of the box; retries, backoff and dead-letter handling are a few columns (`attempts`, `available_at`, `last_error`) and some code. Polling adds a small delay (usually a second or two) and some load on the database.
- **SQLite note:** SQLite has no `SKIP LOCKED`. With a single worker process, claim jobs with a short write transaction (`UPDATE ... SET status = 'PROCESSING' ... RETURNING`); this is enough for small volumes.
- **Running cost:** Nothing new to operate. Backups of the database already cover the queue.

### RabbitMQ

- **When to choose it:** Medium projects; several modules or services exchange commands and events; work must be distributed to competing consumers.
- **Signals it fits:** You need routing by type or key (exchanges), per-message acknowledgement, delayed retries, dead-letter queues, priorities, or several consumers of the same event (one queue per consumer).
- **Trade-offs:** A message is gone once acknowledged; there is no replay of history. Ordering is guaranteed only within a single queue with a single consumer. Long queues are a sign of trouble, not a storage strategy.
- **Running cost:** One more service in Docker Compose; use quorum queues for durability, monitor queue depth and unacked messages through the management UI, and include it in backups of definitions.

### Kafka

- **When to choose it:** Large projects; several teams; high-volume event streaming; events must be kept and replayed; many consumers read the same stream at their own pace.
- **Signals it fits:** New consumers need to rebuild state from past events; events feed analytics, search indexes and other services at once; CDC (for example Debezium) streams database changes; throughput exceeds what a database-backed queue or RabbitMQ handles comfortably.
- **Trade-offs:** Ordering is per partition, so the partition key must be chosen carefully. Per-message retries and delays are not built in; retry topics and dead-letter topics are application patterns. Schema management (for example a schema registry) and consumer-lag monitoring become necessary.
- **Running cost:** The highest of the three. A cluster with several brokers, partition and retention planning, upgrades, and someone who understands it. A managed service reduces the operations work but not the design work.

## Example scenarios

These are example scenarios derived from the decisions above, not real projects.

| Scenario | Scale | Constraints | Choice | Why |
| --- | --- | --- | --- | --- |
| Internal leave-request tool sends approval emails | Small | Single VPS, 2 developers, a few hundred emails per day | Outbox table + worker with `SKIP LOCKED` | Low volume; a broker would add operations work with no benefit. |
| SaaS invoicing app: invoice creation triggers PDF, email and accounting sync | Medium | One team, three consumers of the same event, retries needed | Outbox → RabbitMQ topic exchange, one queue per consumer | Fan-out, independent retries and dead-lettering per consumer. |
| Image processing jobs that must be spread over several workers | Medium | Uneven job duration, workers scale up and down | RabbitMQ work queue with prefetch limit | Competing consumers with fair dispatch and acknowledgement. |
| E-commerce platform: order events feed search, recommendations, analytics and fraud teams | Large | Several teams, high event volume, new consumers added over time | Kafka (outbox or Debezium CDC as the producer) | Many consumers, replay for new consumers, durable event history. |

## When to move to the next tier

**Small → Medium (database queue → RabbitMQ):**

- The outbox table is polled so often, or grows so fast, that it shows up in database load or lock waits.
- The same event needs several independent consumers, each with its own retries.
- Messages must flow between separately deployed services, not only inside one application.
- Hand-written retry, backoff and dead-letter code keeps growing.

Migration path: keep the outbox table. Change the outbox worker so it publishes to RabbitMQ and marks the row as sent after the broker confirms (publisher confirms). Consumers move to RabbitMQ queues one by one and become idempotent with an inbox table.

**Medium → Large (RabbitMQ → Kafka):**

- Consumers need to replay history or a new consumer must start from past events.
- Throughput or the number of consumers grows beyond what RabbitMQ handles comfortably in your measurements.
- Events have become a shared data product used by several teams.
- You want CDC from the database rather than application-written events.

Migration path: introduce Kafka for event streams first, keep RabbitMQ for task queues if they still fit. Move producers to Kafka topic by topic (outbox relay or Debezium), run both paths in parallel for a period, then retire the old queues.

## Anti-patterns

- Adding Kafka to a small project "for the future". It brings the highest operational cost for no present benefit.
- Publishing to a broker directly inside a database transaction (dual write). Always go through the outbox.
- Consumers that are not idempotent. Every broker can deliver the same message more than once; use an inbox table or a natural idempotency key.
- Using RabbitMQ as a database: keeping millions of messages in queues for days.
- Using Kafka as a task queue that needs per-message delays, priorities and retries.
- Choosing a Kafka partition key without thinking about ordering (for example, random keys for events that must stay in order per order ID).
- No dead-letter handling: poison messages are retried forever and block the queue.
- No monitoring of queue depth or consumer lag.
