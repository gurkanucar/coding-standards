# Observability

[🇬🇧 English](observability.md) | 🇹🇷 Türkçe

Bu doküman, bir backend'in ne yaptığını bize nasıl anlattığını kapsar: log'lar, trace id'ler, metrikler, alert'ler, health probe'ları ve kaynakları izleme alışkanlığı. Kısaca: "log, log, log, ama her şeyi değil". Herhangi bir isteği kenardan veritabanına ve mesaj consumer'ına kadar takip etmeye yetecek kadar; log'ların kendisi yük haline gelecek kadar değil. Örnekler Spring Boot ile yazılmıştır (SLF4J/Logback, MDC, Micrometer, Actuator); prensipler Go ve TypeScript servislerinde de geçerlidir. Asla loglanmaması gerekenler (parolalar, token'lar, kişisel veri) [loglama ve izleme](../security/logging-and-monitoring.tr.md) dokümanında, Actuator'ın güvenli şekilde açılması [açık endpoint'ler](../security/exposed-endpoints.tr.md) dokümanında anlatılır; bu doküman onları tekrar etmez.

## Hızlı kontrol listesi

- [ ] Log'lar structured'dır (production'da JSON) ve stdout'a gider.
- [ ] Log seviyeleri aşağıda tanımlandığı gibi kullanılır; production INFO'da, paket bazlı istisnalarla çalışır.
- [ ] Her isteğin MDC'de, her log satırında ve hata cevaplarında bir trace id'si vardır.
- [ ] Trace id async task'lara, scheduled job'lara ve broker mesajlarına taşınır.
- [ ] Her async executor'da MDC'yi içeri kopyalayan ve iş bitince temizleyen bir TaskDecorator vardır.
- [ ] Büyük veri (dosya içeriği, uzun listeler, tam body'ler) asla loglanmaz; boyutu ve id'si loglanır.
- [ ] Gürültülü log'lar seviye ve sampling ile kontrol altındadır.
- [ ] Metrikler Micrometer ile Prometheus/Grafana'ya, hatalar Sentry'ye (ya da benzerine) gider; alert'ler bir insana ulaşır.
- [ ] Liveness ve readiness probe'ları ayrıdır ve liveness dependency'leri kontrol etmez.
- [ ] Yavaş sorgular ve N+1 kalıpları log'larda ya da metriklerde görünür.

## 1. Structured log'lar ve doğru seviyeler

**Kural:** Log'lar stdout'a structured formatta (production'da JSON, lokalde okunabilir metin) yazılır ve seviyeler tutarlı kullanılır.

**Neden:** Structured log'lar kırılgan regex'lerle değil, alan bazında (`traceId`, `userId`, `orderId`) aranıp filtrelenebilir. Tutarlı seviyeler, production'ı INFO'da çalıştırıp yine de önemli olan her şeyi görmeyi mümkün kılar.

| Seviye | Ne için | Örnek |
| --- | --- | --- |
| `ERROR` | Bir şey başarısız oldu ve ilgi gerekiyor; genelde alert | Ödeme sağlayıcısı tüm retry'lardan sonra 5xx döndü |
| `WARN` | Beklenmedik ama ele alındı; tekrarlarsa ilgi gerekebilir | Fallback kullanıldı, retry yapıldı, deprecated endpoint çağrıldı |
| `INFO` | Önemli iş event'leri ve yaşam döngüsü | Sipariş oluşturuldu, job başladı/bitti, uygulama ayağa kalktı |
| `DEBUG` | Geliştirirken ya da teşhis ederken işe yarayan detaylar | Branch kararları, ara değerler |
| `TRACE` | Çok detaylı akış; neredeyse hiç açılmaz | Her döngü adımı, ham protokol detayları |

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

Bir iş event'i bir kez loglanır, anlamını bilen katmanda (genelde service); controller'da ve repository'de tekrar loglanmaz.

## 2. Her istekte bir trace id (MDC)

**Kural:** Gelen her istek bir trace id alır. Trace id kenarda MDC'ye konur, her log satırında görünür, hata cevaplarında client'a döner ve işle birlikte async task'lara ve broker mesajlarına taşınır.

**Neden:** Bu olmadan binlerce log satırından hangisinin kullanıcının başarısız isteğine ait olduğu anlaşılamaz ve o istek, mesajını işleyen consumer'a kadar takip edilemez.

```mermaid
flowchart LR
    REQ["Gelen istek"] --> F["TraceIdFilter<br/>MDC traceId"]
    F --> LOG["her log satırı"]
    F --> RES["X-Request-Id header'ı,<br/>hata cevapları"]
    F --> ASYNC["async task'lar<br/>MdcTaskDecorator"]
    F --> MSG["broker mesaj header'ı"]
    MSG --> CON["consumer onu MDC'ye geri koyar"]
    SCH["Scheduled job"] --> NEW["her çalışmada yeni trace id"]
```

Classpath'te Micrometer Tracing varsa Spring Boot `traceId` ve `spanId`'yi zaten MDC'ye koyar ve HTTP üzerinden taşır. Yoksa küçük bir filter bu işi görür:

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

Trace id broker mesajlarına header olarak taşınır ve consumer'da tekrar MDC'ye konur (bkz. [asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md)). Scheduled job'ların gelen bir isteği yoktur: her çalışmanın başında bir trace id üretilir. Hata cevapları iç detay değil, sadece trace id döner (bkz. [REST API tasarım rehberi](../api/rest/rest-api-design.tr.md)). Request id'lerin güvenlik tarafı [loglama ve izleme](../security/logging-and-monitoring.tr.md) dokümanındadır.

## 3. Async iş: MDC'yi içeri kopyala, iş bitince temizle

**Kural:** `@Async` method'larını ya da gönderilen task'ları çalıştıran her executor, çağıranın MDC'sini task'a kopyalayan ve task bitince temizleyen bir `TaskDecorator` kullanır.

**Neden:** MDC thread-local'dır. Havuzdaki bir thread'de çalışan task boş bir MDC ile başlar; log'ları trace id'yi kaybeder. Daha kötüsü, bir task değer koyup temizlemezse, aynı havuz thread'indeki bir sonraki alakasız task bunları devralır ve log'lar yanlış trace id'yi ya da kullanıcıyı gösterir. Yanlış context, hiç context olmamasından kötüdür.

```mermaid
sequenceDiagram
    participant C as Çağıran thread
    participant D as MdcTaskDecorator
    participant T as Havuz thread'i
    C->>D: decorate(task)
    D->>D: çağıranın MDC'sini kopyala (getCopyOfContextMap)
    D-->>T: sarılmış task
    T->>T: önceki MDC'yi sakla, çağıranın MDC'sini koy
    T->>T: task.run(), log'lar traceId taşır
    T->>T: finally içinde önceki MDC'yi geri koy ya da MDC.clear()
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

Spring Boot, tek bir `TaskDecorator` bean'ini kendi auto-configured executor'ına uygular; kendi oluşturduğunuz executor'larda `setTaskDecorator` açıkça çağrılmalıdır. Security context'in de aynı sorunu vardır ve bu decorator onu çözmez: job'un ihtiyaç duyduğu kullanıcı parametre olarak taşınır (bkz. [asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md)). Go ve TypeScript'te trace id `context.Context` ya da `AsyncLocalStorage` ile taşınır; sızacak bir thread-local yoktur.

> **Sahadan:** Thread pool'da context sızar. Task bitince MDC temizlenmezse, o thread'deki bir sonraki task bambaşka bir isteğin trace id'siyle log basar. Her zaman temizleyin.

## 4. Büyük veriyi loglama

**Kural:** Dosya içerikleri, uzun listeler, tam request/response body'leri ya da büyük nesneler asla loglanmaz. Bunların yerine id'ler, sayılar ve boyutlar loglanır.

**Neden:** Yoğun bir endpoint'te 5 MB'lık payload içeren tek bir log satırı sistemi boğar: disk, log platformuna giden ağ, log platformunun maliyeti ve loglama thread'inin kendisi. Ayrıca işe yarayan satırları bulmayı imkansız hale getirir.

```java
// ❌ the whole list (and maybe personal data) in one line
log.info("imported customers: {}", customers);

// ✅ what happened, how much, and how to find it
log.info("customer import finished importId={} count={} failed={}", importId, customers.size(), failed);
```

Tam body'ler genellikle secret ve kişisel veri de içerir; bkz. [loglama ve izleme](../security/logging-and-monitoring.tr.md).

> **Sahadan:** Log, log, log, ama her şeyi değil. Büyük veriyi (dosya içeriği, uzun liste) loglarsanız sistemi boğarsınız. Emin değilseniz id'yi ve boyutu loglayın.

## 5. Log hacmini kontrol altında tut

**Kural:** Log şişmesi seviye ve sampling ile önlenir. Production INFO'da çalışır; DEBUG global değil, geçici ve paket bazlı açılır.

**Neden:** Log hacmi trafikle birlikte büyür. Sıcak bir endpoint'in her isteğinde basılan bir WARN ya da bir incident'tan sonra açık unutulan DEBUG, servisin kendisinden pahalıya patlayabilir ve gerçek sorunları gizler.

- Sıkı döngülerin içinde loglama yapılmaz; döngüden sonra bir özet loglanır.
- Tekrarlanan, beklenen olaylar için (retry yapan bir client, bilinen bir validation hatası) her seferini değil, bir örneklemi ya da periyodik bir sayıyı loglayın; çoğu zaman bir metrik sayacı daha doğru araçtır.
- Production'da tüm trace'leri kaydetmek yerine örnekleyin:

```yaml
management:
  tracing:
    sampling:
      probability: 0.1   # 10% of requests are traced; logs still carry the trace id
```

## 6. Metrikler, hata takibi ve alert'ler

**Kural:** Metrikler Micrometer ile Prometheus'a aktarılır ve Grafana'da gösterilir; production'daki yakalanmamış hatalar bir hata takip aracına (Sentry ya da benzeri) gönderilir; bir insana ulaşan alert'ler tanımlanır.

**Neden:** Log'lar tek bir isteğe ne olduğunu söyler; metrikler sistemin genel olarak nasıl olduğunu (oranlar, gecikmeler, doygunluk) söyler ve alert'ler bunların üzerine kurulur. Alert yoksa dashboard'a ancak bir kullanıcı şikayet ettikten sonra bakılır.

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

Bozulduğunda canı yakan şeyler ölçülür: endpoint başına istek oranı, hata oranı ve gecikme (Spring Boot `http.server.requests`'i hazır verir), dış çağrı gecikmesi ve hataları, queue/outbox birikimi, job süresi ve hataları, connection pool kullanımı. Güvenlik açısından hangi alert'lerin zorunlu olduğu (auth hataları, rate-limit aşımları, 5xx artışları) [loglama ve izleme](../security/logging-and-monitoring.tr.md) dokümanındadır.

## 7. Liveness ve readiness

**Kural:** Ayrı liveness ve readiness probe'ları açılır. Liveness "süreç takıldı mı, yeniden başlatılmalı mı?" sorusunu, readiness "şu an trafik alabilir mi?" sorusunu cevaplar. Liveness dış dependency'leri kontrol etmez.

**Neden:** Liveness veritabanını içerirse, kısa bir veritabanı kesintisi orchestrator'ın bütün instance'ları aynı anda yeniden başlatmasına yol açar; bu hiçbir şeyi düzeltmez ve üstüne bir başlangıç fırtınası ekler. Dependency'lerin doğru yeri readiness'tır: veritabanına ulaşamayan bir instance, ulaşana kadar load balancer'dan çıkarılır. Readiness ayrıca başlangıçta ve graceful shutdown sırasında "hazır değil" bildirir.

```mermaid
flowchart LR
    O["Orchestrator"] -->|"/actuator/health/liveness"| L{"süreç takıldı mı?<br/>dış dependency yok"}
    L -->|evet| RS["instance'ı yeniden başlat"]
    O -->|"/actuator/health/readiness"| RD{"readinessState + db OK mi?"}
    RD -->|"hayır: başlangıç, shutdown, DB'ye ulaşılamıyor"| OUT["load balancer'dan çıkar"]
    RD -->|evet| IN["trafik gönder"]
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

Sadece gerekenler açılır ve Actuator public yüzeyden uzak tutulur; nasıl yapılacağı [açık endpoint'ler](../security/exposed-endpoints.tr.md) dokümanında anlatılır.

## 8. CPU ve belleği izle

**Kural:** Servisin ve çalıştığı makinenin ne kadar CPU ve bellek kullandığı hem dashboard'larda hem de teşhis sırasında doğrudan makine üzerinde bilinir.

**Neden:** "API yavaş" şikayetlerinin çoğu bir makine sorunudur: bellek baskısı, limitine dayanmış bir container, CPU'yu yiyen başka bir süreç. Önce makineye bakmak, saatlerce kod okumaktan kurtarır.

- Makinede: `htop`, `btop` ya da `glances`; container'lar için `docker stats`.
- Metriklerde: JVM heap ve GC, süreç CPU'su, thread sayıları ve container'ın bellek limiti ile kullanımı yan yana (Micrometer JVM ve süreç metriklerini varsayılan olarak aktarır).

## 9. N+1 ve ağır sorguları log'dan yakala

**Kural:** Yavaş ve tekrarlanan sorgular görünür hale getirilir: geliştirmede sorgu loglama ve istatistikler, production'da slow-query loglama.

**Neden:** N+1 sorgular ve eksik index'ler code review'da ve on satırlık testlerde görünmez; istek başına çok sayıda aynı sorgu ya da birkaç çok yavaş sorgu olarak ortaya çıkarlar. Açarsanız log'lar ikisini de gösterir.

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

Production'da veritabanının kendi araçları tercih edilir: yavaş sorgular için PostgreSQL `log_min_duration_statement`, en pahalı ve en sık sorgular için `pg_stat_statements`. Bunlar servis hangi dilde yazılmış olursa olsun çalışır. Bulunan sorunların nasıl düzeltileceği (fetch join, `@EntityGraph`, projection) [persistence ve sorgular](persistence-and-queries.tr.md) dokümanındadır.

## İlgili dokümanlar

- [Loglama ve izleme](../security/logging-and-monitoring.tr.md): asla loglanmaması gerekenler, audit log'lar, güvenlik alert'leri.
- [Açık endpoint'ler](../security/exposed-endpoints.tr.md): Actuator'ın açılması ve korunması.
- [Asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md): mesajlarda trace id, job'larda auth context.
- [Persistence ve sorgular](persistence-and-queries.tr.md): N+1 ve yavaş sorguların düzeltilmesi.
- [Konfigürasyon ve deployment](configuration-and-deployment.tr.md): deploy sırasında graceful shutdown ve probe'lar.
