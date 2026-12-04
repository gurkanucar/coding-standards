# Backend Testing

🇬🇧 English | [🇹🇷 Türkçe](backend-testing.tr.md)

This doc defines how backend code is tested: which kind of test comes first, how real infrastructure (database, broker, Redis, SMTP) is used in tests, what runs in CI, and which critical flows need their own dedicated tests. The examples use Spring Boot, JUnit 5 and Testcontainers, but the approach applies to any stack; Testcontainers also exists for Go and Node. The flows tested here (outbox, idempotent consumers, jobs) are designed in [../backend/async-jobs-and-messaging.md](../backend/async-jobs-and-messaging.md).

## Quick checklist

- [ ] Integration tests come first; unit tests cover pure logic around them.
- [ ] Controllers are tested with `@WebMvcTest` (HTTP mapping, validation, error format).
- [ ] Tests that touch the database, Kafka, RabbitMQ or Redis use the real thing in Testcontainers, not an in-memory substitute.
- [ ] E-mail is tested against Mailpit (or MailHog), never a real SMTP server.
- [ ] CI runs the formatter check, the linter, all tests and SonarQube; any failure blocks the merge.
- [ ] Outbox atomicity has a test: when the transaction rolls back, no outbox row and no job exist.
- [ ] Idempotency has a test: the same message processed twice gives one result.
- [ ] Concurrency has a test: parallel calls on the same resource keep the invariant.

## Integration tests first

**Rule: an integration test is the default; a unit test is the complement.** Most backend bugs are not in a single method. They are in the mapping between the controller and the DTO, in a query that returns the wrong rows, in a transaction boundary, in a unique constraint that is missing, or in how two components talk. A unit test with every dependency mocked passes through all of these.

| Test type | What it proves | Use for |
| --- | --- | --- |
| Integration (`@SpringBootTest` + Testcontainers) | The real flow works: HTTP or message in, database state and outgoing messages out | Every use case, every critical flow |
| Slice (`@WebMvcTest`, `@DataJpaTest`) | One layer works with its real framework configuration | Controllers, complex queries |
| Unit (plain JUnit) | A pure function computes the right result | Calculations, state machines, mappers with logic |

Unit tests are still useful where the logic is pure and has many cases (price calculation, attendance math, a state transition table). They are fast and precise there. What they do not replace is a test that runs the real path.

## Controller tests with @WebMvcTest

`@WebMvcTest` starts only the web layer: controllers, JSON mapping, validation, exception handlers and security filters. Services are mocked. It is the right place to test the HTTP contract: status codes, the error format and validation. The error body is RFC 9457 problem details as defined in [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md).

```java
@WebMvcTest(ReportController.class)
class ReportControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean ReportService reportService;

    @Test
    void returns202WithLocationWhenReportIsAccepted() throws Exception {
        UUID id = UUID.randomUUID();
        given(reportService.requestReport(any(), any())).willReturn(id);

        mvc.perform(post("/reports")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "type": "ATTENDANCE", "from": "2026-11-01", "to": "2026-11-30" }
                                """))
                .andExpect(status().isAccepted())
                .andExpect(header().string("Location", "/reports/" + id));
    }

    @Test
    void returns422ProblemDetailsWhenRangeIsInvalid() throws Exception {
        mvc.perform(post("/reports")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "type": "ATTENDANCE", "from": "2026-11-30", "to": "2026-11-01" }
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }
}
```

Security rules (which role can call which endpoint) are part of the contract too; test them here with `@WithMockUser` or a test JWT.

## Real infrastructure with Testcontainers

**Rule: tests that need a database, broker or cache use the real one, started in a container.** H2 is not PostgreSQL: it accepts SQL that PostgreSQL rejects, has different locking, and has no `FOR UPDATE SKIP LOCKED` behaviour to test. An embedded broker does not behave like the real Kafka or RabbitMQ on acks and redelivery. A test against a substitute proves that the code works with the substitute.

Spring Boot's `@ServiceConnection` wires the container's host, port and credentials into the app automatically:

```java
@SpringBootTest
@Testcontainers
abstract class IntegrationTest {

    @Container @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:17-alpine");

    @Container @ServiceConnection
    static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4-management-alpine");

    @Container @ServiceConnection(name = "redis")
    static GenericContainer<?> redis =
            new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);
}
```

For Kafka, use `org.testcontainers.kafka.KafkaContainer` with the `apache/kafka` image and the same `@ServiceConnection` annotation.

Points to watch:

- **Use the same major versions as production.** A test on PostgreSQL 17 says little about production on 13.
- **Run the real migrations.** Flyway or Liquibase runs on the container at startup, so every integration test also checks that the migrations apply. Add a test that asserts the critical unique constraints and indexes exist; see [../backend/configuration-and-deployment.md](../backend/configuration-and-deployment.md).
- **Share containers across tests.** Declare them once in a base class (static fields), so they start once per test run, not once per class.
- **Clean data between tests,** for example by truncating tables in `@BeforeEach`. Do not rely on test order.
- **Wait for async results with Awaitility,** never with `Thread.sleep`.

Put together, a test run goes like this:

```mermaid
flowchart TD
    S["Test run starts"] --> C["Containers start once<br/>(static fields in the base class)"]
    C --> W["@ServiceConnection wires host, port<br/>and credentials into the app"]
    W --> M["Flyway / Liquibase migrations run"]
    M --> B["@BeforeEach: truncate tables"]
    B --> T["Test"]
    T -->|"next test"| B
```

## E-mail with Mailpit or MailHog

Mail-sending code is tested against a local SMTP catcher. Mailpit (or the older MailHog) accepts any mail on its SMTP port and exposes it through an HTTP API, so the test can assert who got what. It is also the SMTP server in dev and test environments, so no real user ever receives a test mail.

```java
@Container
static GenericContainer<?> mailpit = new GenericContainer<>("axllent/mailpit:latest")
        .withExposedPorts(1025, 8025);   // 1025 = SMTP, 8025 = HTTP API and UI

@DynamicPropertySource
static void mailProps(DynamicPropertyRegistry r) {
    r.add("spring.mail.host", mailpit::getHost);
    r.add("spring.mail.port", () -> mailpit.getMappedPort(1025));
}

@Test
void sendsReportReadyMail() {
    reportService.markReady(reportId);

    String api = "http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025);
    await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
        String json = RestClient.create(api).get().uri("/api/v1/messages")
                .retrieve().body(String.class);
        assertThat(json).contains("user@example.com").contains("Your report is ready");
    });
}
```

## Code quality in CI

Every pull request runs the same pipeline, and any failure blocks the merge:

1. **Formatter check** (for example Spotless with a fixed Java formatter, `gofmt` for Go, Prettier for TypeScript), with an `.editorconfig` in the repo. Formatting is never a review comment.
2. **Linter** (Checkstyle or PMD, `golangci-lint`, ESLint).
3. **All tests,** including the Testcontainers integration tests. The CI runner needs Docker.
4. **SonarQube** analysis with a quality gate (bugs, vulnerabilities, coverage on new code, duplication).

```yaml
# CI step (Maven)
- run: ./mvnw -B spotless:check verify
- run: ./mvnw -B sonar:sonar -Dsonar.qualitygate.wait=true
  env:
    SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
```

## Dedicated tests for critical flows

> **From the field:** The flows that break in production are the ones nobody tested on purpose: a job that was saved even though the transaction rolled back, a report generated twice because a message was redelivered, a quota bypassed by two requests at the same moment. Each of these gets its own explicit test.

These tests run against the real database (Testcontainers). The test class itself must **not** be `@Transactional`: a test transaction wraps everything and rolls back at the end, which hides exactly the commit and rollback behaviour being tested.

### Outbox atomicity: rollback leaves no outbox row and no job

The outbox (or a DB-backed job enqueue) is only correct if the business change and the outbox row commit or roll back together. The test forces a rollback after the service call and checks that nothing was left behind.

```java
class CloseLessonOutboxTest extends IntegrationTest {

    @Autowired LessonService lessonService;
    @Autowired LessonRepository lessonRepo;
    @Autowired OutboxRepository outboxRepo;
    @Autowired TransactionTemplate tx;

    @Test
    void rollbackLeavesNoOutboxRow() {
        UUID lessonId = lessonRepo.save(Lesson.open()).getId();

        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            lessonService.closeLesson(lessonId);
            throw new IllegalStateException("simulated failure after closeLesson");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(outboxRepo.count()).isZero();
        assertThat(lessonRepo.findById(lessonId).orElseThrow().getStatus())
                .isEqualTo(LessonStatus.OPEN);
    }

    @Test
    void commitWritesLessonAndOutboxTogether() {
        UUID lessonId = lessonRepo.save(Lesson.open()).getId();

        lessonService.closeLesson(lessonId);

        assertThat(outboxRepo.findAll())
                .singleElement()
                .extracting(OutboxMessage::getType).isEqualTo("LessonClosed");
    }
}
```

The first test fails if someone moves the outbox write into a separate transaction (`REQUIRES_NEW`), publishes directly to the broker, or enqueues a job outside the transaction. Write the same test for every "save + enqueue" method, for example "report request rolled back → no generation job row".

### Idempotency: the same message twice gives one result

Brokers deliver at least once, so every consumer must survive a duplicate. Call the handler twice with the same message and assert one result; then send it twice through the real broker.

```java
@Test
void sameEventTwiceCreatesOneReport() {
    var event = new LessonClosedEvent(lessonId, Instant.parse("2026-11-20T09:30:00Z"));

    consumer.handle(event);
    consumer.handle(event);

    assertThat(reportRepo.countByLessonId(lessonId)).isEqualTo(1);
}

@Test
void duplicateDeliveryThroughBrokerCreatesOneReport() {
    String payload = writeJson(new LessonClosedEvent(lessonId, Instant.now()));
    rabbitTemplate.convertAndSend("lesson.exchange", "lesson.closed", payload);
    rabbitTemplate.convertAndSend("lesson.exchange", "lesson.closed", payload);

    await().atMost(Duration.ofSeconds(10))
           .untilAsserted(() -> assertThat(reportRepo.countByLessonId(lessonId)).isEqualTo(1));
    // give a late duplicate a chance to break the invariant
    await().during(Duration.ofSeconds(2))
           .untilAsserted(() -> assertThat(reportRepo.countByLessonId(lessonId)).isEqualTo(1));
}
```

The same pattern applies to HTTP: two requests with the same `Idempotency-Key` produce one order and the same response (REST guide, section 10).

### Concurrency: parallel calls keep the invariant

Races only appear when calls really overlap. Start N threads behind a latch so they hit the same resource at the same moment, then check the invariant, not the individual results.

```java
@Test
void concurrentCloseCreatesOneOutboxRow() throws Exception {
    UUID lessonId = lessonRepo.save(Lesson.open()).getId();
    int threads = 8;
    var start = new CountDownLatch(1);
    var pool = Executors.newFixedThreadPool(threads);

    List<Future<?>> results = new ArrayList<>();
    for (int i = 0; i < threads; i++) {
        results.add(pool.submit(() -> {
            start.await();
            lessonService.closeLesson(lessonId);
            return null;
        }));
    }
    start.countDown();
    for (Future<?> f : results) {
        try { f.get(10, TimeUnit.SECONDS); } catch (ExecutionException ignored) { }
    }
    pool.shutdown();

    assertThat(outboxRepo.countByAggregateId(lessonId)).isEqualTo(1);
}
```

Write a test like this for every rule that a race can break: a quota ("at most 3 reports in 5 minutes"), "one active OTP per destination", a stock decrement, a job claimed by `FOR UPDATE SKIP LOCKED` that must be processed by only one worker. If the test is flaky, the code has a race; do not retry the test, fix the code (a conditional update, a unique constraint, optimistic or pessimistic locking).

## Related

- [../backend/async-jobs-and-messaging.md](../backend/async-jobs-and-messaging.md): outbox, idempotent consumers, schedulers and job locking
- [../backend/persistence-and-queries.md](../backend/persistence-and-queries.md): locking, unique constraints, query performance
- [../backend/configuration-and-deployment.md](../backend/configuration-and-deployment.md): migrations and constraint checks
- [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md): the HTTP contract that controller tests verify
