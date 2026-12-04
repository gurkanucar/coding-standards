# External Services and Files

🇬🇧 English | [🇹🇷 Türkçe](external-services-and-files.tr.md)

This doc covers how a backend talks to services it does not own (payment providers, SMS and e-mail gateways, partner APIs, object storage) and how it moves files. Both are places where a slow or broken dependency turns into an outage of our own service: a missing timeout fills the thread pool, a call inside a loop multiplies latency, and a large file streamed through the application eats memory. The examples use Spring Boot (RestClient/WebClient/Feign, Resilience4j, AWS SDK v2), but the rules are the same in Go and TypeScript. Security topics are covered elsewhere and only linked here: upload validation in [injection and input](../security/injection-and-input.md), SSRF and unsafe consumption of third-party APIs in [API vulnerabilities](../security/api-vulnerabilities.md).

## Quick checklist

- [ ] Every HTTP client has a connect timeout and a read/response timeout. No exceptions.
- [ ] Each external service sits behind one interface (Feign client or a small adapter over RestClient/WebClient).
- [ ] Calls that can fail transiently have retry with back-off; only idempotent calls (or calls with an idempotency key) are retried.
- [ ] Critical dependencies have a circuit breaker and a defined fallback.
- [ ] No external call inside a loop; batch/bulk endpoints are used instead.
- [ ] Large uploads and downloads use pre-signed URLs; file bytes do not pass through the application.
- [ ] One transfer API handles upload/download, with no business logic in it.
- [ ] Every stream is closed with try-with-resources.

## 1. Timeouts are mandatory

**Rule:** Every HTTP client (and every database, SMTP or broker client) has an explicit connect timeout and read timeout. A client without a timeout does not pass review.

**Why:** Many clients wait forever by default. When a dependency hangs, each request holds a thread until the pool is exhausted, and then our own service stops answering, even for endpoints that never call that dependency. A timeout turns "hangs forever" into a fast, handled error.

```java
@Bean
RestClient paymentClient(RestClient.Builder builder, PaymentProperties props) {
    var factory = new SimpleClientHttpRequestFactory();
    factory.setConnectTimeout(Duration.ofSeconds(2));
    factory.setReadTimeout(Duration.ofSeconds(5));
    return builder.baseUrl(props.baseUrl()).requestFactory(factory).build();
}
```

```yaml
# OpenFeign: defaults for every client, overridable per client
spring:
  cloud:
    openfeign:
      client:
        config:
          default:
            connectTimeout: 2000
            readTimeout: 5000
```

Choose the read timeout from the dependency's real latency (for example p99 plus a margin), not a round number like 60 seconds. In Go, set `http.Client{Timeout: ...}` (the zero-value client has no timeout); in TypeScript/Hono, pass `signal: AbortSignal.timeout(ms)` to `fetch`.

> **From the field:** Without timeouts, the thread pool locks up. The dependency does not even have to be down; being slow is enough for every thread to end up waiting on it.

## 2. One abstraction per external service

**Rule:** Each external service is accessed through one interface (a Feign client, or a small adapter class over RestClient/WebClient). The rest of the code depends on that interface, never on the raw HTTP client or the provider's SDK.

**Why:** Timeouts, retries, authentication, error mapping and logging are then configured in one place. Switching providers or adding a fake for tests touches one class.

```java
@FeignClient(name = "sms-gateway", url = "${sms.base-url}")
interface SmsGatewayClient {
    @PostMapping("/messages")
    SmsResponse send(@RequestBody SmsRequest request);
}
```

The adapter also maps the provider's errors to our own exceptions, so a provider's error format never leaks into our API responses (our error format is in the [REST API design guide](../api/rest/rest-api-design.md)).

When several providers do the same job (two menu, payment or SMS providers), they share one port and the right adapter is chosen at startup or per request; see [Adapter and Strategy](adapter-and-strategy.md).

## 3. Retry, circuit breaker and fallback

**Rule:** Wrap external calls with Resilience4j: retry with back-off for transient failures, a circuit breaker for dependencies that can go down, and a fallback that says what happens when the call cannot succeed.

**Why:** Network errors and short outages are normal; a retry hides most of them. But retrying a dependency that is down only adds load and latency; the circuit breaker stops calling it for a while (open), lets a few trial calls through (half-open), and closes again when they succeed. The fallback makes the failure behavior a decision instead of an accident.

With the `sms` configuration below, the circuit breaker moves between these states:

```mermaid
stateDiagram-v2
    state "Half-open" as HalfOpen
    [*] --> Closed
    Closed --> Open: failure rate >= 50% over the last 20 calls
    Open --> HalfOpen: after 30s
    HalfOpen --> Closed: the 3 trial calls succeed
    HalfOpen --> Open: trial calls fail
    note right of Open
        calls fail fast and
        fallbackMethod queueForLater runs
    end note
```

```java
@Retry(name = "sms")
@CircuitBreaker(name = "sms", fallbackMethod = "queueForLater")
public void sendOtp(String phone, String text) {
    smsClient.send(new SmsRequest(phone, text));
}

private void queueForLater(String phone, String text, Throwable cause) {
    log.warn("sms gateway unavailable, queued for retry", cause);
    pendingSmsRepo.save(PendingSms.of(phone, text));     // picked up by a scheduled job
}
```

```yaml
resilience4j:
  retry:
    instances:
      sms:
        max-attempts: 3
        wait-duration: 500ms
        enable-exponential-backoff: true
        exponential-backoff-multiplier: 2
  circuitbreaker:
    instances:
      sms:
        sliding-window-size: 20
        failure-rate-threshold: 50
        wait-duration-in-open-state: 30s
        permitted-number-of-calls-in-half-open-state: 3
```

Rules for using them well:

- **Retry only what is safe to repeat.** GET, PUT and DELETE are idempotent; a POST that creates a payment is not, unless the provider supports an idempotency key and you send one (see section 10 of the [REST API design guide](../api/rest/rest-api-design.md)). Retrying a non-idempotent call can charge a customer twice.
- **Do not retry client errors.** A 400 or 422 will fail the same way every time; retry network errors, timeouts, 429 and 5xx only.
- **The fallback must be honest.** Queue for later, return cached data marked as such, or fail with a clear error. A fallback that silently returns "success" hides the outage.
- With the Spring Boot starter, the default aspect order is Retry around CircuitBreaker, so each retry attempt is counted by the circuit breaker.

## 4. No external calls in a loop

**Rule:** Never call an external service (or the database) once per item in a loop. Use the provider's batch/bulk endpoint, or collect the work and send it in chunks.

**Why:** 500 items × 200 ms is 100 seconds, inside one HTTP request or one transaction. It also multiplies the chance of a partial failure and hits the provider's rate limits.

```java
// ❌ one call per recipient
for (Customer c : customers) {
    mailClient.send(c.email(), template);
}

// ✅ one call per chunk, using the provider's bulk endpoint
for (List<Customer> chunk : Lists.partition(customers, 100)) {
    mailClient.sendBulk(chunk.stream().map(Customer::email).toList(), template);
}
```

If the work is large, it should not run inside the request at all: accept it, return 202 and process it in the background (see [async jobs and messaging](async-jobs-and-messaging.md)).

## 5. Files: object storage and pre-signed URLs

**Rule:** Files live in object storage (S3 or an S3-compatible store), not in the database or on the application's disk. For large files, the client uploads and downloads directly with a short-lived pre-signed URL, so the file never passes through the application.

**Why:** Streaming a 500 MB file through the backend holds a thread and a connection for minutes, uses memory and bandwidth, and makes the app the bottleneck. A pre-signed URL lets the storage do what it is built for, while the backend still decides who may upload or download what.

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Backend
    participant S as Object storage
    C->>B: request an upload URL
    B->>B: authorization check, server-chosen key
    B-->>C: UploadTicket (key, pre-signed PUT URL, 10 minutes)
    C->>S: PUT file with the pre-signed URL
    Note over B,S: before use, validate the stored object (size, real type by magic bytes)
    C->>B: request a download
    B->>B: authorization check
    B-->>C: 302 Found to a pre-signed GET URL
    C->>S: GET file
```

```java
public UploadTicket createUploadUrl(UUID ownerId, String contentType) {
    String key = "uploads/" + ownerId + "/" + UUID.randomUUID();   // server-chosen key
    PutObjectPresignRequest request = PutObjectPresignRequest.builder()
            .signatureDuration(Duration.ofMinutes(10))
            .putObjectRequest(b -> b.bucket(bucket).key(key).contentType(contentType))
            .build();
    URL url = presigner.presignPutObject(request).url();
    return new UploadTicket(key, url);
}
```

- The object key is generated by the server; the user's file name is stored as metadata, never used as a path.
- Keep signature lifetimes short (minutes) and issue a URL only after the authorization check.
- For downloads, return a redirect to a pre-signed GET URL; the REST guide uses `302 Found` for this.
- After a direct upload, validate the stored object (size, real type by magic bytes) before it is used. How to validate uploads is in [injection and input](../security/injection-and-input.md).

## 6. One transfer API, no business logic

**Rule:** Upload and download go through one transfer API (one controller/service) that only moves bytes: it authorizes, issues pre-signed URLs or streams, and records file metadata. Business logic (attaching a file to an order, generating a report) lives in the business services that call it with a file id.

**Why:** When every feature has its own upload endpoint, size limits, type checks, storage layout and security rules drift apart, and one of them is always missing a check. A single, logic-free transfer path is easy to secure, test and replace.

For files that must go through the backend and are large, use multipart upload (S3 multipart) or chunked transfer instead of reading the whole file into memory.

```java
// ✅ business code refers to a file by id; it never handles bytes
public void attachInvoice(UUID orderId, UUID fileId) {
    FileMetadata file = fileService.requireOwnedReadyFile(fileId);
    orderRepo.findById(orderId).orElseThrow().attachInvoice(file.id());
}
```

## 7. Always close streams

**Rule:** Every `InputStream`, `OutputStream`, reader, writer and response body is opened in try-with-resources (or the language's equivalent: `defer body.Close()` in Go).

**Why:** An unclosed stream keeps an HTTP connection or file handle open. Under load the connection pool runs dry and new calls wait until they time out, which looks exactly like a slow dependency.

```java
// ✅ the S3 response stream and the output are both closed, even on error
try (ResponseInputStream<GetObjectResponse> in = s3.getObject(b -> b.bucket(bucket).key(key));
     OutputStream out = response.getOutputStream()) {
    in.transferTo(out);
}
```

## 8. Security of outbound calls

Two security topics belong to every external integration, and both are covered in [API vulnerabilities](../security/api-vulnerabilities.md):

- **SSRF:** never call a URL that comes from the user or the database without an allow-list.
- **Unsafe consumption of third-party APIs:** treat their responses as untrusted input (validate, limit size, do not follow redirects blindly).

Upload validation (size limits, magic bytes, path traversal) is in [injection and input](../security/injection-and-input.md). Provider credentials belong in the secret store, not in `application.yml` (see [secrets and configuration](../security/secrets-and-configuration.md)).

## Related

- [REST API design guide](../api/rest/rest-api-design.md): idempotency keys, file downloads, error format.
- [Async jobs and messaging](async-jobs-and-messaging.md): moving long external work out of the request.
- [Observability](observability.md): logging and measuring external calls.
- [Pattern glossary](patterns.md): retry, circuit breaker, bulkhead.
