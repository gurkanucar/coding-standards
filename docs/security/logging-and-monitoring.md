# Logging and Monitoring

🇬🇧 English | [🇹🇷 Türkçe](logging-and-monitoring.tr.md)

Logs and monitoring are how you notice an attack and how you reconstruct what happened afterwards. They are also a data store that many people and tools can read. Most projects get one of two things wrong: they log too much (passwords, tokens, personal data) or they log the wrong things (no audit trail, no alerts, no way to follow one request across services). This doc covers the mistakes we see most often in Hono, chi and Spring Boot services deployed with Docker Compose, and how to fix them.

## Quick checklist

- [ ] Passwords, tokens, cookies, API keys and full request/response bodies are never logged; redaction is configured in the logger.
- [ ] Personal data is logged only when needed, as an id rather than the value.
- [ ] Logs are structured (JSON) and user input is a field, never part of the message string.
- [ ] Security-relevant actions (login, logout, password and role changes, exports, admin actions) write an audit event.
- [ ] Every request has a request id; it is returned in responses and appears in every log line and error report.
- [ ] Error monitoring (Sentry or similar) has PII off and a scrubbing hook for headers, cookies and bodies.
- [ ] Alerts exist for auth failure spikes, rate-limit hits and 5xx spikes, and someone receives them.
- [ ] Logs leave the host, are retained for a defined period, and access to them is restricted.
- [ ] Health endpoints return only status; diagnostic endpoints are private.

## 1. Logging passwords, tokens and full request bodies

**Mistake:** The request body, all headers or the whole user object is logged "for debugging", so passwords, `Authorization` headers, refresh tokens, cookies and API keys end up in log files.

**Why it is dangerous:** Logs are copied to many places (log platform, backups, support tickets, laptops) and are read by more people than the database. Anyone who can read them can replay a token or log in with a password. A session token in a log is as good as the session itself.

```ts
// ❌ Hono: dumps the login body (password) and every header (Authorization, Cookie)
app.post('/auth/login', async (c) => {
  const body = await c.req.json();
  logger.info({ body, headers: c.req.header() }, 'login attempt');
  // ...
});
```

```ts
// ✅ pino with redaction as a safety net, and only the fields you need
import pino from 'pino';

export const logger = pino({
  redact: {
    paths: [
      'password', '*.password', 'token', '*.token', 'refreshToken', '*.refreshToken',
      'req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
    ],
    censor: '[REDACTED]',
  },
});

app.post('/auth/login', async (c) => {
  const { email } = await c.req.json<{ email: string; password: string }>();
  logger.info({ requestId: c.get('requestId'), emailDomain: email.split('@')[1] }, 'login attempt');
  // ...
});
```

In Go, give secret types a `LogValue` method so `slog` can never print them:

```go
// ✅ slog.LogValuer: the value is redacted wherever it is logged
type Secret string

func (Secret) LogValue() slog.Value { return slog.StringValue("[REDACTED]") }
```

In Spring Boot, do not enable `CommonsRequestLoggingFilter` with `setIncludePayload(true)` or `setIncludeHeaders(true)` in production. Also keep tokens out of URLs: query strings are written to access logs by nginx, proxies and the framework.

**How to catch it:** Grep for loggers that receive `body`, `req`, `headers`, `user` or `token`. In tests, log in and search the captured log output for the test password and the issued token; the test fails if either appears.

## 2. Logging personal data you do not need

**Mistake:** Email addresses, phone numbers, national ID numbers, addresses or full names are logged on every request because they are handy when debugging.

**Why it is dangerous:** Logs become an unmanaged copy of personal data with no access control, no deletion and long retention. A leaked log archive is a data breach and is subject to GDPR / KVKK. "Right to erasure" requests cannot be honoured if the data is spread across log files.

```java
// ❌ Spring: the full customer (name, email, phone, address) on every update
log.info("Customer updated: {}", customer);
```

```java
// ✅ log the identifier and what changed, not the personal data
log.info("Customer updated customerId={} fields={}", customer.getId(), changedFieldNames);
```

Make `toString()` safe on entities and DTOs that hold personal data (exclude those fields, or use a dedicated log view), because frameworks and exception messages call it implicitly.

**How to catch it:** Review `toString()` / Lombok `@ToString` on entities. Define in the team which fields are personal data and add them to the logger redaction list.

## 3. Unstructured logs that allow log injection

**Mistake:** User-controlled values are concatenated into plain-text log messages.

**Why it is dangerous:** A value with a newline can add a fake log line ("login succeeded for admin"), hide an attack or break the parser of the log platform. Control characters can also attack the terminal or the log viewer. Plain text is also hard to search and alert on.

```go
// ❌ text log with user input inside the message: a "\n" creates a forged line
log.Printf("login failed for user %s", username)
```

```go
// ✅ JSON handler: values are fields and are escaped
logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
logger.Warn("login failed", slog.String("username", username), slog.String("ip", ip))
```

```java
// ❌ concatenation into the message
log.warn("Login failed for " + username);
```

```properties
# ✅ Spring Boot 3.4+: built-in structured (JSON) console logs
logging.structured.format.console=ecs
```

```java
// ✅ and the value passed as a parameter, not concatenated
log.warn("Login failed username={}", username);
```

**How to catch it:** Lint for string concatenation or `fmt.Sprintf` inside log calls. The production log format is JSON in every service; a plain-text line in the log platform is a bug.

## 4. No audit log for security-relevant actions

**Mistake:** Logins, failed logins, password resets, role changes, data exports and admin actions are not recorded, or only appear as unstructured debug lines that are rotated away after a few days.

**Why it is dangerous:** After an incident you cannot answer the basic questions: who did it, when, from where and to what. An insider or a stolen admin account can export all customers or grant itself a role, and nothing shows it.

```ts
// ❌ role change with no trace
await db.update(users).set({ role: 'ADMIN' }).where(eq(users.id, targetId));
```

```ts
// ✅ the audit event is written in the same transaction as the change
await db.transaction(async (tx) => {
  await tx.update(users).set({ role: 'ADMIN' }).where(eq(users.id, targetId));
  await tx.insert(auditLog).values({
    actorId: c.get('userId'),
    action: 'USER_ROLE_CHANGED',
    targetType: 'user',
    targetId,
    metadata: { from: oldRole, to: 'ADMIN' },
    ip: c.req.header('x-forwarded-for') ?? null, // trust only if set by your own proxy
    requestId: c.get('requestId'),
    occurredAt: new Date(),
  });
});
```

Minimum events: login success and failure, logout, password change and reset, MFA changes, role and permission changes, user creation and deactivation, data exports, admin actions and access to other tenants' data by support staff. Store who, what, target, when, from where (IP, user agent) and the request id; never secrets. The application role must only `INSERT` into the audit table, not `UPDATE` or `DELETE`. If you use Keycloak, Logto or authentik, enable their own event logs for login events and keep the app's audit log for business actions (see [Authentication and Sessions](authentication-and-sessions.md)).

**How to catch it:** Integration tests assert that each sensitive endpoint writes the expected audit event. Review new admin or export endpoints for an audit call.

## 5. Missing request ids and trace ids

**Mistake:** Log lines and error reports have no request id, so you cannot connect a user's error report to the logs, or follow a request from the API to the message consumer.

**Why it is dangerous:** During an incident, investigation time is lost guessing which lines belong together. Attack patterns that span several services (API, RabbitMQ/Kafka consumer, worker) are invisible.

```mermaid
flowchart LR
    C["Client"] --> A["API<br/>requestId middleware"]
    A -- "id in message headers" --> Q["Queue"]
    Q --> W["Consumer"]
    A -- "log lines with requestId" --> L["Log platform"]
    W -- "log lines with the same id" --> L
    A -- "5xx body: traceId" --> C
    C -. "reports traceId" .-> L
```

```go
// ✅ chi: generate a request id and put it on every log line
r := chi.NewRouter()
r.Use(middleware.RequestID)
r.Use(func(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		id := middleware.GetReqID(req.Context())
		w.Header().Set("X-Request-Id", id)
		l := slog.Default().With(slog.String("requestId", id))
		next.ServeHTTP(w, req.WithContext(withLogger(req.Context(), l))) // withLogger: your context helper
	})
})
```

```ts
// ✅ Hono: built-in requestId middleware; return it in error responses as traceId
import { requestId } from 'hono/request-id';

app.use('*', requestId());
app.onError((err, c) => {
  logger.error({ err, requestId: c.get('requestId') }, 'unhandled error');
  return c.json({ code: 'INTERNAL_ERROR', traceId: c.get('requestId') }, 500);
});
```

Pass the id in message headers to queue consumers. For several services, use OpenTelemetry and the W3C `traceparent` header instead of a custom id. If you accept an incoming `X-Request-Id` from clients, validate its length and characters before logging it. Error responses return only this id, never internals (see the [REST API Design Guide](../api/rest/rest-api-design.md)).

**How to catch it:** Every 5xx response body contains a `traceId`, and searching the log platform for it returns the matching lines.

## 6. Error monitoring tools capturing sensitive data

**Mistake:** Sentry (or a similar tool) is initialized with default or "send everything" options, so it collects request bodies, cookies, headers, user IPs and, with session replay, screen content.

**Why it is dangerous:** The error tracker becomes a third-party copy of tokens and personal data, often with wider access than production. A frontend replay can record what users type into forms.

```ts
// ❌ sends cookies, headers, IPs and user data with every event
Sentry.init({ dsn, sendDefaultPii: true });
```

```ts
// ✅ PII off, scrub what is left, mask replays
Sentry.init({
  dsn,
  sendDefaultPii: false,
  beforeSend(event) {
    if (event.request) {
      delete event.request.cookies;
      delete event.request.data;
      if (event.request.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
      }
    }
    return event;
  },
  integrations: [Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true })],
});
```

Also enable server-side data scrubbing in the Sentry project settings, and check what breadcrumbs capture (console logs and request URLs can contain tokens). The same applies to Flutter (`sentry_flutter`) and Java SDKs.

**How to catch it:** Trigger a test error from a logged-in session and inspect the captured event for headers, cookies and body content before going live.

## 7. No alerting on auth failures, rate-limit hits and 5xx spikes

**Mistake:** Logs are collected but nobody watches them; problems are found when a customer complains.

**Why it is dangerous:** Credential stuffing, brute-force attempts, scraping and a failing deployment all show up in metrics long before they cause visible damage. Without alerts, an attack can run for days.

```yaml
# ✅ Prometheus alert rules (metric names depend on your instrumentation)
groups:
  - name: security
    rules:
      - alert: LoginFailureSpike
        expr: sum(rate(auth_login_failures_total[5m])) > 5
        for: 10m
        labels: { severity: warning }
      - alert: RateLimitHits
        expr: sum(rate(http_requests_total{status="429"}[5m])) > 2
        for: 10m
        labels: { severity: warning }
      - alert: High5xxRate
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m]))
            / sum(rate(http_requests_total[5m])) > 0.05
        for: 5m
        labels: { severity: critical }
```

Set thresholds from your normal traffic and route alerts to a channel that a person actually reads. Other useful alerts: many failed logins for one account or from one IP, admin role granted, bulk exports, audit log writes failing.

**How to catch it:** Every alert has an owner and has fired at least once in a test. Review alert noise monthly; an alert that is always ignored is the same as no alert.

## 8. Logs not centralized or retained

**Mistake:** Logs live only in the container (`docker logs`) on the VPS, with the default `json-file` driver and no rotation.

**Why it is dangerous:** Logs disappear when a container is recreated or the server is lost, and an attacker with access to the host can delete them. Without rotation, logs fill the disk and take the server down.

```yaml
# ❌ compose.yaml: defaults; unbounded local logs that die with the container
services:
  api:
    image: registry.example.com/api:1.4.0
```

```yaml
# ✅ bounded local logs; ship them to a central store (Loki, ELK, a hosted service)
services:
  api:
    image: registry.example.com/api:1.4.0
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
```

Run a shipper (Promtail/Grafana Alloy, Vector or Fluent Bit) to send logs off the host. Define retention: for example, application logs 30 days, audit logs at least a year, as your legal requirements say. Restrict who can read and who can delete logs. See [Infrastructure and Deployment](infrastructure-and-deployment.md).

**How to catch it:** After recreating a container, last hour's logs are still searchable centrally. The retention policy is written down.

## 9. Health endpoints leaking internals

**Mistake:** The public health check returns raw error text, versions, hostnames or connection details, and Spring Actuator shows full health details to anyone.

**Why it is dangerous:** A failing health check that prints the driver error can reveal the database host, user and version; detailed component output tells an attacker exactly which versions to look up. Health checks are polled by load balancers and uptime tools, so whatever they return is copied widely.

```go
// ❌ Go: error text from the database driver in a public health check
if err := db.Ping(ctx); err != nil {
	w.WriteHeader(http.StatusServiceUnavailable)
	w.Write([]byte(err.Error()))
	return
}
```

```go
// ✅ public status only; details go to the log
if err := db.Ping(ctx); err != nil {
	slog.Error("health check failed", slog.Any("err", err))
	w.WriteHeader(http.StatusServiceUnavailable)
	return
}
w.WriteHeader(http.StatusOK)
```

```properties
# ✅ Spring Boot: health details only for authorized users
management.endpoint.health.show-details=when-authorized
```

Actuator, `pprof`, Swagger UI and other management endpoints are covered in detail in [Exposed Endpoints](exposed-endpoints.md).

**How to catch it:** Stop the database in a test environment and call the public health endpoint: it returns 503 with no error text.

## References

- [OWASP Top 10: A09:2021 Security Logging and Monitoring Failures](https://owasp.org/Top10/A09_2021-Security_Logging_and_Monitoring_Failures/)
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [OWASP Logging Vocabulary Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html)
- [CWE-117: Improper Output Neutralization for Logs](https://cwe.mitre.org/data/definitions/117.html)
- [Go `log/slog`](https://pkg.go.dev/log/slog)
- [Spring Boot: Actuator endpoints](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html)
- [Sentry: Scrubbing sensitive data (JavaScript)](https://docs.sentry.io/platforms/javascript/data-management/sensitive-data/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry documentation](https://opentelemetry.io/docs/)
- [Docker: JSON File logging driver](https://docs.docker.com/engine/logging/drivers/json-file/)
