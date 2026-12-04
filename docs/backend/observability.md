# Observability

🇬🇧 English | [🇹🇷 Türkçe](observability.tr.md)

This doc covers how a backend tells us what it is doing: logs, trace ids, metrics, alerts, health probes and the basic habit of watching resources. The short version is "log, log, log, but not everything": enough to follow any request from the edge to the database and the message consumer, and not so much that the logs themselves become the load. Examples use Spring Boot (SLF4J/Logback, MDC, Micrometer, Actuator); the principles apply to Go and TypeScript services too. What must never be logged (passwords, tokens, personal data) is covered in [logging and monitoring](../security/logging-and-monitoring.md), and how to expose Actuator safely in [exposed endpoints](../security/exposed-endpoints.md); this doc does not repeat them.

## Quick checklist

- [ ] Logs are structured (JSON in production) and go to stdout.
- [ ] Log levels are used as defined below; production runs at INFO with per-package overrides.
- [ ] Every request has a trace id in the MDC, in every log line and in error responses.
- [ ] The trace id is carried into async tasks, scheduled jobs and broker messages.
- [ ] Every async executor has a TaskDecorator that copies the MDC in and clears it afterwards.
- [ ] Large payloads (file contents, long lists, full bodies) are never logged; their size and id are.
- [ ] Noisy logs are controlled with levels and sampling.
- [ ] Metrics go to Prometheus/Grafana via Micrometer; errors go to Sentry (or similar); alerts reach a person.
- [ ] Liveness and readiness probes are separate, and liveness does not check dependencies.
- [ ] Slow queries and N+1 patterns are visible in logs or metrics.

## 1. Structured logs and correct levels

**Rule:** Log in a structured format (JSON in production, readable text locally) to stdout, and use levels consistently.

**Why:** Structured logs can be searched and filtered by field (`traceId`, `userId`, `orderId`) instead of with fragile regexes. Consistent levels make it possible to run production at INFO and still see everything that matters.

| Level | Use for | Example |
| --- | --- | --- |
| `ERROR` | Something failed and needs attention; usually an alert | Payment provider returned 5xx after all retries |
| `WARN` | Unexpected but handled; may need attention if it repeats | Fallback used, retry happened, deprecated endpoint called |
| `INFO` | Important business events and lifecycle | Order created, job started/finished, app started |
| `DEBUG` | Details useful while developing or diagnosing | Branch decisions, intermediate values |
| `TRACE` | Very detailed flow; almost never enabled | Every loop iteration, raw protocol details |

```yaml
# application-prod.yml
logging:
  structured:
    format:
      console: ecs            # Spring Boot 3.4+: JSON console logs
  level:
    root: INFO
    com.example.billing: INFO
    org.hibernate.SQL: WARN
```

Log a business event once, at the layer that knows its meaning (usually the service), not again in the controller and the repository.

## 2. A trace id on every request (MDC)

**Rule:** Every incoming request gets a trace id. It is put into the MDC at the edge, appears in every log line, is returned to the client in error responses, and travels with the work into async tasks and broker messages.

**Why:** Without it, you cannot tell which of thousands of log lines belong to the user's failed request, and you cannot follow that request into the consumer that processed its message.

```mermaid
flowchart LR
    REQ["Incoming request"] --> F["TraceIdFilter<br/>MDC traceId"]
    F --> LOG["every log line"]
    F --> RES["X-Request-Id header,<br/>error responses"]
    F --> ASYNC["async tasks<br/>MdcTaskDecorator"]
    F --> MSG["broker message header"]
    MSG --> CON["consumer puts it back into the MDC"]
    SCH["Scheduled job"] --> NEW["new trace id per run"]
```

With Micrometer Tracing on the classpath, Spring Boot already puts `traceId` and `spanId` into the MDC and propagates them over HTTP. Without it, a small filter does the job:

```java
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class TraceIdFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String traceId = UUID.randomUUID().toString();
        MDC.put("traceId", traceId);
        res.setHeader("X-Request-Id", traceId);
        try {
            chain.doFilter(req, res);
        } finally {
            MDC.remove("traceId");   // the thread goes back to the pool
        }
    }
}
```

Carry the trace id into broker messages as a header and put it back into the MDC in the consumer (see [async jobs and messaging](async-jobs-and-messaging.md)). Scheduled jobs have no incoming request: generate a trace id at the start of each run. Error responses return only the trace id, never internals (see the [REST API design guide](../api/rest/rest-api-design.md)). The security side of request ids is in [logging and monitoring](../security/logging-and-monitoring.md).

## 3. Async work: copy the MDC in, clear it afterwards

**Rule:** Every executor that runs `@Async` methods or submitted tasks uses a `TaskDecorator` that copies the caller's MDC into the task and clears it when the task finishes.

**Why:** The MDC is thread-local. A task on a pool thread starts with an empty MDC, so its logs lose the trace id. Worse, if a task sets values and does not clean up, the next unrelated task on the same pool thread inherits them, and logs show the wrong trace id or user. Wrong context is worse than no context.

```mermaid
sequenceDiagram
    participant C as Caller thread
    participant D as MdcTaskDecorator
    participant T as Pool thread
    C->>D: decorate(task)
    D->>D: copy the caller MDC (getCopyOfContextMap)
    D-->>T: wrapped task
    T->>T: keep the previous MDC, set the caller MDC
    T->>T: task.run(), logs carry the traceId
    T->>T: finally restore the previous MDC or MDC.clear()
```

```java
public class MdcTaskDecorator implements TaskDecorator {
    @Override
    public Runnable decorate(Runnable task) {
        Map<String, String> callerContext = MDC.getCopyOfContextMap();   // captured on the caller thread
        return () -> {
            Map<String, String> previous = MDC.getCopyOfContextMap();
            if (callerContext != null) MDC.setContextMap(callerContext); else MDC.clear();
            try {
                task.run();
            } finally {
                // restore what was there (CallerRunsPolicy runs the task on the caller thread),
                // otherwise leave the pool thread clean
                if (previous != null) MDC.setContextMap(previous); else MDC.clear();
            }
        };
    }
}
```

```java
@Bean
ThreadPoolTaskExecutor reportExecutor() {
    var executor = new ThreadPoolTaskExecutor();
    executor.setCorePoolSize(4);
    executor.setMaxPoolSize(8);
    executor.setQueueCapacity(100);
    executor.setThreadNamePrefix("report-");
    executor.setTaskDecorator(new MdcTaskDecorator());
    return executor;
}
```

Spring Boot applies a single `TaskDecorator` bean to its auto-configured executor; executors you create yourself need `setTaskDecorator` explicitly. Security context has the same problem and is not solved by this decorator: pass the user the job needs as a parameter (see [async jobs and messaging](async-jobs-and-messaging.md)). In Go and TypeScript, pass the trace id in `context.Context` or `AsyncLocalStorage`; there is no thread-local to leak.

> **From the field:** In a thread pool, context leaks. If the MDC is not cleared when a task ends, the next task on that thread logs with the trace id of a completely different request. Always clear it.

## 4. Do not log big data

**Rule:** Never log file contents, long lists, full request/response bodies or large objects. Log identifiers, counts and sizes instead.

**Why:** One log line with a 5 MB payload, on a busy endpoint, chokes the system: disk, network to the log platform, the log platform's cost, and the logging thread itself. It also makes the useful lines impossible to find.

```java
// ❌ the whole list (and maybe personal data) in one line
log.info("imported customers: {}", customers);

// ✅ what happened, how much, and how to find it
log.info("customer import finished importId={} count={} failed={}", importId, customers.size(), failed);
```

Full bodies also tend to contain secrets and personal data; see [logging and monitoring](../security/logging-and-monitoring.md).

> **From the field:** Log, log, log, but not everything. If you log big data (file contents, long lists), you choke the system. When in doubt, log the id and the size.

## 5. Keep log volume under control

**Rule:** Prevent log bloat with levels and sampling. Production runs at INFO; DEBUG is enabled temporarily and per package, not globally.

**Why:** Log volume grows with traffic. A WARN on every request of a hot endpoint, or DEBUG left on after an incident, can cost more than the service itself and hide real problems.

- Do not log inside tight loops; log a summary after the loop.
- For repeated, expected events (a client retrying, a known validation failure), log a sample or a periodic count instead of every occurrence; a metric counter is often the better tool.
- Sample traces in production instead of recording all of them:

```yaml
management:
  tracing:
    sampling:
      probability: 0.1   # 10% of requests are traced; logs still carry the trace id
```

## 6. Metrics, error tracking and alerts

**Rule:** Export metrics with Micrometer to Prometheus and show them in Grafana; send unhandled errors in production to an error tracker (Sentry or similar); define alerts that reach a person.

**Why:** Logs tell you what happened to one request; metrics tell you how the system is doing overall (rates, latencies, saturation) and are what alerts are built on. Without an alert, a dashboard is only looked at after a user complains.

```java
@Component
class ReportMetrics {
    private final Counter failed;
    private final Timer generation;

    ReportMetrics(MeterRegistry registry) {
        this.failed = Counter.builder("reports.failed").register(registry);
        this.generation = Timer.builder("reports.generation").register(registry);
    }

    ReportResult generate(Supplier<ReportResult> work) {
        try {
            return generation.record(work);
        } catch (RuntimeException e) {
            failed.increment();
            throw e;
        }
    }
}
```

Measure the things that hurt when they go wrong: request rate, error rate and latency per endpoint (Spring Boot gives `http.server.requests` for free), external call latency and failures, queue/outbox backlog, job duration and failures, connection pool usage. Which alerts are required from a security view (auth failures, rate-limit hits, 5xx spikes) is in [logging and monitoring](../security/logging-and-monitoring.md).

## 7. Liveness vs readiness

**Rule:** Expose separate liveness and readiness probes. Liveness answers "is the process stuck and should it be restarted?"; readiness answers "can it take traffic right now?". Liveness does not check external dependencies.

**Why:** If liveness includes the database, a short database outage makes the orchestrator restart every instance at once, which fixes nothing and adds a startup storm. Readiness is the right place for dependencies: an instance that cannot reach the database is taken out of the load balancer until it can, and it also reports "not ready" during startup and graceful shutdown.

```mermaid
flowchart LR
    O["Orchestrator"] -->|"/actuator/health/liveness"| L{"process stuck?<br/>no external dependencies"}
    L -->|yes| RS["restart the instance"]
    O -->|"/actuator/health/readiness"| RD{"readinessState + db OK?"}
    RD -->|"no: startup, shutdown, DB unreachable"| OUT["take out of the load balancer"]
    RD -->|yes| IN["send traffic"]
```

```yaml
management:
  endpoint:
    health:
      probes:
        enabled: true                     # /actuator/health/liveness and /readiness
      group:
        readiness:
          include: readinessState, db
  endpoints:
    web:
      exposure:
        include: health, prometheus
```

Expose only what you need, and keep Actuator off the public surface; [exposed endpoints](../security/exposed-endpoints.md) explains how.

## 8. Watch CPU and memory

**Rule:** Know what the service and its host use in CPU and memory, both in dashboards and directly on the machine when diagnosing.

**Why:** Many "slow API" reports are a host problem: memory pressure, a container hitting its limit, another process eating CPU. Looking at the machine first saves hours of reading code.

- On the host: `htop`, `btop` or `glances`; for containers, `docker stats`.
- In metrics: JVM heap and GC, process CPU, thread counts, and the container's memory limit next to its usage (Micrometer exports the JVM and process metrics by default).

## 9. Catch N+1 and heavy queries from logs

**Rule:** Make slow and repeated queries visible: query logging and statistics in development, slow-query logging in production.

**Why:** N+1 queries and missing indexes are invisible in code review and in tests with ten rows; they show up as many identical queries per request or as a few very slow ones. The logs show both if you turn them on.

```yaml
# application-dev.yml: see every query and per-session statistics
spring:
  jpa:
    properties:
      hibernate:
        generate_statistics: true
        log_slow_query: 200        # Hibernate 6.2+: log queries slower than 200 ms
logging:
  level:
    org.hibernate.SQL: DEBUG
```

In production, prefer the database's own tools: PostgreSQL `log_min_duration_statement` for slow statements and `pg_stat_statements` for the most expensive and most frequent ones. These work no matter which language the service is written in. How to fix what you find (fetch joins, `@EntityGraph`, projections) is in [persistence and queries](persistence-and-queries.md).

## Related

- [Logging and monitoring](../security/logging-and-monitoring.md): what must never be logged, audit logs, security alerts.
- [Exposed endpoints](../security/exposed-endpoints.md): Actuator exposure and protection.
- [Async jobs and messaging](async-jobs-and-messaging.md): trace ids in messages, auth context in jobs.
- [Persistence and queries](persistence-and-queries.md): fixing N+1 and slow queries.
- [Configuration and deployment](configuration-and-deployment.md): graceful shutdown and probes during deploys.
