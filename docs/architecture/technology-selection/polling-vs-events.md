# Polling or Events

🇬🇧 English | [🇹🇷 Türkçe](polling-vs-events.tr.md)

This document covers how one part of a system learns that something has happened in another part: by checking on a schedule (polling) or by reacting to a published event. The answer depends on project scale. Small projects use a scheduler and database polling; medium projects use the transactional outbox and a queue; large projects are event-driven with Kafka and CDC (for example Debezium). An external system that offers no events or webhooks is polled at any scale. The broker choice itself is covered in [Messaging: Kafka or RabbitMQ](messaging.md); the outbox and inbox patterns are described in section 11 of [REST API Design](../../api/rest/rest-api-design.md).

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small | Scheduler + database polling | Simple, visible and easy to debug; a delay of seconds or minutes is acceptable. |
| Medium | Transactional outbox + queue (RabbitMQ) | Reliable hand-off between modules with retries, without dual writes. |
| Large | Event-driven: Kafka, CDC (e.g. Debezium) | Many consumers react to changes independently, with replay and high volume. |
| Any | Polling for external systems without events or webhooks | There is no other way to learn about their changes. |

## Default choice and why

**Start with polling.** A scheduled job that runs every minute and runs a query such as "orders paid but not yet invoiced" is the simplest working design. It needs no extra service, its state is visible in the database, and a missed run is fixed by the next run. Most small projects never need more.

The scheduler is whatever the stack already offers: a scheduled task in Spring Boot, a ticker goroutine in Go, a cron library in a TypeScript service, or a cron job in the container. Only one instance should run a given job at a time (use a database lock, for example a PostgreSQL advisory lock, when there are several instances).

```sql
-- Polling query: find work by state, not by "what changed since last time"
SELECT id FROM orders
WHERE status = 'PAID' AND invoiced_at IS NULL
ORDER BY id
LIMIT 100;
```

When modules start depending on each other's changes and the number of polling jobs grows, move to the **outbox + queue** model at medium scale. At large scale, with many teams and high event volume, move to **event-driven** design with Kafka and CDC.

```mermaid
flowchart LR
  S["Small: scheduler + database polling"] -->|"modules depend on each other's changes,<br/>polling jobs grow"| M["Medium: outbox + queue"]
  M -->|"many teams,<br/>high event volume"| L["Large: Kafka + CDC (event-driven)"]
```

## Options

### Scheduler + database polling

- **When to choose it:** Small projects, a single application, background work where a delay of seconds to minutes is acceptable.
- **Signals it fits:** A handful of jobs; the data to check lives in your own database; latency requirements are loose.
- **Trade-offs:** Latency equals the polling interval. Each run costs a query even when nothing changed. Queries must be indexed and limited, or they become slow as tables grow.
- **Running cost:** Nearly zero. Monitor that jobs run and how long they take.

### Outbox + queue

- **When to choose it:** Medium projects; one module or service must react to another's changes reliably; several reactions to the same change.
- **Signals it fits:** Polling jobs start scanning other modules' tables; the same change needs several independent reactions; retries and dead-lettering are needed per reaction.
- **Trade-offs:** The outbox itself is read by a relay that polls (or by CDC), so polling does not disappear; it moves into one well-understood place. Consumers must be idempotent (inbox table). Eventual consistency must be acceptable to the business.
- **Running cost:** A broker such as RabbitMQ (see [Messaging](messaging.md)), an outbox relay, and monitoring of queue depth.

### Event-driven: Kafka and CDC

- **When to choose it:** Large projects; several teams; high event volume; many consumers; replay required.
- **Signals it fits:** New services need to rebuild state from history; data from one service feeds search, analytics and other services; teams want to consume changes without asking the producing team for new endpoints.
- **Trade-offs:** Event schemas become a public contract that needs versioning. Debugging a flow means following events across services. CDC exposes table structure unless events are shaped (for example by streaming the outbox table through Debezium rather than raw business tables).
- **Running cost:** A Kafka cluster, Kafka Connect with Debezium for CDC, schema management, and consumer-lag monitoring.

### Polling external systems

- **When to choose it:** At any scale, when a third-party system (bank, supplier, legacy ERP, public API) offers no webhooks or event feed.
- **Signals it fits:** The provider has only "list" or "get status" endpoints, or files dropped on a schedule.
- **Trade-offs:** Respect the provider's rate limits; use incremental queries (`updatedSince`, cursors, ETags) when available; store a checkpoint so a restart continues where it stopped. Treat polled results like incoming events: write them to an inbox table and process idempotently.
- **Running cost:** A scheduled job and a checkpoint table. Even when webhooks exist, a slow reconciliation poll catches missed deliveries.

## Example scenarios

These are example scenarios derived from the decisions above, not real projects.

| Scenario | Scale | Constraints | Choice | Why |
| --- | --- | --- | --- | --- |
| Side project sends reminder emails for subscriptions that expire tomorrow | Small | Single VPS, SQLite, one developer | Daily scheduled job + database query | Simple and enough; minutes of delay do not matter. |
| SaaS app: when a customer is created, billing and CRM modules must react | Medium | One team, modular monolith, retries needed | Outbox + RabbitMQ, one queue per consuming module | Reliable hand-off without modules polling each other's tables. |
| Marketplace: product changes must reach search, pricing and recommendation services | Large | Several teams, high change volume, new consumers over time | Debezium CDC on the outbox table → Kafka | Many independent consumers, replay, no direct coupling to the producer. |
| Payment status from a bank that offers only a status endpoint | Any | Rate-limited API, no webhooks | Scheduled polling with checkpoint + inbox table | The external system provides no events. |

## When to move to the next tier

**Small → Medium (polling → outbox + queue):**

- Polling jobs read tables owned by other modules, creating hidden coupling.
- The required latency becomes shorter than a reasonable polling interval.
- The number of polling jobs grows and their queries show up in database load.
- One change needs several independent reactions, each with its own retries.

Migration path: add an outbox table and write events in the same transaction as the business change. Replace one polling job at a time with a queue consumer. Keep a slow reconciliation job as a safety net during the transition.

**Medium → Large (outbox + queue → event-driven):**

- Several teams need the same changes, and new consumers appear regularly.
- Consumers need replay or history to rebuild state.
- Event volume grows beyond what the queue setup handles comfortably in your measurements.

Migration path: introduce Kafka; stream the existing outbox table with Debezium (or an outbox relay) so event contracts stay explicit. Move consumers to Kafka topics one at a time; keep queues for task-style work that still fits them.

## Anti-patterns

- Building an event-driven architecture with Kafka and CDC for a small project with one developer.
- Polling with "changed since the last run" based on clock time alone; clock skew and long transactions cause missed rows. Prefer state-based queries or monotonic IDs and checkpoints.
- Polling queries without an index or a `LIMIT`.
- Running the same scheduled job on every instance without a lock, so work is done twice.
- Calling another service or a broker directly inside the business transaction instead of using the outbox.
- Streaming raw business tables through CDC to other teams, making the internal schema a public contract.
- Assuming webhooks always arrive; no reconciliation poll for external systems.
- Polling an external API faster than its rate limit allows, or without a checkpoint.
