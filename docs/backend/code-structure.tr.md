# Kod Yapısı ve Katmanlar

[🇬🇧 English](code-structure.md) | 🇹🇷 Türkçe

Bu doküman backend kodunun katmanlara nasıl ayrıldığını, sınıf ve method'ların nasıl küçük ve okunur tutulduğunu tanımlar. Örnekler Spring Boot ile yazılmıştır ama kurallar teknolojiden bağımsızdır: Go+chi'de handler, Hono'da route controller'ın rolünü üstlenir ve aynı service/repository ayrımı geçerlidir. Cevap ve hata formatları [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nde tanımlıdır; bu doküman sadece o formatın kodda nerede üretildiğini gösterir.

## Hızlı kontrol listesi

- [ ] Katmanlar controller → service → repository; iş mantığı sadece service katmanında.
- [ ] Controller'lar incedir: HTTP'yi DTO'ya, sonucu cevaba çevirir; başka bir şey yapmaz.
- [ ] Entity'ler service katmanından dışarı çıkmaz; her cevap bir DTO'dur.
- [ ] Bütün hata cevaplarını tek bir global exception handler, REST rehberindeki formatta üretir.
- [ ] 500 hataları istemciye detay vermez; hatanın tamamı `traceId` ile loglanır.
- [ ] Geri döndürülemeyen işlemler (silme, bulk güncelleme) ikinci ve açık bir onay adımı ister.
- [ ] 1000 satırdan uzun sınıf, 150 satırdan uzun method, 5'ten fazla parametreli method yok.
- [ ] İç içe `if` yerine guard clause; karmaşık koşullar isimli method'lara çıkarılır.
- [ ] "Belki lazım olur" diye soyutlama eklenmez.

## 1. Katmanlar: controller → service → repository

Her istek üç katmandan geçer ve her katmanın tek bir işi vardır:

| Katman | İşi | Yapmaması gereken |
| --- | --- | --- |
| Controller | İsteği ayrıştırmak, DTO'yu doğrulamak, tek bir service method'unu çağırmak, sonucu cevaba çevirmek | İş kuralı içermek, repository çağırmak, transaction açmak |
| Service | İş kuralları, transaction'lar, repository ve dış client'ların koordinasyonu | HTTP'yi bilmek (status kodu, header, `HttpServletRequest`) |
| Repository | Veri okumak ve yazmak | İş kararı içermek |

**Neden:** İş mantığı service katmanında olunca, çağrı ister controller'dan ister scheduler'dan ister bir message consumer'dan gelsin, aynı kural uygulanır. Controller'a saklanmış bir kural, bir job service'i doğrudan çağırdığı ilk anda atlanır.

```mermaid
flowchart LR
    HTTP["HTTP isteği"] --> C["OrderController<br/>parse, DTO doğrulama"]
    C --> S["OrderService<br/>iş kuralları, @Transactional"]
    SCH["Scheduler"] --> S
    MQ["Mesaj consumer'ı"] --> S
    S --> R["OrderRepository<br/>veri okuma ve yazma"]
    R --> DB[("Veritabanı")]
```

```java
@RestController
@RequestMapping("/orders")
@RequiredArgsConstructor
class OrderController {

    private final OrderService orderService;

    @PostMapping("/{id}/cancel")
    OrderResponse cancel(@PathVariable long id, @Valid @RequestBody CancelOrderRequest request) {
        return orderService.cancel(id, request.reason());   // HTTP <-> DTO only
    }
}

@Service
@RequiredArgsConstructor
class OrderService {

    private final OrderRepository orderRepository;

    @Transactional
    public OrderResponse cancel(long id, String reason) {
        Order order = orderRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("ORDER_NOT_FOUND"));
        order.cancel(reason);                                // business rule lives here
        return OrderResponse.from(order);
    }
}
```

Go veya Hono'da yapı aynıdır: handler isteği çözer ve doğrular, bir service fonksiyonunu çağırır ve sonucu cevaba yazar.

## 2. Entity'ler service katmanından dışarı çıkmaz

Her cevap entity'den üretilen bir DTO'dur. Entity'nin kendisi asla istemciye serialize edilmez.

**Neden:** Entity, istemcinin görmemesi gereken alanlar taşır (parola hash'leri, iç bayraklar, başka tenant'ların referansları). Entity'yi serialize etmek transaction dışında lazy loading tetikler, API sözleşmesini veritabanı şemasına bağlar ve çift yönlü ilişkilerde sonsuz döngüye girebilir. DTO sözleşmeyi açık hale getirir: yeni bir kolon, biri bilerek eklemedikçe API'de görünmez.

```java
public record OrderResponse(long id, String status, MoneyDto total, Instant createdAt) {

    public static OrderResponse from(Order order) {
        return new OrderResponse(
                order.getId(),
                order.getStatus().name(),
                MoneyDto.from(order.getTotal()),
                order.getCreatedAt());
    }
}
```

Aynısı girdi için de geçerlidir: controller bir request DTO'su (`CreateOrderRequest`) alır, asla entity almaz. İsteği doğrudan entity'ye bağlamak, istemcinin `id`, `status` veya `ownerId` gibi alanları set etmesine izin verir (mass assignment; bkz. [API Zafiyetleri](../security/api-vulnerabilities.tr.md)).

## 3. Tek cevap formatı, tek bir yerde üretilir

Cevaplar bütün API'de tek ve tutarlı bir formata uyar. Bu format [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nde tanımlıdır: başarılı cevaplar `{ data, meta }` kullanır (bölüm 5), hatalar ise sabit bir `code` alanıyla RFC 9457 Problem Details formatında döner (bölüm 6). `{ success, data, error }` gibi bir zarf **yoktur**; başarıyı ve hatayı status kodu söyler.

Kodda bütün hata cevaplarını tek bir global exception handler üretir. Service'ler hata kodunu taşıyan tipli exception'lar fırlatır; HTTP cevabını kendileri oluşturmaz.

```java
@RestControllerAdvice
@RequiredArgsConstructor
class GlobalExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    ProblemDetail handleBusiness(BusinessException ex) {
        ProblemDetail problem = ProblemDetail.forStatus(ex.status());
        problem.setTitle(ex.title());
        problem.setProperty("code", ex.code());
        problem.setProperty("traceId", MDC.get("traceId"));
        return problem;
    }
}
```

**Neden tek yer:** Her controller kendi hatasını formatlarsa format birkaç hafta içinde dağılır. Tek handler, istemcinin her endpoint'te aynı yapıya güvenebilmesini garanti eder. İstek doğrulama kuralları ve `errors[]` dizisi REST rehberinin 9. bölümündedir.

## 4. 500 hataları: istemciye detay yok, log'da tam detay

Beklenmeyen bir hata `500`, `INTERNAL_ERROR` kodu ve `traceId` döner, başka hiçbir şey dönmez. Exception'ın tamamı stack trace ile birlikte aynı `traceId` altında `error` seviyesinde loglanır.

```java
@ExceptionHandler(Exception.class)
ProblemDetail handleUnexpected(Exception ex) {
    String traceId = MDC.get("traceId");
    log.error("Unhandled exception, traceId={}", traceId, ex);   // full detail goes to the log
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    problem.setTitle("An unexpected error occurred");
    problem.setProperty("code", "INTERNAL_ERROR");
    problem.setProperty("traceId", traceId);
    return problem;                                              // no message, no stack trace
}
```

**Neden:** Stack trace, SQL parçaları, sınıf adları ve dosya yolları saldırgana hangi framework'ü, veritabanını ve kütüphane sürümlerini kullandığınızı söyler. İstemci zaten bunlarla bir şey yapamaz. Kullanıcı `traceId`'yi iletir, geliştirici aynı isteği log'larda bulur. Neyin loglanacağı ve neyin asla loglanmayacağı [Loglama ve İzleme](../security/logging-and-monitoring.tr.md) ve [Observability](observability.tr.md) dokümanlarındadır.

## 5. Geri döndürülemeyen işlemlerde iki adımlı onay

Geri alınamayan işlemler (kalıcı silme, bulk güncelleme, bulk iptal, veri temizleme) tek bir istekle çalıştırılmaz. İlk adım ne olacağını gösterir; ikinci adım açık bir onayla işlemi çalıştırır.

```mermaid
sequenceDiagram
    participant U as Kullanıcı
    participant API
    U->>API: POST /orders/bulk-cancel/preview (filter)
    API-->>U: 200 OK, affectedCount + confirmationToken
    Note over U: etkiyi inceler
    U->>API: POST /orders/bulk-cancel (confirmationToken, reason)
    API->>API: token kısa ömürlü mü, aynı kullanıcı, aynı parametreler mi?
    alt token geçerli ve etkilenen küme değişmemiş
        API-->>U: bulk iptal çalıştırılır
    else başka kullanıcı ya da filtre, süresi dolmuş ya da küme değişmiş
        API-->>U: reddedilir, tekrar önizleme
    end
```

Yaygın yapı önce önizleme, sonra onaydır:

```http
POST /orders/bulk-cancel/preview
{ "filter": { "status": "PENDING", "createdBefore": "2026-11-01T00:00:00Z" } }

200 OK
{ "data": { "affectedCount": 312, "confirmationToken": "c9f1..." } }
```

```http
POST /orders/bulk-cancel
{ "confirmationToken": "c9f1...", "reason": "Expired orders" }
```

- Önizleme etkilenecek kayıt sayısını (faydalıysa bir örnek listeyle) döner; kullanıcı işlemi onaylamadan önce etkisini görür.
- Onay token'ı kısa ömürlüdür ve kullanıcıya ve önizlemenin parametrelerine bağlıdır. Başka bir filtreden veya başka bir kullanıcıdan gelen token reddedilir.
- İki adım arasında etkilenen küme anlamlı biçimde değiştiyse işlem reddedilir ve kullanıcı yeniden önizleme yapar.

**Neden:** Bulk bir işlemde yanlış filtre ya da yanlış ID'ye gönderilen bir silme, commit edildikten sonra rollback ile düzeltilemez. İstemcideki onay penceresi tek başına yetmez: script'ler, retry'lar ve başka istemciler API'yi doğrudan çağırır. Mümkünse silmeyi baştan geri alınabilir yapın: soft delete (bkz. [Persistence ve Sorgu Performansı](persistence-and-queries.tr.md)). Bulk işlem endpoint kuralları (kalem bazında sonuç, kalem limiti) REST rehberinin 10. bölümündedir.

## 6. Sınıf ve method boyut sınırları

| Birim | Sınır | Aşılınca |
| --- | --- | --- |
| Sınıf | 1000 satır | Sorumluluğa göre bölünür (örneğin `OrderPricingService`, `OrderCancellationService`) |
| Method | 150 satır | Adımlar isimli private method'lara çıkarılır |
| Method parametresi | 5 | Bir DTO veya parametre nesnesinde toplanır |

Bunlar hedef değil, kesin üst sınırlardır. Method'ların çoğu bundan çok daha kısa olmalıdır.

> **Sahadan:** Bu sınırlar gerçek projelerden gelir: bu sınırları aşan bir sınıf veya method artık gözden geçirilemez olur ve her değişiklik alakasız bir yeri bozmaya başlar.

**Neden:** 1000 satırlık bir sınıfın neredeyse her zaman değişmek için birden fazla sebebi vardır ve her değişiklik alakasız bir kısmı bozma riski taşır. Uzun parametre listesi, özellikle aynı tipte birkaç parametre varsa, yanlış sırayla çağrılmaya çok açıktır.

```java
// ❌ 7 parameters, two of the same type next to each other
List<OrderResponse> search(String status, Long customerId, Instant from, Instant to,
                           BigDecimal minTotal, BigDecimal maxTotal, String sort);

// ✅ one request object; adding a filter does not change the signature
public record OrderSearchCriteria(String status, Long customerId, Instant from, Instant to,
                                  BigDecimal minTotal, BigDecimal maxTotal) {}

List<OrderResponse> search(OrderSearchCriteria criteria, Pageable pageable);
```

## 7. İç içe if yerine guard clause

Method'u durduracak koşulları önce kontrol edin ve erken dönün (veya exception fırlatın). Böylece ana akış girintisiz, yukarıdan aşağıya okunur. Koşul karmaşıksa, neyi kontrol ettiğini adıyla söyleyen bir method'a çıkarın.

```java
// ❌ nested ifs; the real work is three levels deep
public void ship(Order order) {
    if (order != null) {
        if (order.getStatus() == Status.CONFIRMED) {
            if (order.getItems().stream().allMatch(i -> i.getStock() >= i.getQuantity())) {
                shippingClient.createShipment(order);
            } else {
                throw new BusinessException("INSUFFICIENT_STOCK");
            }
        }
    }
}

// ✅ guard clauses and a named condition
public void ship(Order order) {
    if (order == null) throw new NotFoundException("ORDER_NOT_FOUND");
    if (order.getStatus() != Status.CONFIRMED) throw new BusinessException("ORDER_NOT_CONFIRMED");
    if (!hasStockForAllItems(order)) throw new BusinessException("INSUFFICIENT_STOCK");

    shippingClient.createShipment(order);
}

private boolean hasStockForAllItems(Order order) {
    return order.getItems().stream().allMatch(i -> i.getStock() >= i.getQuantity());
}
```

**Neden:** Her iç içe seviye, okuyanın aklında tutması gereken bir koşul daha demektir. Guard clause'lar her hata durumunu da açık hale getirir; iç içe versiyonda onaylanmamış bir sipariş sessizce hiçbir şey yapmaz.

Testleriyle birlikte ayrıntılı anlatım ve ne zaman Chain of Responsibility'ye geçileceği [Guard Clause ve Early Return](../general/guard-clauses-and-early-return.tr.md) dokümanında.

## 8. Sadelik: eklemeden önce çıkar

Güzellik sadeliktedir ve sadelik katman eklemekle değil, azaltmakla gelir. Gerçek bir ikinci kullanımı olmadıkça soyutlama eklemeyin.

- Tam olarak tek implementasyonu olan ve ikincisi için somut bir plan bulunmayan bir şey için interface, factory veya strategy yok.
- "Tutarlılık için" her sınıfın extend etmek zorunda olduğu generic base service veya base controller yok.
- Kimsenin değiştirmek istemediği bir davranış için konfigürasyon seçeneği yok.
- Ölü kod yorum satırına alınmaz, silinir; geçmişi version control tutar.

**Neden:** Her soyutlama, bir sonraki geliştiricinin gerçekte ne olduğunu bulmak için içinden geçmesi gereken bir katmandır. Silinmesi kolay kod, geleceği tahmin etmeye çalışan koddan daha kolay değişir. İkinci kullanım geldiğinde doğru soyutlama genelde nettir ve önceden tahmin edilenden farklıdır.

## İlgili dokümanlar

- [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md): cevap zarfı, hata kataloğu, doğrulama, bulk işlemler
- [Persistence ve Sorgu Performansı](persistence-and-queries.tr.md): repository'ler, sorgular, soft delete
- [Observability](observability.tr.md): loglama, `traceId`, hata izleme
- [Loglama ve İzleme](../security/logging-and-monitoring.tr.md): asla loglanmaması gerekenler
- [API Zafiyetleri](../security/api-vulnerabilities.tr.md): mass assignment ve aşırı veri ifşası
- [Pattern Sözlüğü](patterns.tr.md)
