# Async Jobs, Schedulers and Messaging

🇬🇧 English | [🇹🇷 Türkçe](async-jobs-and-messaging.tr.md)

This document covers work that does not finish inside an HTTP request: background jobs, scheduled tasks and messages between parts of a system. The rules come from real projects and are written for Spring Boot (JobRunr, ShedLock, Spring Kafka, Spring AMQP), but the principles are general: an outbox, an idempotent consumer and a `FOR UPDATE SKIP LOCKED` queue work the same way from Go or TypeScript. The API side of async work (202, status endpoint, job states) is defined in section 11 of [REST API Design](../api/rest/rest-api-design.md) and is not repeated here. Which broker to use, if any, is decided in [Messaging](../architecture/technology-selection/messaging.md) and [Polling or Events](../architecture/technology-selection/polling-vs-events.md). The patterns named here are summarized in the [Pattern Glossary](patterns.md).

## Quick checklist

- [ ] Long-running work returns 202 and runs in the background; the HTTP thread never waits for it.
- [ ] A broker is added only when a scheduler or a database-backed job system is not enough.
- [ ] Scheduled methods are safe on multiple instances (ShedLock, or `SKIP LOCKED` for queues).
- [ ] Database write + message publish go through an outbox, in the same transaction.
- [ ] Every consumer is idempotent: the same message twice gives one result.
- [ ] Kafka consumers use manual ack (`enable-auto-commit: false`, `ack-mode: manual_immediate`).
- [ ] The trace id travels inside the message (header / baggage).
- [ ] Jobs receive the user as a parameter; nothing reads the security context on a worker thread.
- [ ] Repeated "generate" requests (reports, exports) are deduplicated or rate-limited.
- [ ] **Every method a consumer calls can also be triggered through an internal, admin-only API.**

## 1. Long-running work is asynchronous

Any work that can take more than a few seconds (report generation, bulk import, calling a slow external service) is queued, and the request returns `202 Accepted` with a status endpoint. Holding the HTTP thread blocks a thread and a database connection for the whole duration, times out at the proxy, and makes the client retry, which starts the same work twice. The response shape, job states and `Retry-After` are in section 11 of [REST API Design](../api/rest/rest-api-design.md). Case B (section 12) below is a complete example.

Heavy work runs **outside** a database transaction. A transaction that stays open while a PDF renders holds a pooled connection for minutes; a few such jobs exhaust the pool and the whole application stops answering.

## 2. A broker is not mandatory

If the producer and the consumer live in the same application, a scheduler or a database-backed job system (JobRunr, or a status table with a poller) is usually enough. "A scheduler instead of Kafka" is a real option, not a compromise: the database already exists, is already backed up and monitored, and the job is written in the same transaction as the business data.

Add a broker when the system needs what only a broker gives: routing to several services, competing consumers across services, fan-out, replay. The tiers (no broker → RabbitMQ → Kafka) and the signals for moving between them are in [Messaging](../architecture/technology-selection/messaging.md); when to poll and when to react to events is in [Polling or Events](../architecture/technology-selection/polling-vs-events.md).

## 3. Schedulers on multiple instances

A plain `@Scheduled` method runs on **every** instance. With three pods, the nightly job runs three times. Pick the tool by what you want:

- **ShedLock (`@SchedulerLock`)**: only one instance runs the method at a time. Right for "one job, once": the outbox relay, "scan for what is due", cleanups.
- **`FOR UPDATE SKIP LOCKED`**: every instance runs, and each claims different rows. Right for draining a job queue in parallel.
- **A database-backed job system (JobRunr)**: does both internally and adds retries and a dashboard.

The full comparison and code are in Case C (section 13).

## 4. Database write + message publish: outbox

When an operation writes to the database and publishes a message, the two cannot be made atomic directly (dual write): the commit can succeed and the publish fail, or the message can go out for a transaction that later rolls back. Write the message to an `outbox` table **in the same transaction** as the business data; a relay reads the table and publishes. The message goes out at least once, and only if the business data was committed. See Case A (section 11) for a full flow and Case C (section 13) for the relay code.

```mermaid
sequenceDiagram
    participant S as Service
    participant DB as Database
    participant R as Relay
    participant B as Broker
    S->>DB: begin transaction
    S->>DB: write business data
    S->>DB: insert row into outbox
    S->>DB: COMMIT (both or neither)
    loop poll
        R->>DB: read unpublished outbox rows
        R->>B: publish message
        R->>DB: mark row as published
    end
    Note over R,B: at least once, and only for committed data
```

The same idea applies without a broker: enqueueing a JobRunr job inside the business transaction is "outbox-style" (Case B).

## 5. Idempotent consumers

Brokers and relays deliver **at least once**. A consumer that crashes after doing the work but before acknowledging will get the same message again. Every consumer must make the second delivery harmless:

- a UNIQUE constraint on the natural key of the result (`reports.lesson_id UNIQUE`), plus an existence check before the work; or
- an inbox / "processed messages" table keyed by message id (section 11 of [REST API Design](../api/rest/rest-api-design.md)).

Rule of thumb: the same message processed twice produces exactly one result. Test this explicitly (see [Backend Testing](../testing/backend-testing.md)).

## 6. Kafka consumer settings

Use manual acknowledgement. With auto-commit, offsets are committed on a timer, independent of whether your code finished: a crash after the commit loses the message.

```yaml
spring:
  kafka:
    consumer:
      enable-auto-commit: false
      auto-offset-reset: earliest      # earliest: read existing history; latest: only new messages
      properties:
        session.timeout.ms: 45000
        max.poll.interval.ms: 300000   # max time between polls before the consumer is kicked out
    listener:
      ack-mode: manual_immediate
```

```java
@KafkaListener(topics = "lesson.closed", groupId = "report-service")
public void onLessonClosed(ConsumerRecord<String, String> record, Acknowledgment ack) {
    reportService.createForLesson(readLessonId(record.value()));   // idempotent
    ack.acknowledge();                                             // only after the work is done
}
```

- **`earliest` or `latest`:** `earliest` when a new consumer group must process what is already on the topic; `latest` when only new messages matter. The setting applies only when the group has no committed offset yet.
- **Long processing:** tune the timeouts so a slow message does not get the consumer removed from the group. A removed consumer triggers a rebalance, the message is redelivered, and the work runs again. For truly long work, hand it off to an async job inside the consumer and acknowledge only once the job is safely recorded (for example, written to a job table), not before.

> **From the field:** manual ack plus idempotency is the pair that matters. Manual ack without idempotency produces duplicates after every rebalance; idempotency without manual ack still loses messages on a crash.

## 7. The trace id travels with the message

A trace that stops at the publish call is useless for debugging the consumer. Put the trace id into the message headers (Micrometer Tracing baggage, or an explicit header) and restore it into the logging context (MDC) in the consumer. The same applies to jobs on a thread pool: copy the MDC with a `TaskDecorator` and clear it when the task ends. Details are in [Observability](observability.md).

## 8. Jobs have no authentication context

Scheduled and async work runs on a thread with no incoming request, so there is no security context. Code that reads "the current user" from a `ThreadLocal` (Spring's `SecurityContextHolder`) gets `null`, or, worse, a user left over from a previous task on the same pooled thread. Pass the user the job acts for as a **parameter**. For work that no user started, set up a system actor deliberately at the entry point so audit columns and permission checks are explicit.

```java
// ❌ the job reads the security context: empty (or stale) on a worker thread
public void generate(UUID reportId) {
    UUID userId = SecurityUtils.currentUserId();
}

// ✅ the user is part of the job's input
jobScheduler.enqueue(() -> generationJob.generate(reportId, userId));

// ✅ scheduler-started work runs as an explicit, auditable system actor
@Scheduled(cron = "0 0 2 * * *")
@SchedulerLock(name = "close-stale-lessons", lockAtMostFor = "PT10M")
public void closeStaleLessons() {
    lessonService.closeStale(Actor.system());
}
```

Token and session rules are in [Authentication and Sessions](../security/authentication-and-sessions.md).

## 9. Repeated production requests

A user who clicks "generate report" five times starts five heavy jobs. Requests that trigger expensive production must be deduplicated (an existing `PENDING` job for the same input is returned instead of a new one) or rate-limited as a business rule. Count from the database, including jobs that are still pending, so the limit cannot be bypassed during the async window. Case B (section 12) shows the full pattern.

## 10. Every consumer method gets an API

**This is mandatory.** Every method that a Kafka, RabbitMQ or job consumer calls must also be callable through an HTTP endpoint. Without it, the only way to re-run the work is to produce a fake message onto a production broker.

You will need it: a message went to the dead-letter queue and must be replayed after a fix; an external service was down and one report must be regenerated; the broker is down and the business cannot wait; you want to test the logic locally without a broker. The consumer stays a thin adapter (parse, delegate, ack), and the endpoint calls **the same** service method, so both paths share the same idempotency.

```java
// Consumer: thin adapter, only parses and delegates
@RabbitListener(queues = "lesson.closed.report")
public void onLessonClosed(LessonClosedEvent event) {
    reportService.createForLesson(event.lessonId());
}

// Internal admin endpoint: calls the SAME method
@RestController
@RequestMapping("/internal/admin/reports")
@PreAuthorize("hasRole('OPS_ADMIN')")
class ReportAdminController {

    @PostMapping("/lessons/{lessonId}")
    ResponseEntity<Void> regenerate(@PathVariable UUID lessonId) {
        reportService.createForLesson(lessonId);   // same idempotent path as the consumer
        return ResponseEntity.accepted().build();
    }
}
```

These endpoints are **internal and admin-only**: never on the public API, never without authentication and a dedicated role, and never in the public OpenAPI spec. Put them on an internal port or behind the network boundary, as described in [Exposed Debug and Admin Endpoints](../security/exposed-endpoints.md).

> **From the field:** every project that skipped this endpoint ended up writing it in the middle of an incident, under pressure. Write it together with the consumer.

## 11. Case A: outbox + RabbitMQ + JobRunr (attendance → report → external service)

**Problem:** when a lesson is closed (by the teacher or by a scheduler), a report must be produced reliably and sent to an external service. The database write and the event publish must be atomic.

```mermaid
flowchart TD
  A["Teacher / Scheduler"] --> B["closeLesson() @Transactional"]
  B --> C["DB: lesson + outbox<br/>(ONE transaction)"]
  C --> D["Relay (poll)"]
  D --> E["RabbitMQ (+DLQ)"]
  E --> F[Consumer]
  F --> G["ReportService<br/>(enrolled − present = absent)"]
  G --> H[report]
  H --> I["external service call<br/>(idempotency key + retry)"]
```

**Key decisions:**

- **Outbox:** the lesson state change and the `LessonClosed` event are written in the same `@Transactional`. This solves the dual-write problem.
- **Thin event:** the event carries only `lessonId`. The consumer reads the data from the database, so it always works with the current state, not a snapshot from publish time.
- **Idempotency:** `reports.lesson_id` is UNIQUE and the consumer checks `existsByLessonId` first. No duplicate reports, even if the message arrives twice.
- **Manual ack:** the message is not acknowledged before the work is done. If the consumer crashes, the message comes back.
- **External call:** sent with an idempotency key and retried, so a retry after a timeout does not create a second record on the other side (see [External Services and Files](external-services-and-files.md)).

```java
@Transactional
public void closeLesson(UUID lessonId) {
    if (lessonRepo.closeIfOpen(lessonId) == 0) return;        // idempotent (OPEN->CLOSED)
    outboxRepo.save(OutboxMessage.of(lessonId, "LessonClosed",
                    writeJson(new LessonClosedEvent(lessonId, Instant.now()))));
    // lesson + outbox are committed together
}
```

`closeIfOpen` is a conditional update (`UPDATE lessons SET status = 'CLOSED' WHERE id = ? AND status = 'OPEN'`): a second close, from a double click or from the scheduler, changes zero rows and publishes nothing.

## 12. Case B: async report + email (no queue, JobRunr)

**Problem:** report generation is heavy, so the HTTP request must not wait. Business rule: a user may request at most 3 reports in 5 minutes. There is no broker (the consumer is in the same application), so JobRunr's database queue is enough.

```mermaid
flowchart TD
  A["POST /reports"] --> B["rate limit (sliding window)"]
  B --> C["Report(PENDING)"]
  C --> D["generate() ENQUEUE"]
  D --> E["202 Accepted"]
  D -. "background" .-> F["generate(): claim PENDING → PROCESSING"]
  F --> G["heavy computation (outside tx)"]
  G --> H[READY]
  H --> I["sendEmail() ENQUEUE"]
  I -. "background" .-> J["SMTP (retry)"]
  J --> K[emailedAt]
  P["GET /reports/{id}"] -. "status polling" .-> C
```

**Key decisions:**

- **The rate limit is in the service and counted from the database.** It is a business rule, so it must be persistent and correct across instances; an in-memory limiter is neither.
- **`PENDING` reports count too**, so the limit cannot be bypassed while earlier jobs are still running.
- **Enqueue in the same transaction:** if the report row was committed, the "generate" job is guaranteed to be queued (outbox-style).
- **Heavy work outside the transaction**, so the connection pool is not held.
- **Generation and email are separate jobs:** a mail retry does not repeat the heavy generation.
- **TOCTOU:** two parallel requests can both pass the count. If the quota must be strict, serialize per user with a pessimistic lock (for example, lock the user row before counting).

```java
@Transactional
public UUID requestReport(UUID userId, CreateReportRequest req) {
    if (reportRepo.countByUserIdAndCreatedAtAfter(userId, Instant.now().minus(WINDOW)) >= MAX)
        throw new RateLimitExceededException(MAX, WINDOW);     // 429
    Report r = reportRepo.save(Report.pending(userId, req.params()));
    jobScheduler.enqueue(() -> generationJob.generate(r.getId())); // same tx
    return r.getId();                                          // 202
}
```

The 429 response is a problem details body with `Retry-After`, as in section 13 of [REST API Design](../api/rest/rest-api-design.md). Rate limits that protect infrastructure (per IP, in memory or at the gateway) are a different thing and live in front of the application.

## 13. Case C: without JobRunr (`@Scheduled` + ShedLock / SKIP LOCKED)

Without JobRunr, every `enqueue` becomes a row in a table with a status column plus a poller, and every `@Recurring` becomes `@Scheduled` + ShedLock.

| JobRunr | Equivalent without JobRunr |
| --- | --- |
| `enqueue` (one-off) | A row in a table with a status (job = row) + a poller |
| Worker pool | `@Scheduled` poller (+ a local thread pool or `SKIP LOCKED`) |
| `@Recurring` | `@Scheduled` + `@SchedulerLock` |
| Automatic retry / back-off | By hand: `attempts` + `next_attempt_at` columns |
| Single execution on multiple instances | ShedLock (singleton) or `SKIP LOCKED` (distribution) |
| `FAILED` state / DLQ | `status = 'FAILED'` |
| Dashboard | None: your own logs, metrics and admin queries |

**The critical distinction:**

- **ShedLock** locks a periodic method to one instance and prevents it from running twice. Right for the outbox relay and "scan for what is due".
- **`FOR UPDATE SKIP LOCKED`** splits the work across instances (parallelism). Right for draining a job queue on several instances. This is what JobRunr does internally.

```mermaid
flowchart LR
    subgraph SL["ShedLock: one instance runs the method"]
        direction TB
        I1["Instance 1"] -->|"holds lock outbox-relay"| P["publishPending()"]
        I2["Instance 2"] -.->|"does not run"| P
        I3["Instance 3"] -.->|"does not run"| P
    end
    subgraph SK["FOR UPDATE SKIP LOCKED: every instance claims different rows"]
        direction TB
        J1["Instance 1"] --> R1["jobs: batch A"]
        J2["Instance 2"] --> R2["jobs: batch B"]
        J3["Instance 3"] --> R3["jobs: batch C"]
    end
```

```java
@Scheduled(fixedDelay = 5_000)
@SchedulerLock(name = "outbox-relay", lockAtMostFor = "PT1M")
@Transactional
public void publishPending() {
    for (OutboxMessage m : outboxRepo.findTop100ByPublishedFalseOrderByCreatedAt()) {
        rabbitTemplate.convertAndSend("lesson.exchange", "lesson.closed", m.getPayload());
        m.markPublished();
    }
}
```

For a job queue drained by every instance, each worker claims its own batch:

```sql
SELECT id, type, payload
FROM jobs
WHERE status = 'PENDING' AND next_attempt_at <= now()
ORDER BY id
LIMIT 20
FOR UPDATE SKIP LOCKED;
```

This is plain PostgreSQL, so it works the same from Go or TypeScript. SQLite has no `SKIP LOCKED`; see [Messaging](../architecture/technology-selection/messaging.md) for the single-worker alternative.

**What you lose:** the dashboard, automatic retry and back-off, instant processing (you wait for the next poll), easy fan-out, and cleanup of zombie jobs stuck in `PROCESSING`. When these start to hurt, moving back to JobRunr is the sensible step.

## Related documents

- [REST API Design](../api/rest/rest-api-design.md): sections 10 (Idempotency-Key), 11 (async jobs, outbox/inbox), 13 (rate limit)
- [Messaging](../architecture/technology-selection/messaging.md) and [Polling or Events](../architecture/technology-selection/polling-vs-events.md)
- [Exposed Debug and Admin Endpoints](../security/exposed-endpoints.md)
- [Pattern Glossary](patterns.md)
- [Observability](observability.md)
- [Backend Testing](../testing/backend-testing.md): outbox atomicity, idempotency and concurrency tests
