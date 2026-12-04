# Dış Servisler ve Dosyalar

[🇬🇧 English](external-services-and-files.md) | 🇹🇷 Türkçe

Bu doküman, bir backend'in sahibi olmadığı servislerle (ödeme sağlayıcıları, SMS ve e-posta gateway'leri, partner API'leri, object storage) nasıl konuştuğunu ve dosyaları nasıl taşıdığını anlatır. İkisi de yavaş ya da bozuk bir dependency'nin bizim servisimizin kesintisine dönüştüğü yerlerdir: eksik bir timeout thread pool'u doldurur, döngü içindeki bir çağrı gecikmeyi katlar, uygulamanın içinden akıtılan büyük bir dosya belleği yer. Örnekler Spring Boot ile yazılmıştır (RestClient/WebClient/Feign, Resilience4j, AWS SDK v2) ama kurallar Go ve TypeScript'te de aynıdır. Güvenlik konuları başka yerde anlatılır ve burada sadece link verilir: upload doğrulaması [injection ve girdi](../security/injection-and-input.tr.md) dokümanında, SSRF ve üçüncü taraf API'lerin güvensiz tüketimi [API açıkları](../security/api-vulnerabilities.tr.md) dokümanında.

## Hızlı kontrol listesi

- [ ] Her HTTP client'ın bir connect timeout'u ve read/response timeout'u vardır. İstisna yok.
- [ ] Her dış servis tek bir arayüzün arkasındadır (Feign client ya da RestClient/WebClient üzerinde küçük bir adapter).
- [ ] Geçici olarak hata verebilen çağrılarda back-off'lu retry vardır; sadece idempotent çağrılar (ya da idempotency key'li çağrılar) tekrarlanır.
- [ ] Kritik dependency'lerin circuit breaker'ı ve tanımlı bir fallback'i vardır.
- [ ] Döngü içinde dış çağrı yapılmaz; bunun yerine batch/bulk endpoint'ler kullanılır.
- [ ] Büyük upload ve download'lar pre-signed URL kullanır; dosya byte'ları uygulamadan geçmez.
- [ ] Upload/download tek bir transfer API'si üzerinden yapılır ve içinde business logic yoktur.
- [ ] Her stream try-with-resources ile kapatılır.

## 1. Timeout zorunludur

**Kural:** Her HTTP client'ın (ve her veritabanı, SMTP ya da broker client'ının) açık bir connect timeout'u ve read timeout'u vardır. Timeout'u olmayan client review'dan geçmez.

**Neden:** Birçok client varsayılan olarak sonsuza kadar bekler. Bir dependency takıldığında her istek bir thread'i tutar, pool tükenir ve o dependency'yi hiç çağırmayan endpoint'ler dahil bizim servisimiz cevap vermez olur. Timeout, "sonsuza kadar takılır"ı hızlı ve ele alınmış bir hataya çevirir.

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

Read timeout, 60 saniye gibi yuvarlak bir sayıdan değil, dependency'nin gerçek gecikmesinden seçilir (örneğin p99 artı bir pay). Go'da `http.Client{Timeout: ...}` ayarlanır (sıfır değerli client'ın timeout'u yoktur); TypeScript/Hono'da `fetch`'e `signal: AbortSignal.timeout(ms)` verilir.

> **Sahadan:** Timeout yoksa thread pool kilitlenir. Dependency'nin çökmüş olması bile gerekmez; yavaş olması, her thread'in onu beklemeye başlaması için yeterlidir.

## 2. Her dış servis için tek soyutlama

**Kural:** Her dış servise tek bir arayüz üzerinden erişilir (bir Feign client ya da RestClient/WebClient üzerinde küçük bir adapter sınıfı). Kodun geri kalanı bu arayüze bağımlıdır; ham HTTP client'a ya da sağlayıcının SDK'sına asla.

**Neden:** Timeout, retry, authentication, hata eşleme ve loglama böylece tek yerde konfigüre edilir. Sağlayıcı değiştirmek ya da testler için bir fake eklemek tek bir sınıfa dokunur.

```java
@FeignClient(name = "sms-gateway", url = "${sms.base-url}")
interface SmsGatewayClient {
    @PostMapping("/messages")
    SmsResponse send(@RequestBody SmsRequest request);
}
```

Adapter, sağlayıcının hatalarını da bizim exception'larımıza çevirir; böylece sağlayıcının hata formatı asla bizim API cevaplarımıza sızmaz (bizim hata formatımız [REST API tasarım rehberinde](../api/rest/rest-api-design.tr.md)).

Aynı işi yapan birden fazla sağlayıcı varsa (iki menü, ödeme veya SMS sağlayıcısı), tek bir port'u paylaşırlar ve doğru adapter açılışta ya da istek bazında seçilir; bkz. [Adapter ve Strategy](adapter-and-strategy.tr.md).

## 3. Retry, circuit breaker ve fallback

**Kural:** Dış çağrılar Resilience4j ile sarılır: geçici hatalar için back-off'lu retry, çökebilecek dependency'ler için circuit breaker ve çağrı başarılı olamadığında ne olacağını söyleyen bir fallback.

**Neden:** Ağ hataları ve kısa kesintiler normaldir; retry bunların çoğunu gizler. Ama çökmüş bir dependency'ye tekrar tekrar gitmek sadece yük ve gecikme ekler. Circuit breaker bir süre onu çağırmayı keser (open), birkaç deneme çağrısına izin verir (half-open) ve bunlar başarılı olunca tekrar kapanır. Fallback ise hata anındaki davranışı bir kaza olmaktan çıkarıp bir karar haline getirir.

Aşağıdaki `sms` konfigürasyonuyla circuit breaker şu durumlar arasında geçer:

```mermaid
stateDiagram-v2
    state "Half-open" as HalfOpen
    [*] --> Closed
    Closed --> Open: son 20 çağrıda hata oranı >= %50
    Open --> HalfOpen: 30s sonra
    HalfOpen --> Closed: 3 deneme çağrısı başarılı
    HalfOpen --> Open: deneme çağrıları patlar
    note right of Open
        çağrılar hemen hata alır ve
        fallbackMethod queueForLater çalışır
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

Doğru kullanım kuralları:

- **Sadece tekrarlanması güvenli olanı retry'la.** GET, PUT ve DELETE idempotent'tir; ödeme oluşturan bir POST değildir, sağlayıcı idempotency key destekliyor ve siz de gönderiyorsanız başka (bkz. [REST API tasarım rehberi](../api/rest/rest-api-design.tr.md), bölüm 10). Idempotent olmayan bir çağrıyı tekrarlamak müşteriden iki kez para çekebilir.
- **Client hatalarını retry'lama.** 400 ya da 422 her seferinde aynı şekilde başarısız olur; sadece ağ hataları, timeout'lar, 429 ve 5xx tekrarlanır.
- **Fallback dürüst olmalı.** Sonra işlenmek üzere queue'ya al, öyle olduğu belirtilmiş cache'li veri dön ya da net bir hatayla başarısız ol. Sessizce "başarılı" dönen bir fallback kesintiyi gizler.
- Spring Boot starter'ında varsayılan aspect sırası Retry'ın CircuitBreaker'ı sarmasıdır; böylece her retry denemesi circuit breaker tarafından sayılır.

## 4. Döngüde dış çağrı yok

**Kural:** Bir dış servis (ya da veritabanı) asla döngü içinde eleman başına bir kez çağrılmaz. Sağlayıcının batch/bulk endpoint'i kullanılır ya da iş toplanıp parçalar halinde gönderilir.

**Neden:** 500 eleman × 200 ms, tek bir HTTP isteği ya da tek bir transaction içinde 100 saniyedir. Ayrıca kısmi hata ihtimalini katlar ve sağlayıcının rate limit'lerine takılır.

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

İş büyükse istek içinde hiç çalışmamalıdır: kabul edilir, 202 dönülür ve arka planda işlenir (bkz. [asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md)).

## 5. Dosyalar: object storage ve pre-signed URL'ler

**Kural:** Dosyalar veritabanında ya da uygulamanın diskinde değil, object storage'da (S3 ya da S3 uyumlu bir storage) durur. Büyük dosyalarda client, kısa ömürlü bir pre-signed URL ile doğrudan yükler ve indirir; dosya hiç uygulamadan geçmez.

**Neden:** 500 MB'lık bir dosyayı backend üzerinden akıtmak dakikalarca bir thread ve bir bağlantı tutar, bellek ve bant genişliği harcar ve uygulamayı darboğaz yapar. Pre-signed URL, storage'ın kendi işini yapmasını sağlar; kimin neyi yükleyip indirebileceğine yine backend karar verir.

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Backend
    participant S as Object storage
    C->>B: upload URL'i iste
    B->>B: yetki kontrolü, key'i sunucu üretir
    B-->>C: UploadTicket (key, pre-signed PUT URL, 10 dakika)
    C->>S: dosyayı pre-signed URL ile PUT et
    Note over B,S: kullanmadan önce saklanan nesneyi doğrula (boyut, magic bytes ile gerçek tip)
    C->>B: download iste
    B->>B: yetki kontrolü
    B-->>C: 302 Found ile pre-signed GET URL'ine yönlendir
    C->>S: dosyayı GET et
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

- Object key'i sunucu üretir; kullanıcının dosya adı metadata olarak saklanır, asla yol olarak kullanılmaz.
- İmza ömrü kısa tutulur (dakikalar) ve URL ancak yetki kontrolünden sonra verilir.
- Download için pre-signed GET URL'ine redirect dönülür; REST rehberi bunun için `302 Found` kullanır.
- Doğrudan yüklemeden sonra, saklanan nesne kullanılmadan önce doğrulanır (boyut, magic bytes ile gerçek tip). Upload'ların nasıl doğrulanacağı [injection ve girdi](../security/injection-and-input.tr.md) dokümanındadır.

## 6. Tek transfer API'si, business logic yok

**Kural:** Upload ve download, sadece byte taşıyan tek bir transfer API'sinden (tek bir controller/service) geçer: yetkiyi kontrol eder, pre-signed URL üretir ya da stream eder ve dosya metadata'sını kaydeder. Business logic (bir dosyayı siparişe bağlamak, rapor üretmek), onu bir dosya id'siyle çağıran business service'lerde durur.

**Neden:** Her özelliğin kendi upload endpoint'i olduğunda boyut limitleri, tip kontrolleri, storage düzeni ve güvenlik kuralları birbirinden uzaklaşır ve birinde her zaman bir kontrol eksik kalır. Tek ve mantıktan arınmış bir transfer yolunu güvenli hale getirmek, test etmek ve değiştirmek kolaydır.

Backend'den geçmesi gereken büyük dosyalarda, dosyanın tamamını belleğe okumak yerine multipart upload (S3 multipart) ya da chunked transfer kullanılır.

```java
// ✅ business code refers to a file by id; it never handles bytes
public void attachInvoice(UUID orderId, UUID fileId) {
    FileMetadata file = fileService.requireOwnedReadyFile(fileId);
    orderRepo.findById(orderId).orElseThrow().attachInvoice(file.id());
}
```

## 7. Stream'leri her zaman kapat

**Kural:** Her `InputStream`, `OutputStream`, reader, writer ve response body try-with-resources içinde açılır (ya da dilin karşılığıyla: Go'da `defer body.Close()`).

**Neden:** Kapatılmayan bir stream bir HTTP bağlantısını ya da dosya handle'ını açık tutar. Yük altında connection pool kurur ve yeni çağrılar timeout olana kadar bekler; bu, yavaş bir dependency ile birebir aynı görünür.

```java
// ✅ the S3 response stream and the output are both closed, even on error
try (ResponseInputStream<GetObjectResponse> in = s3.getObject(b -> b.bucket(bucket).key(key));
     OutputStream out = response.getOutputStream()) {
    in.transferTo(out);
}
```

## 8. Dışa giden çağrıların güvenliği

Her dış entegrasyonu ilgilendiren iki güvenlik konusu vardır ve ikisi de [API açıkları](../security/api-vulnerabilities.tr.md) dokümanında anlatılır:

- **SSRF:** kullanıcıdan ya da veritabanından gelen bir URL, allow-list olmadan asla çağrılmaz.
- **Üçüncü taraf API'lerin güvensiz tüketimi:** cevapları güvenilmeyen girdi gibi ele alınır (doğrula, boyutu sınırla, redirect'leri körü körüne takip etme).

Upload doğrulaması (boyut limitleri, magic bytes, path traversal) [injection ve girdi](../security/injection-and-input.tr.md) dokümanındadır. Sağlayıcı kimlik bilgileri `application.yml`'de değil, secret store'da durur (bkz. [secret'lar ve konfigürasyon](../security/secrets-and-configuration.tr.md)).

## İlgili dokümanlar

- [REST API tasarım rehberi](../api/rest/rest-api-design.tr.md): idempotency key'ler, dosya indirme, hata formatı.
- [Asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md): uzun dış işleri istekten çıkarmak.
- [Observability](observability.tr.md): dış çağrıları loglamak ve ölçmek.
- [Pattern sözlüğü](patterns.tr.md): retry, circuit breaker, bulkhead.
