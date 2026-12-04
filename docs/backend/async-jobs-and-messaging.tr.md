# Asenkron İşler, Scheduler ve Mesajlaşma

[🇬🇧 English](async-jobs-and-messaging.md) | 🇹🇷 Türkçe

Bu doküman bir HTTP isteğinin içinde bitmeyen işleri kapsar: arka plan job'ları, scheduled job'lar ve sistemin parçaları arasındaki mesajlar. Kurallar gerçek projelerden çıkmıştır ve Spring Boot (JobRunr, ShedLock, Spring Kafka, Spring AMQP) için yazılmıştır, ama prensipler geneldir: outbox, idempotent consumer ve `FOR UPDATE SKIP LOCKED` queue'su Go veya TypeScript'te de aynı şekilde çalışır. Asenkron işin API tarafı (202, durum endpoint'i, job durumları) [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nin 11. bölümünde tanımlıdır ve burada tekrarlanmaz. Broker kullanılıp kullanılmayacağı ve hangisinin seçileceği [Mesajlaşma](../architecture/technology-selection/messaging.tr.md) ve [Polling mi Event mi](../architecture/technology-selection/polling-vs-events.tr.md) dokümanlarında belirlenir. Burada adı geçen pattern'ler [Pattern Sözlüğü](patterns.tr.md)'nde özetlenmiştir.

## Hızlı kontrol listesi

- [ ] Uzun süren iş 202 döner ve arka planda çalışır; HTTP thread'i onu beklemez.
- [ ] Broker ancak bir scheduler veya DB tabanlı job sistemi yetmediğinde eklenir.
- [ ] Scheduled method'lar çok instance'ta güvenlidir (ShedLock, queue'lar için `SKIP LOCKED`).
- [ ] DB yazma + mesaj yayını aynı transaction'da, outbox üzerinden yapılır.
- [ ] Her consumer idempotent'tir: aynı mesaj iki kez gelirse tek sonuç çıkar.
- [ ] Kafka consumer'ları manuel ack kullanır (`enable-auto-commit: false`, `ack-mode: manual_immediate`).
- [ ] Trace id mesajın içinde taşınır (header / baggage).
- [ ] Job'lar kullanıcıyı parametre olarak alır; worker thread'inde hiçbir kod security context'i okumaz.
- [ ] Tekrarlanan "üret" istekleri (rapor, export) dedup edilir veya rate limit'e tabi tutulur.
- [ ] **Bir consumer'ın çağırdığı her method, internal ve sadece admin'e açık bir API ile de tetiklenebilir.**

## 1. Uzun süren iş asenkrondur

Birkaç saniyeden uzun sürebilecek her iş (rapor üretimi, bulk import, yavaş bir dış servisi çağırmak) queue'ya alınır ve istek bir durum endpoint'i ile birlikte `202 Accepted` döner. HTTP thread'ini bekletmek, iş boyunca bir thread'i ve bir DB connection'ını kilitler, proxy'de timeout'a düşer ve istemciyi retry'a iter; bu da aynı işi ikinci kez başlatır. Cevap yapısı, job durumları ve `Retry-After`, [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nin 11. bölümündedir. Aşağıdaki Case B (bölüm 12) eksiksiz bir örnektir.

Ağır iş, DB transaction'ının **dışında** çalışır. Bir PDF render edilirken açık kalan transaction, havuzdan aldığı connection'ı dakikalarca tutar; bu tür birkaç job havuzu tüketir ve uygulamanın tamamı cevap veremez hale gelir.

## 2. Broker şart değildir

Producer ve consumer aynı uygulamadaysa, bir scheduler veya DB tabanlı bir job sistemi (JobRunr ya da status kolonlu bir tablo + poller) çoğu zaman yeter. "Kafka yerine scheduler" bir taviz değil, gerçek bir seçenektir: veritabanı zaten vardır, yedeklenir ve izlenir; job da iş verisiyle aynı transaction'da yazılır.

Broker'ı ancak sadece broker'ın verebileceği şey gerektiğinde ekle: birden fazla servise routing, servisler arası rakip consumer'lar, fan-out, replay. Kademeler (broker yok → RabbitMQ → Kafka) ve bir kademeden diğerine geçme sinyalleri [Mesajlaşma](../architecture/technology-selection/messaging.tr.md)'dadır; ne zaman polling, ne zaman event kullanılacağı [Polling mi Event mi](../architecture/technology-selection/polling-vs-events.tr.md)'dedir.

## 3. Çok instance'ta scheduler

Düz bir `@Scheduled` method **her** instance'ta çalışır. Üç pod varsa gece job'ı üç kez çalışır. Aracı ne istediğine göre seç:

- **ShedLock (`@SchedulerLock`)**: method'u aynı anda tek bir instance çalıştırır. "Tek iş, bir kez" için doğrudur: outbox relay, "saati geleni tara", temizlik job'ları.
- **`FOR UPDATE SKIP LOCKED`**: her instance çalışır ve her biri farklı satırları alır. Bir job queue'sunu paralel boşaltmak için doğrudur.
- **DB tabanlı job sistemi (JobRunr)**: ikisini de içeride yapar, üstüne retry ve dashboard ekler.

Tam karşılaştırma ve kod Case C (bölüm 13)'dedir.

## 4. DB yazma + mesaj yayını: outbox

Bir işlem hem DB'ye yazıp hem mesaj publish ediyorsa, bu ikisi doğrudan atomik yapılamaz (dual write): commit başarılı olup publish patlayabilir ya da sonradan rollback olan bir transaction için mesaj gitmiş olabilir. Mesajı iş verisiyle **aynı transaction'da** bir `outbox` tablosuna yaz; bir relay tabloyu okuyup publish eder. Mesaj en az bir kez gider ve sadece iş verisi commit olduysa gider. Tam akış için Case A (bölüm 11), relay kodu için Case C (bölüm 13)'e bak.

```mermaid
sequenceDiagram
    participant S as Service
    participant DB as Veritabanı
    participant R as Relay
    participant B as Broker
    S->>DB: transaction başlat
    S->>DB: iş verisini yaz
    S->>DB: outbox'a satır ekle
    S->>DB: COMMIT (ikisi birlikte ya da hiçbiri)
    loop poll
        R->>DB: publish edilmemiş outbox satırlarını oku
        R->>B: mesajı publish et
        R->>DB: satırı publish edildi olarak işaretle
    end
    Note over R,B: en az bir kez ve sadece commit olan veri için
```

Aynı fikir broker olmadan da geçerlidir: JobRunr job'ını iş transaction'ının içinde enqueue etmek "outbox tarzı"dır (Case B).

## 5. Idempotent consumer

Broker'lar ve relay'ler **en az bir kez** (at-least-once) teslim eder. İşi yapıp ack'lemeden önce çöken bir consumer aynı mesajı tekrar alır. Her consumer ikinci teslimatı zararsız hale getirmelidir:

- sonucun natural key'inde UNIQUE constraint (`reports.lesson_id UNIQUE`) + işten önce varlık kontrolü; ya da
- mesaj id'si ile tutulan bir inbox / "işlenen mesajlar" tablosu ([REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md), bölüm 11).

Temel kural: aynı mesaj iki kez işlenirse tam olarak bir sonuç çıkar. Bunu ayrıca test et (bkz. [Backend Testleri](../testing/backend-testing.tr.md)).

## 6. Kafka consumer ayarları

Manuel ack kullan. Auto-commit'te offset'ler bir timer ile, kodun bitip bitmediğinden bağımsız olarak commit edilir: commit'ten sonra gelen bir çökme mesajı kaybettirir.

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

- **`earliest` mi `latest` mi:** Yeni bir consumer group topic'te zaten olanı işlemeliyse `earliest`; sadece yeni mesajlar önemliyse `latest`. Bu ayar sadece group'un henüz commit edilmiş offset'i yoksa devreye girer.
- **Uzun işlem:** Timeout'ları, yavaş bir mesaj consumer'ı group'tan attırmayacak şekilde ayarla. Atılan consumer rebalance tetikler, mesaj yeniden teslim edilir ve iş tekrar çalışır. Gerçekten uzun işlerde işi consumer içinde asenkron bir job'a devret ve ack'i ancak job güvenle kaydedildikten sonra (örneğin bir job tablosuna yazıldıktan sonra) ver, öncesinde değil.

> **Sahadan:** Önemli olan ikili, manuel ack + idempotency'dir. Idempotency olmadan manuel ack her rebalance'ta çift iş üretir; manuel ack olmadan idempotency ise çökmede yine mesaj kaybettirir.

## 7. Trace id mesajla birlikte taşınır

Publish çağrısında biten bir trace, consumer'ı debug etmek için işe yaramaz. Trace id'yi mesaj header'larına koy (Micrometer Tracing baggage ya da açık bir header) ve consumer'da loglama bağlamına (MDC) geri yükle. Thread pool'daki job'lar için de aynısı geçerlidir: MDC'yi bir `TaskDecorator` ile kopyala ve görev bitince temizle. Ayrıntılar [Observability](observability.tr.md)'dedir.

## 8. Job'larda authentication context yoktur

Scheduled ve asenkron iş, gelen bir istek olmayan bir thread'de çalışır; dolayısıyla security context yoktur. "Şu anki kullanıcı"yı bir `ThreadLocal`'dan (Spring'in `SecurityContextHolder`'ı) okuyan kod `null` alır, daha kötüsü, aynı pool thread'inde önceki görevden kalan bir kullanıcıyı alır. Job'ın adına çalıştığı kullanıcıyı **parametre** olarak geçir. Hiçbir kullanıcının başlatmadığı işler için giriş noktasında bilinçli olarak bir system actor kur; böylece audit kolonları ve yetki kontrolleri açık olur.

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

Token ve session kuralları [Authentication ve Session](../security/authentication-and-sessions.tr.md)'dadır.

## 9. Tekrarlanan üretim istekleri

"Rapor üret"e beş kez tıklayan kullanıcı beş ağır job başlatır. Pahalı bir üretimi tetikleyen istekler dedup edilmeli (aynı girdi için bekleyen bir `PENDING` job varsa yenisi yerine o döner) ya da iş kuralı olarak rate limit'e tabi tutulmalıdır. Sayımı DB'den, henüz bekleyen job'lar dahil yap; böylece limit asenkron pencerede baypas edilemez. Tam pattern Case B (bölüm 12)'dedir.

## 10. Her consumer method'unun bir API'si olur

**Bu zorunludur.** Kafka, RabbitMQ veya job consumer'ının çağırdığı her method bir HTTP endpoint'i üzerinden de çağrılabilmelidir. Bu olmazsa işi yeniden çalıştırmanın tek yolu production broker'ına fake mesaj basmaktır.

Buna mutlaka ihtiyacın olacak: bir mesaj DLQ'ya düştü ve düzeltmeden sonra tekrar oynatılması gerekiyor; dış servis çöktü ve tek bir raporun yeniden üretilmesi gerekiyor; broker çöktü ve iş bekleyemiyor; mantığı lokalde broker olmadan test etmek istiyorsun. Consumer ince bir adaptör olarak kalır (parse et, devret, ack'le) ve endpoint **aynı** service method'unu çağırır; böylece iki yol aynı idempotency'yi paylaşır.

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

Bu endpoint'ler **internal ve sadece admin'e açıktır**: asla public API'de olmaz, asla authentication ve özel bir rol olmadan açılmaz, asla public OpenAPI spec'inde yer almaz. [Dışarıya Açık Debug ve Yönetim Endpoint'leri](../security/exposed-endpoints.tr.md)'nde anlatıldığı gibi internal bir port'a ya da ağ sınırının arkasına koy.

> **Sahadan:** Bu endpoint'i atlayan her proje, onu bir incident'ın ortasında, baskı altında yazmak zorunda kaldı. Consumer'la birlikte yaz.

## 11. Case A: outbox + RabbitMQ + JobRunr (yoklama → rapor → dış servis)

**Problem:** Bir ders kapandığında (hoca tarafından veya scheduler ile) güvenilir biçimde rapor üretilmeli ve dış servise gönderilmelidir. DB yazma ile event yayını atomik olmalıdır.

```mermaid
flowchart TD
  A["Öğretmen / Scheduler"] --> B["closeLesson() @Transactional"]
  B --> C["DB: lesson + outbox<br/>(TEK transaction)"]
  C --> D["Relay (poll)"]
  D --> E["RabbitMQ (+DLQ)"]
  E --> F[Consumer]
  F --> G["ReportService<br/>(kayıtlı − gelen = devamsız)"]
  G --> H[rapor]
  H --> I["dış servis çağrısı<br/>(idempotency key + retry)"]
```

**Kilit kararlar:**

- **Outbox:** Ders durum değişikliği ve `LessonClosed` event'i aynı `@Transactional` içinde yazılır. Dual-write problemi böylece çözülür.
- **İnce event:** Event sadece `lessonId` taşır. Consumer veriyi DB'den okur; böylece yayın anındaki bir kopyayla değil, her zaman güncel durumla çalışır.
- **Idempotency:** `reports.lesson_id` UNIQUE'tir ve consumer önce `existsByLessonId` kontrol eder. Mesaj iki kez gelse bile çift rapor oluşmaz.
- **Manuel ack:** İş bitmeden mesaj ack'lenmez. Consumer çökerse mesaj geri gelir.
- **Dış çağrı:** Idempotency key ile gönderilir ve retry edilir; timeout sonrası yapılan retry karşı tarafta ikinci bir kayıt oluşturmaz (bkz. [Dış Servisler ve Dosyalar](external-services-and-files.tr.md)).

```java
@Transactional
public void closeLesson(UUID lessonId) {
    if (lessonRepo.closeIfOpen(lessonId) == 0) return;        // idempotent (OPEN->CLOSED)
    outboxRepo.save(OutboxMessage.of(lessonId, "LessonClosed",
                    writeJson(new LessonClosedEvent(lessonId, Instant.now()))));
    // lesson + outbox are committed together
}
```

`closeIfOpen` koşullu bir update'tir (`UPDATE lessons SET status = 'CLOSED' WHERE id = ? AND status = 'OPEN'`): çift tıklamadan ya da scheduler'dan gelen ikinci kapatma sıfır satır değiştirir ve hiçbir şey publish etmez.

## 12. Case B: asenkron rapor + e-posta (queue'suz, JobRunr)

**Problem:** Rapor üretimi ağırdır, HTTP isteği beklememelidir. İş kuralı: kullanıcı 5 dakikada en fazla 3 rapor isteyebilir. Broker yoktur (consumer aynı uygulamadadır), JobRunr'ın DB queue'su yeter.

```mermaid
flowchart TD
  A["POST /reports"] --> B["rate limit (sliding window)"]
  B --> C["Report(PENDING)"]
  C --> D["generate() ENQUEUE"]
  D --> E["202 Accepted"]
  D -. "arka planda" .-> F["generate(): PENDING → PROCESSING olarak claim et"]
  F --> G["ağır hesaplama (tx dışında)"]
  G --> H[READY]
  H --> I["sendEmail() ENQUEUE"]
  I -. "arka planda" .-> J["SMTP (retry)"]
  J --> K[emailedAt]
  P["GET /reports/{id}"] -. "status polling" .-> C
```

**Kilit kararlar:**

- **Rate limit service'tedir ve DB'den sayılır.** Bu bir iş kuralıdır; kalıcı ve çok instance'ta doğru olmalıdır. In-memory bir limiter ikisini de sağlamaz.
- **`PENDING` raporlar da sayılır**; böylece önceki job'lar hâlâ çalışırken limit baypas edilemez.
- **Enqueue aynı transaction'dadır:** Rapor satırı commit olduysa "üret" job'ı kesinlikle queue'dadır (outbox tarzı).
- **Ağır iş transaction'ın dışındadır**; connection pool kilitlenmez.
- **Üretim ve e-posta ayrı job'lardır:** Mail retry'ı ağır üretimi tekrarlamaz.
- **TOCTOU:** İki paralel istek sayımı birlikte geçebilir. Kota sert olmak zorundaysa kullanıcı bazında pessimistic lock ile sırala (örneğin saymadan önce kullanıcı satırını lock'la).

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

429 cevabı, [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nin 13. bölümündeki gibi `Retry-After` ile birlikte bir problem details body'sidir. Altyapıyı koruyan rate limit'ler (IP bazlı, in-memory veya gateway'de) farklı bir şeydir ve uygulamanın önünde durur.

## 13. Case C: JobRunr'sız versiyon (`@Scheduled` + ShedLock / SKIP LOCKED)

JobRunr olmadan her `enqueue` status kolonlu bir tablodaki satır + poller'a, her `@Recurring` ise `@Scheduled` + ShedLock'a dönüşür.

| JobRunr | JobRunr'sız karşılığı |
| --- | --- |
| `enqueue` (tek seferlik) | Status'lü tabloda bir satır (iş = satır) + poller |
| Worker havuzu | `@Scheduled` poller (+ lokal thread pool veya `SKIP LOCKED`) |
| `@Recurring` | `@Scheduled` + `@SchedulerLock` |
| Otomatik retry / back-off | Elle: `attempts` + `next_attempt_at` kolonları |
| Çok instance'ta tek çalışma | ShedLock (singleton) veya `SKIP LOCKED` (dağıtım) |
| `FAILED` durumu / DLQ | `status = 'FAILED'` |
| Dashboard | Yok: kendi log, metric ve admin sorguların |

**Kritik ayrım:**

- **ShedLock**, periyodik bir method'u lock ile tek instance'a sınırlar ve iki kez çalışmasını önler. Outbox relay ve "saati geleni tara" için doğrudur.
- **`FOR UPDATE SKIP LOCKED`**, işi instance'lara böler (paralellik). Bir job queue'sunu birden fazla instance'ta boşaltmak için doğrudur. JobRunr'ın içeride yaptığı budur.

```mermaid
flowchart LR
    subgraph SL["ShedLock: method'u tek instance çalıştırır"]
        direction TB
        I1["Instance 1"] -->|"outbox-relay lock'unu tutar"| P["publishPending()"]
        I2["Instance 2"] -.->|"çalışmaz"| P
        I3["Instance 3"] -.->|"çalışmaz"| P
    end
    subgraph SK["FOR UPDATE SKIP LOCKED: her instance farklı satırları alır"]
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

Her instance'ın boşalttığı bir job queue'sunda her worker kendi batch'ini alır:

```sql
SELECT id, type, payload
FROM jobs
WHERE status = 'PENDING' AND next_attempt_at <= now()
ORDER BY id
LIMIT 20
FOR UPDATE SKIP LOCKED;
```

Bu düz PostgreSQL'dir, Go veya TypeScript'ten de aynı şekilde çalışır. SQLite'ta `SKIP LOCKED` yoktur; tek worker'lı alternatif için [Mesajlaşma](../architecture/technology-selection/messaging.tr.md)'ya bak.

**Kaybettiklerin:** dashboard, otomatik retry ve back-off, anında işleme (bir sonraki poll'u beklersin), kolay fan-out ve `PROCESSING`'de takılı kalan zombie job'ların temizliği. Bunlar yük olmaya başlayınca JobRunr'a dönmek mantıklı adımdır.

## İlgili dokümanlar

- [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md): bölüm 10 (Idempotency-Key), 11 (asenkron job'lar, outbox/inbox), 13 (rate limit)
- [Mesajlaşma](../architecture/technology-selection/messaging.tr.md) ve [Polling mi Event mi](../architecture/technology-selection/polling-vs-events.tr.md)
- [Dışarıya Açık Debug ve Yönetim Endpoint'leri](../security/exposed-endpoints.tr.md)
- [Pattern Sözlüğü](patterns.tr.md)
- [Observability](observability.tr.md)
- [Backend Testleri](../testing/backend-testing.tr.md): outbox atomikliği, idempotency ve concurrency testleri
