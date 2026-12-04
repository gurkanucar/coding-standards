# Backend Testleri

[🇬🇧 English](backend-testing.md) | 🇹🇷 Türkçe

Bu doküman backend kodunun nasıl test edildiğini tanımlar: hangi tür testin önce geldiğini, gerçek altyapının (veritabanı, broker, Redis, SMTP) testlerde nasıl kullanıldığını, CI'da neyin çalıştığını ve hangi kritik akışların kendine ait testlere ihtiyaç duyduğunu. Örnekler Spring Boot, JUnit 5 ve Testcontainers kullanır ama yaklaşım her stack için geçerlidir; Testcontainers Go ve Node için de vardır. Burada test edilen akışlar (outbox, idempotent consumer'lar, job'lar) [../backend/async-jobs-and-messaging.tr.md](../backend/async-jobs-and-messaging.tr.md) içinde tasarlanır.

## Hızlı kontrol listesi

- [ ] Önce entegrasyon testleri gelir; unit testler etraflarındaki saf mantığı kapsar.
- [ ] Controller'lar `@WebMvcTest` ile test edilir (HTTP eşlemesi, validation, hata formatı).
- [ ] Veritabanına, Kafka'ya, RabbitMQ'ya ya da Redis'e dokunan testler in-memory bir fake'i değil, Testcontainers'ta gerçeğini kullanır.
- [ ] E-posta Mailpit'e (ya da MailHog'a) karşı test edilir, asla gerçek bir SMTP sunucusuna değil.
- [ ] CI formatter kontrolünü, linter'ı, tüm testleri ve SonarQube'u çalıştırır; herhangi bir hata merge'ü engeller.
- [ ] Outbox atomikliğinin testi vardır: transaction rollback olduğunda ne outbox satırı ne job kalır.
- [ ] Idempotency'nin testi vardır: aynı mesajın iki kez işlenmesi tek sonuç verir.
- [ ] Concurrency'nin testi vardır: aynı kaynağa paralel çağrılar invariant'ı korur.

## Önce entegrasyon testleri

**Kural: varsayılan test entegrasyon testidir; unit test tamamlayıcıdır.** Backend bug'larının çoğu tek bir method'un içinde değildir. Controller ile DTO arasındaki eşlemededir, yanlış satırları dönen bir sorgudadır, bir transaction sınırındadır, eksik bir unique constraint'tedir ya da iki bileşenin konuşma biçimindedir. Her dependency'si mock'lanmış bir unit test bunların hepsinin içinden geçip gider.

| Test türü | Neyi kanıtlar | Ne için |
| --- | --- | --- |
| Entegrasyon (`@SpringBootTest` + Testcontainers) | Gerçek akış çalışıyor: HTTP ya da mesaj girer, veritabanı durumu ve giden mesajlar çıkar | Her use case, her kritik akış |
| Slice (`@WebMvcTest`, `@DataJpaTest`) | Tek bir katman gerçek framework konfigürasyonuyla çalışıyor | Controller'lar, karmaşık sorgular |
| Unit (düz JUnit) | Saf bir fonksiyon doğru sonucu hesaplıyor | Hesaplamalar, durum makineleri, mantık içeren mapper'lar |

Unit testler mantığın saf olduğu ve çok vakası olduğu yerlerde (fiyat hesaplama, yoklama hesabı, bir durum geçiş tablosu) hâlâ faydalıdır; orada hızlı ve nettirler. Yerini tutamadıkları şey, gerçek yolu çalıştıran bir testtir.

## @WebMvcTest ile controller testleri

`@WebMvcTest` sadece web katmanını başlatır: controller'lar, JSON eşlemesi, validation, exception handler'lar ve güvenlik filtreleri. Service'ler mock'lanır. HTTP sözleşmesini test etmenin doğru yeri burasıdır: status kodları, hata formatı ve validation. Hata body'si [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) içinde tanımlanan RFC 9457 problem details'tır.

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

Güvenlik kuralları (hangi rol hangi endpoint'i çağırabilir) da sözleşmenin parçasıdır; onları da burada `@WithMockUser` ya da bir test JWT'si ile test et.

## Testcontainers ile gerçek altyapı

**Kural: veritabanı, broker ya da cache gerektiren testler gerçeğini, bir container'da başlatarak kullanır.** H2, PostgreSQL değildir: PostgreSQL'in reddettiği SQL'i kabul eder, locking davranışı farklıdır ve test edilecek bir `FOR UPDATE SKIP LOCKED` davranışı yoktur. Gömülü bir broker, ack ve yeniden teslimat konusunda gerçek Kafka ya da RabbitMQ gibi davranmaz. Bir fake'e karşı yazılan test, kodun o fake'le çalıştığını kanıtlar.

Spring Boot'un `@ServiceConnection`'ı container'ın host, port ve kimlik bilgilerini uygulamaya otomatik bağlar:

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

Kafka için `apache/kafka` image'ı ile `org.testcontainers.kafka.KafkaContainer` ve aynı `@ServiceConnection` annotation'ını kullan.

Dikkat edilecekler:

- **Production ile aynı ana sürümleri kullan.** PostgreSQL 17 üzerindeki bir test, 13'te çalışan production hakkında pek bir şey söylemez.
- **Gerçek migration'ları çalıştır.** Flyway ya da Liquibase açılışta container üzerinde çalışır; böylece her entegrasyon testi migration'ların uygulandığını da kontrol eder. Kritik unique constraint'lerin ve index'lerin var olduğunu doğrulayan bir test ekle; bkz. [../backend/configuration-and-deployment.tr.md](../backend/configuration-and-deployment.tr.md).
- **Container'ları testler arasında paylaş.** Onları bir base class'ta bir kez (static alan olarak) tanımla; böylece sınıf başına değil, test koşusu başına bir kez başlarlar.
- **Testler arasında veriyi temizle,** örneğin `@BeforeEach` içinde tabloları truncate ederek. Test sırasına güvenme.
- **Asenkron sonuçları Awaitility ile bekle,** asla `Thread.sleep` ile değil.

Hepsi bir araya gelince bir test koşusu şöyle ilerler:

```mermaid
flowchart TD
    S["Test koşusu başlar"] --> C["Container'lar bir kez başlar<br/>(base class'ta static alanlar)"]
    C --> W["@ServiceConnection host, port ve<br/>credential'ları uygulamaya bağlar"]
    W --> M["Flyway / Liquibase migration'ları çalışır"]
    M --> B["@BeforeEach: tablolar truncate edilir"]
    B --> T["Test"]
    T -->|"sonraki test"| B
```

## Mailpit ya da MailHog ile e-posta

Mail gönderen kod lokal bir SMTP yakalayıcıya karşı test edilir. Mailpit (ya da daha eski MailHog) SMTP port'una gelen her maili kabul eder ve bir HTTP API'si üzerinden gösterir; böylece test kime ne gittiğini doğrulayabilir. Dev ve test ortamlarında da SMTP sunucusu odur; hiçbir gerçek kullanıcı test maili almaz.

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

## CI'da kod kalitesi

Her pull request aynı pipeline'ı çalıştırır ve herhangi bir hata merge'ü engeller:

1. **Formatter kontrolü** (örneğin sabit bir Java formatter'ı ile Spotless, Go için `gofmt`, TypeScript için Prettier); repo'da bir `.editorconfig` ile. Biçim asla bir review yorumu olmaz.
2. **Linter** (Checkstyle ya da PMD, `golangci-lint`, ESLint).
3. **Tüm testler,** Testcontainers entegrasyon testleri dahil. CI runner'ında Docker olmalıdır.
4. **SonarQube** analizi, bir quality gate ile (bug'lar, zafiyetler, yeni koddaki coverage, tekrar eden kod).

```yaml
# CI step (Maven)
- run: ./mvnw -B spotless:check verify
- run: ./mvnw -B sonar:sonar -Dsonar.qualitygate.wait=true
  env:
    SONAR_TOKEN: ${{ secrets.SONAR_TOKEN }}
```

## Kritik akışlar için özel testler

> **Sahadan:** Production'da bozulan akışlar, kimsenin bilerek test etmediği akışlardır: transaction rollback olduğu halde kaydedilmiş bir job, bir mesaj yeniden teslim edildiği için iki kez üretilmiş bir rapor, aynı anda gelen iki istekle aşılmış bir kota. Bunların her biri kendine ait, açık bir testi hak eder.

Bu testler gerçek veritabanına (Testcontainers) karşı çalışır. Test sınıfının kendisi `@Transactional` **olmamalıdır**: bir test transaction'ı her şeyi sarar ve sonunda rollback yapar; bu da tam olarak test edilen commit ve rollback davranışını gizler.

### Outbox atomikliği: rollback ne outbox satırı ne job bırakır

Outbox (ya da DB tabanlı bir job enqueue'su) ancak iş değişikliği ile outbox satırı birlikte commit ya da rollback oluyorsa doğrudur. Test, service çağrısından sonra bir rollback'e zorlar ve geride hiçbir şey kalmadığını kontrol eder.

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

Biri outbox yazımını ayrı bir transaction'a (`REQUIRES_NEW`) taşırsa, mesajı doğrudan broker'a publish ederse ya da job'ı transaction dışında enqueue ederse ilk test kırılır. Aynı testi her "kaydet + enqueue" method'u için yaz; örneğin "rapor isteği rollback oldu → üretim job'ı satırı yok".

### Idempotency: aynı mesaj iki kez, tek sonuç

Broker'lar en az bir kez (at-least-once) teslim eder; bu yüzden her consumer tekrara dayanmalıdır. Handler'ı aynı mesajla iki kez çağır ve tek sonuç olduğunu doğrula; sonra mesajı gerçek broker üzerinden iki kez gönder.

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

Aynı kalıp HTTP için de geçerlidir: aynı `Idempotency-Key` ile gelen iki istek tek bir sipariş ve aynı cevabı üretir (REST rehberi, bölüm 10).

### Concurrency: paralel çağrılar invariant'ı korur

Yarış durumları ancak çağrılar gerçekten çakıştığında ortaya çıkar. N thread'i bir latch arkasında başlat ki aynı kaynağa aynı anda vursunlar; sonra tek tek sonuçları değil invariant'ı kontrol et.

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

Bir yarışın bozabileceği her kural için böyle bir test yaz: bir kota ("5 dakikada en fazla 3 rapor"), "her hedef için tek aktif OTP", bir stok düşümü, `FOR UPDATE SKIP LOCKED` ile alınan ve tek bir worker tarafından işlenmesi gereken bir job. Test ara ara kırılıyorsa kodda bir yarış vardır; testi tekrar çalıştırma, kodu düzelt (koşullu update, unique constraint, optimistic ya da pessimistic locking).

## İlgili dokümanlar

- [../backend/async-jobs-and-messaging.tr.md](../backend/async-jobs-and-messaging.tr.md): outbox, idempotent consumer'lar, scheduler'lar ve job locking
- [../backend/persistence-and-queries.tr.md](../backend/persistence-and-queries.tr.md): locking, unique constraint'ler, sorgu performansı
- [../backend/configuration-and-deployment.tr.md](../backend/configuration-and-deployment.tr.md): migration'lar ve constraint kontrolleri
- [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md): controller testlerinin doğruladığı HTTP sözleşmesi
