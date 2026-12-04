# Pattern Glossary

🇬🇧 English | [🇹🇷 Türkçe](patterns.tr.md)

This glossary names the patterns that come up again and again in backend work with jobs, messages and distributed calls. Each entry says what problem the pattern solves, how it works in one or two sentences, and where it is shown in practice. The patterns are general and do not depend on a language or framework; the Spring Boot names (Resilience4j, JobRunr) are given only as examples. The worked cases (A, B, C) are in [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md).

## Quick reference

| Pattern | Problem it solves | Shown in |
| --- | --- | --- |
| Outbox | Database write + message publish must be atomic (dual write) | Async doc, Case A and Case C |
| Inbox / idempotent consumer | At-least-once delivery processes the same message twice | Async doc, section 5 and Case A |
| Saga | A multi-step operation across services fails halfway | — |
| 2PC / XA | Atomic commit across several resources | — (avoid; use outbox or saga) |
| CQRS | Reads and writes need different models | — |
| Delivery semantics | How many times a message may arrive | Async doc, sections 5 and 6 |
| Resilience | Calls to other systems fail, hang or overload | [External Services and Files](external-services-and-files.md) |
| Trigger types | When and how often a job runs | Async doc, Case B and Case C |

**Intuition:** the lower you go in this list, the more a pattern is about "how do I organize my code"; the higher you go, the more it is about "how do systems talk to each other reliably".

## Outbox

**Problem:** an operation writes to the database and publishes a message. The two cannot be committed together (dual write), so one can succeed while the other fails.

**How:** write the message into an `outbox` table in the **same transaction** as the business data. A separate relay reads unpublished rows and publishes them, then marks them as published. The message goes out at least once, and only if the business data was committed.

```java
@Transactional
public void closeLesson(UUID lessonId) {
    if (lessonRepo.closeIfOpen(lessonId) == 0) return;        // idempotent (OPEN->CLOSED)
    outboxRepo.save(OutboxMessage.of(lessonId, "LessonClosed",
                    writeJson(new LessonClosedEvent(lessonId, Instant.now()))));
    // lesson + outbox are committed together
}
```

**In practice:** Case A (writing the outbox), Case C (the relay with ShedLock). Enqueueing a database-backed job inside the business transaction is the same idea without a broker (Case B). The API-level rules are in section 11 of [REST API Design](../api/rest/rest-api-design.md).

## Inbox / idempotent consumer

**Problem:** with at-least-once delivery, the same message can arrive more than once (relay retries, broker redelivery after a crash or a rebalance).

**How:** record the id of every processed message (an inbox table with a UNIQUE key), or put a UNIQUE constraint on the natural key of the result and check it before doing the work. The second delivery becomes a no-op.

**In practice:** Case A (`reports.lesson_id UNIQUE` + `existsByLessonId`) and section 5 of [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md).

## Saga

**Problem:** a business operation spans several services or databases (reserve stock, charge the card, create the shipment), and one step fails after the earlier ones have committed.

**How:** split the operation into local transactions. Each step has a **compensating action** (release the stock, refund the payment) that runs if a later step fails. Two styles:

- **Orchestration:** one coordinator tells each service what to do next and triggers compensations. The flow is visible in one place.
- **Choreography:** each service reacts to the previous service's event. No central coordinator, but the flow is spread across services and harder to follow.

A saga gives eventual consistency, not atomicity: between steps, the system is visibly in an intermediate state.

The example above as a flow: when a step fails, the compensating actions of the steps that already committed run.

```mermaid
flowchart LR
    A["Reserve stock"] -->|ok| B["Charge the card"]
    B -->|ok| C["Create the shipment"]
    C -->|ok| D["Done"]
    C -->|fails| RB["Refund the payment"]
    RB --> RA["Release the stock"]
    B -->|fails| RA
```

## 2PC / XA

**Problem:** commit changes in several resources (two databases, a database and a broker) atomically.

**How:** a coordinator asks every participant to prepare, then tells all of them to commit or all to roll back. It gives strong consistency, but participants hold locks while waiting for the coordinator, and a coordinator failure can leave them blocked. At scale it is not practical. **Outbox and saga are the pragmatic alternatives.**

## CQRS

**Problem:** the model that is good for writing (normalized, validated, transactional) is bad for reading (screens need joined, denormalized, pre-aggregated data), or the other way round.

**How:** separate the read model from the write model. It is a spectrum: separate query classes and projections on the same database; read-only views or replicas; a fully separate read store (for example a search index) fed by events. The further you go, the more you accept **eventual consistency**: a read can briefly show data that is older than the last write.

## Delivery semantics

| Guarantee | Meaning | Risk |
| --- | --- | --- |
| At-most-once | Delivered zero or one time | Messages can be lost |
| At-least-once | Delivered one or more times | Duplicates |
| Exactly-once | Delivered and processed exactly one time | Hard to achieve end to end, and limited to specific setups |

**In practice:** use at-least-once delivery + idempotent consumers. The result is "effectively once": a message may arrive twice, but its effect happens once. Manual ack (acknowledge only after the work is done) is what turns a broker into at-least-once; see section 6 of [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md).

## Resilience

Calls to other systems will fail, slow down or hang. The standard toolkit (in Spring: Resilience4j):

| Tool | What it does |
| --- | --- |
| Timeout | Stops waiting after a fixed time. Mandatory on every outgoing call; without it, threads pile up and the pool locks. |
| Retry + back-off | Tries again with growing delays. Only for idempotent calls, or calls sent with an idempotency key. |
| Circuit breaker | After repeated failures, stops calling for a while. States: **closed** (calls go through), **open** (calls fail fast), **half-open** (a few trial calls decide whether to close again). |
| Bulkhead | Gives each dependency its own limited pool of threads or connections, so one slow dependency cannot use up everything. |
| Rate limiting | Limits how many calls are made or accepted per time window. |

**In practice:** outgoing calls in [External Services and Files](external-services-and-files.md); the external call with idempotency key and retry in Case A; a business-rule rate limit counted from the database in Case B.

## Trigger types

How a job is started:

| Trigger | Meaning | Example |
| --- | --- | --- |
| `enqueue` | An event happened: run once, now | "Generate this report" (Case B) |
| `schedule(instant)` | Run once, at a moment in the future | "Send a reminder 24 hours before the lesson" |
| `@Recurring` / `@Scheduled` | Run repeatedly on a schedule | Outbox relay, nightly cleanup (Case C) |

Without a job system, `enqueue` becomes a row in a status table plus a poller, and recurring jobs become `@Scheduled` + ShedLock on multiple instances; see Case C in [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md).

## Related documents

- [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md)
- [External Services and Files](external-services-and-files.md)
- [REST API Design](../api/rest/rest-api-design.md): sections 10 (Idempotency-Key) and 11 (outbox/inbox)
- [Messaging](../architecture/technology-selection/messaging.md)
