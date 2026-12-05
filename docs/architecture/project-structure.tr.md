# Proje Yapısı

[🇬🇧 English](project-structure.md) | 🇹🇷 Türkçe

Dil ne olursa olsun projelerimin hepsi aynı şekle sahip: **feature öncelikli bir modüler monolit**. Kod teknik katmana göre (controller'lar, service'ler, repository'ler) değil, iş yeteneğine göre (siparişler, ürünler, kullanıcılar) bölünür; her feature aynı iç iskelete sahiptir; teknik kod, feature'lardan hiçbir şey bilmeyen ortak bir yerde durur; feature'lar arasındaki sınırlar hafızayla değil, bir test veya lint kuralıyla kontrol edilir. Bu doküman bütün stack'lerde ortak olan kuralları anlatır. Her stack'te nasıl göründükleri, gerçek klasör ağaçları ve kodla birlikte şuralarda:

- [Spring Boot Proje Yapısı](../backend/java/project-layout.tr.md)
- [Go Proje Yapısı](../backend/go/project-layout.tr.md)
- [TypeScript Monorepo Yapısı (Hono + React)](../backend/typescript/project-layout.tr.md)

Neden mikroservis değil de modüler monolit olduğu [Mimari Stil](technology-selection/architecture-style.tr.md) dokümanında.

## Hızlı kontrol listesi

- [ ] Kod önce feature'a göre gruplanır; teknik kod hiçbir feature'ı import etmeyen `platform/` (veya `infra/`) altında durur.
- [ ] Her feature aynı iskelete sahiptir ve içindeki her dosyanın bilinen tek bir rolü vardır.
- [ ] Veritabanı kütüphanesiyle sadece repository konuşur; HTTP'yi sadece transport katmanı bilir.
- [ ] Bir feature'ı diğerleri sadece onun public yüzeyi üzerinden kullanır; kimse iç kısımlarını import etmez.
- [ ] Hiçbir feature başka bir feature'ın tablolarını sorgulamaz veya join etmez.
- [ ] Diğer feature'lardaki yan etkiler, transactional outbox ile yazılan event'ler üzerinden olur.
- [ ] Her sorgu mevcut tenant'la sınırlanır.
- [ ] Hatalar feature başına tiplidir ve tek bir yerde, [REST rehberi](../api/rest/rest-api-design.tr.md) formatında cevaba çevrilir.
- [ ] Sınırlar CI'da çalışan bir mimari test veya lint kuralıyla zorlanır.
- [ ] Frontend'de, kullandığı her backend feature'ı için aynı isimde bir feature vardır.
- [ ] Yeni bir feature, referans feature kopyalanıp tarif izlenerek eklenir.

## Her stack'te aynı şekil

| Kavram | Spring Boot | Go | TypeScript (Hono) |
| --- | --- | --- | --- |
| Feature | `domain/<feature>/` | `internal/features/<feature>/` | `apps/server/src/modules/<module>/` |
| Ortak teknik kod | `infra/` (config, security, exception, response, integration) | `internal/platform/` (apperr, httpx, database, outbox, listing, logger) | `src/platform/` (db, http, events, queue, observability, config) |
| Shared kernel / contract'lar | `domain/shared/` (base entity, base filter, base specification) | `internal/contracts/events/` | `packages/contracts/` (zod şemaları, event payload'ları) |
| Composition root | Spring'in container'ı | `internal/app/` | `src/container.ts` |
| Giriş noktası | `@SpringBootApplication` sınıfı | `cmd/api/main.go` | `src/api.ts`, `src/worker.ts`, `src/migrate.ts` |
| Feature'ın public yüzeyi | `XFinder` ve use case'ler | consumer'ın tanımladığı port interface'leri, `app` içinde bağlanır | `create<Name>Module(deps)` içeren `index.ts` |
| Sınır kontrolü | ArchUnit testi (önerilen) | `internal/architecture/architecture_test.go` | `eslint-plugin-boundaries` + dependency-cruiser |
| Frontend feature'ı | `frontend/src/features/<feature>/` | (ayrı web uygulaması) | `apps/web/src/features/<feature>/` |

İsimler farklı, çünkü her ekosistemin kendi alışkanlıkları var; aşağıdaki kurallar ise aynı.

## 1. Üst seviye: feature'lar, platform, contract'lar, wiring

```text
<project>/
├── entrypoint            # main(): reads config, builds the app, starts the server/worker
├── app | container       # composition root: the only place features are wired together
├── features/             # business code, one folder per capability
│   ├── orders/
│   ├── products/
│   └── users/
├── platform/             # technical code: db, http, errors, logging, config, outbox, pagination
└── contracts/            # data only: event payloads, shared request/response schemas
```

- **Feature'lar** iş kurallarını içerir. Bir feature yeteneğin adını alır (`orders`, `stock-groups`), asla bir katmanın adını değil (`services`, `helpers`).
- **platform** her projede aynı olacak kodu içerir: veritabanı bağlantısı ve transaction'lar, HTTP hata handler'ı, request id'ler ve loglama, outbox, pagination yardımcıları. Hiçbir feature'ı import etmez. Platform kodunun bir feature'dan bir şeye ihtiyacı varsa (örneğin "mevcut kullanıcı kim"), feature ona bunu wiring sırasında bir fonksiyon olarak verir.
- **contracts** bir sınırı geçen veri tanımlarını tutar: feature'lar arası event payload'ları, frontend'le paylaşılan request/response şemaları. Projeden hiçbir şey import etmez.
- **Composition root** her feature'ı dependency'leriyle kurar, event'leri subscriber'larına bağlar ve route'ları mount eder. Bütün feature'ları bilen tek yer burasıdır.

Oklar, import eden kısımdan kullandığı kısma doğrudur. Hiçbir ok bir feature'a geri dönmez: platform ve contracts bir feature'ı asla import etmez.

```mermaid
flowchart TD
  E["entrypoint"] --> A["app | container (composition root)"]
  A --> F["features/ (orders, products, users)"]
  A --> P["platform/"]
  F --> P
  F --> C["contracts/"]
```

Üst seviyede `utils/`, `common/` veya `shared/` gibi bir çöplük olmaz: bir yardımcı ya tek bir feature'a ya da `platform`'a aittir.

## 2. Her feature aynı iskelete sahiptir

Bir feature'ın içinde her dosyanın tek bir rolü vardır. İsimler stack'e göre değişir; roller değişmez:

| Rol | Ne yapar | Spring Boot | Go | TypeScript |
| --- | --- | --- | --- | --- |
| Transport | İsteği parse eder, bir use case çağırır, cevabı yazar | `controller/` | `handler/` | `*.routes.ts` |
| Use case | Tek bir iş operasyonu: yükle, kontrol et, değiştir, kaydet, publish et | `usecase/<Verb><X>UseCase` | `service/` | `use-cases/` |
| Domain | Entity'ler, değer tipleri, saf kurallar, feature hata kodları | `entity/`, `enums/`, `exception/` | `domain/` | `*.policy.ts`, contract'lar |
| Repository | Veritabanıyla konuşan tek kod | `repository/` | `repository/` (+ sqlc `db/`) | `*.repo.ts`, `*.schema.ts` |
| Mapping | Entity → response DTO, request → entity | `mapper/` (MapStruct) | handler / repository içinde | `*.mapper.ts` |
| Event handler | Başka bir feature'ın event'lerine tepki verir | `listener/` (outbox veya mesaj listener'ı) | `subscriber/` | `jobs/*.job.ts` |
| Testler | Test ettikleri kodun yanında | `src/test/...` paketi aynalar | `*_test.go` | `__tests__/` |

İskelet kuralları:

- **Sadece feature'ın ihtiyaç duyduğu klasörleri oluşturun**, ama bir rol varsa kendi klasöründe durur. Salt okunur bir feature'ın değiştiren use case'i olmaz; yine de repository'si olur.
- Feature büyüdükçe **her iş operasyonu için bir use case**. Spring Boot'ta bu baştan itibaren tek `execute` metodu olan bir `CreateProductUseCase` sınıfıdır; Go ve TypeScript'te bir feature tek bir service veya use case dosyasıyla başlayabilir, büyüyünce operasyon başına bir dosyaya bölünür. Kod yapısı kuralları (ince transport, DTO'lar, boyut sınırları) [Kod Yapısı ve Katmanlar](../backend/code-structure.tr.md) dokümanında.
- **Referans feature şablondur.** Her projede "kitabına uygun" yapılmış bir feature vardır (`products`, `orders`, `todos`). Yeni feature onu kopyalar. Ondan sapan bir feature ya düzeltilir ya da referans güncellenir; böylece kopyalanacak her zaman tek bir şekil olur.

## 3. Feature içindeki bağımlılıklar tek yöne bakar

```mermaid
flowchart LR
  T[transport] --> U["use case"]
  S[subscriber] --> U
  U --> R[repository]
  U --> D[domain]
  R --> DB["veritabanı kütüphanesi"]
  R --> D
```

- Transport ve event handler'lar use case'leri çağırır. Use case'ler repository'leri ve domain kurallarını çağırır.
- **Veritabanı kütüphanesini sadece repository import eder** (JPA, sqlc/pgx, Drizzle). Use case'ler repository metotlarını ve domain tiplerini görür, SQL satırlarını asla görmez.
- **HTTP'yi sadece transport katmanı bilir.** Use case'ler `ResponseEntity`, `http.Request` veya Hono context'i almaz ve dönmez; düz girdiler alır, sonuç veya tipli hata döner.
- **Domain saftır.** I/O olmadan karar verilebilen kurallar (izin verilen durum geçişleri, fiyat hesabı, bir alan kombinasyonunun doğrulanması) table test'leri olan ve mock gerektirmeyen düz fonksiyonlardır.
- Transaction'lar use case'te açılır, asla transport katmanında açılmaz.

## 4. Feature'lar birbiriyle public yüzey üzerinden konuşur

Bir feature, küçük bir public yüzey dışında her şeyi gizler. Diğer feature'lar sadece o yüzeyi kullanabilir.

```mermaid
flowchart LR
  O["orders"] -->|"public yüzey çağrısı"| P["products"]
  P -.->|"event"| O
  O -->|"order_placed.v1 (aynı transaction)"| B[("outbox")]
  B --> I["inventory subscriber"]
  B --> N["notifications subscriber"]
  O -.-x|"sorgu veya join yok"| T[("products tabloları")]
```

| İhtiyaç | Nasıl | Örnek |
| --- | --- | --- |
| Başka bir feature'ın sahip olduğu veriyi okumak | Onun public yüzeyini çağırmak | Spring: `stockGroupFinder.requireById(id)`; Go: `catalog`'un implement ettiği `orders/service` port'u `ProductReader`; TS: `import { canActOn } from '#modules/identity'` |
| Başka bir feature'ı aynı transaction içinde senkron değiştirmek | Onun public operasyonunu çağırmak; çağıranın transaction'ına katılır | Go: `inventory.Reserve`, `orders.PlaceOrder`'ın transaction'ına katılır; stok yetmezse sipariş de geri alınır |
| Başka bir feature'da yan etki tetiklemek | Aynı transaction içinde bir event publish etmek (outbox); diğer feature subscribe olur | `orders.order_placed.v1` → inventory ve notifications subscriber'ları |

Kurallar:

- **Başka bir feature'ın iç kısımları import edilmez.** Ne repository'si, ne entity'si, ne de derinlerdeki bir yardımcısı.
- **Başka bir feature'ın tabloları sorgulanmaz veya join edilmez.** Her tablonun tek bir sahibi feature vardır. Başka bir feature'ın kaydına id ile referans vermek serbesttir; tablosunu okumak değildir. Birçok feature'dan veri isteyen bir ekran, veriyi her feature'ın public yüzeyinden ya da event'lerden kurulan bir okuma modelinden alır.
- **Çağrılar tek yöne gider.** Feature'lar döngüsüz bir graf oluşturur. İki feature birbirine ihtiyaç duyuyorsa çağrı üst seviyedeki feature'dan alttakine gider (orders → products), alttaki üsttekini bir event'le haberdar eder.
- **Event'ler id'leri ve en az veriyi taşır, versiyonludur** (`order_placed.v1`; geriye uyumsuz bir değişiklik `v2` olur). Subscriber'lar idempotent'tir. Outbox ve subscriber kuralları [Asenkron İşler, Scheduler ve Mesajlaşma](../backend/async-jobs-and-messaging.tr.md) dokümanında.

## 5. Tenant her veri erişiminin parçasıdır

İş projelerim multi-tenant'tır (organizasyon → workspace ya da sadece organizasyon); tenant'ı olmayan bir proje bu bölümü atlar. Tenant her istekte bir kez doğrulanmış token'dan çözülür ve request context'inde tutulur; asla request body'den alınmaz.

- Tenant verisini okuyan veya yazan her repository çağrısı tenant'la sınırlanır: tenant id'si her repository fonksiyonunun parametresidir ya da bir finder kaydı yükledikten hemen sonra bunu kontrol eder.
- Başka bir tenant'ın kaydına **403 değil 404** dönülür; böylece kaydın var olduğu belli olmaz.
- Her liste sorgusunda tenant filtresi ilk sıradadır.
- Kolonun adı, tenant üründe nasıl adlandırılırsa adlandırılsın (şirket, workspace, organizasyon), her tabloda `tenant_id`'dir (kodda `tenantId`). Şema kuralları [Veritabanı Tasarım Rehberi](../database/design/database-design.tr.md) dokümanındadır.

Bunun neden önemli olduğu [API Zafiyetleri](../security/api-vulnerabilities.tr.md) dokümanında (BOLA ve unutulan tenant filtresi).

## 6. Hatalar: feature başına tipli, tek bir yerde cevaba çevrilir

- Her feature kendi hata kodlarını domain'inin yanında tanımlar: `PRODUCT_NOT_FOUND`, `INSUFFICIENT_STOCK`, `INVALID_TRANSITION`.
- Kod bu tipli hataları fırlatır veya döner; bir hata için HTTP cevabını kendisi kurmaz.
- `platform` / `infra` içindeki tek bir global hata handler'ı bunları [REST rehberinin](../api/rest/rest-api-design.tr.md) formatına çevirir: hatalar için `code` ve `traceId` içeren RFC 9457 problem details, başarı için `{ data, meta }`. Bilinmeyen hatalar detaysız bir 500 olur ve tam sebebiyle loglanır.

> **Kaynak projelerde:** üç proje şu an üç farklı zarf kullanıyor (`{ success, status, message, data, page }`, `{ error: { code, message, details, trace_id } }` ve `{ error: { code, message, requestId, details } }`). Yukarıdaki yapı hepsinde aynı; yeni projeler REST rehberinin formatını kullanır.

## 7. Sınırları makine kontrol eder

Sadece bir dokümanda yaşayan kurallar birkaç ay içinde aşınır. Her projede, bir sınır aşıldığında CI'ı kıran otomatik bir kontrol vardır:

| Kural | Kontrol eden |
| --- | --- |
| Feature'lar birbirinin iç kısımlarını import etmez | Go: import'ları parse eden `architecture_test.go`; TS: `eslint-plugin-boundaries` + `no-restricted-imports`; Java: ArchUnit |
| Platform feature'ları import etmez | aynı kontroller |
| Veritabanı kütüphanesini sadece repository import eder | Go: mimari testteki katman kuralları; TS: `drizzle-orm`, `*.repo.ts` / `*.schema.ts` dışında yasak |
| Feature'lar arasında döngü yoktur | TS: dependency-cruiser `no-circular` ve modül seviyeleri; Go: feature'lar birbirini hiç import etmediği için imkânsız |
| Her tablonun tek bir sahibi vardır | Go: feature başına ayrı sqlc şema listesi; yabancı bir tabloya sorgu `make sqlc-check`'i kırar |
| API route'ları sözleşmeyle eşleşir | Go: router route'larını OpenAPI spec'iyle karşılaştıran bir test |

## 8. Frontend backend'i aynalar

- Web uygulamasının kullandığı her backend feature'ı için frontend'de **aynı isimde** bir feature vardır (`products` ↔ `products`). Ortak, iş dışı kod `core/` veya `shared/` altında durur.
- Frontend feature'ının tipleri backend'in request ve response DTO'larını aynalar (TypeScript monorepo'da ortak contract paketinden import edilir).
- Route guard'ları backend'in yetkilerini aynalar; ama sadece kullanıcının yapamayacağını gizlemek için. Kararı yine backend verir.

Bir frontend feature'ının yapısı [Feature Mimarisi](../frontend/react/feature-architecture.tr.md) dokümanında.

## 9. Yeni bir feature eklemek

1. Referans feature'ın klasörünü kopyalayıp yeniden adlandırın.
2. Sözleşmeyi tanımlayın: request ve response DTO'ları (varsa event payload'ları).
3. Bu feature'ın sahip olduğu tablolar için migration'ı yazın (bkz. [Persistence ve Sorgu Performansı](../backend/persistence-and-queries.tr.md)).
4. Tenant'la sınırlanmış repository, sonra use case'ler, sonra mapper, sonra transport.
5. Desteklenen her dilde mesajlarıyla feature hata kodları.
6. Composition root'ta bağlayın (varsa modül seviye listesine de ekleyin).
7. Testler: saf domain kuralları, use case'ler ve ana akış için bir entegrasyon veya HTTP testi (bkz. [Backend Testleri](../testing/backend-testing.tr.md)).
8. Aynı isimde frontend feature'ı, route'u ve çeviri key'leri.
9. Pull request açmadan önce sınır kontrolünü yerelde çalıştırın.

## 10. Gerçek projelerde görülen sapmalar ve çiğnedikleri kural

Bunlar üç proje karşılaştırılırken çıktı. Bir sonraki proje tekrar etmesin diye burada listeleniyor.

| Sapma | Kural |
| --- | --- |
| Bir use case başka bir feature'ın repository'sini inject ediyor (ya da tek bir silme operasyonu birçoğunu) | Diğer feature'ın public yüzeyini kullanın; zincirleme silmede bir event publish edin ya da her feature kendi verisini temizlesin |
| Eski feature'lar hâlâ farklı bir stil kullanıyor (controller'a doğrudan inject edilen CRUD service), yeniler use case kullanıyor | Proje başına tek stil; eski feature'ları taşıyın ya da referansı güncelleyin |
| Use case olmayan yardımcılar (finder'lar, scheduler'lar, builder'lar) `usecase` klasöründe duruyor | Onlara kendi klasörlerini veya dosya rollerini verin |
| Bir use case HTTP tipi dönüyor (`ResponseEntity`) | Use case'ler veri döner; cevabı transport katmanı kurar |
| Entity'ler tenant'larına üç farklı şekilde referans veriyor | Tek bir şekil, her yerde |
| Tenant kolonu üründeki kavramın adını taşıyor (`workspace_id`, `organization_id`) | Her tabloda `tenant_id` |
| Şema production'da `ddl-auto: update` ile yönetiliyor | Sadece migration (Flyway, goose, drizzle-kit) |
| Mapping bazen use case'te, bazen route'ta yapılıyor | Mapping her stack'te tek bir yerde yapılır |
| Sınır kuralı sunucuda var ama web uygulamasında yok | İki tarafta da aynı türden bir kontrol |
| Commit edilmiş `.env` dosyaları, hiç test çalıştırmayan CI | Bkz. [Secret'lar ve Konfigürasyon](../security/secrets-and-configuration.tr.md) ve [Backend Testleri](../testing/backend-testing.tr.md) |

## İlgili dokümanlar

- [Mimari Stil](technology-selection/architecture-style.tr.md): neden modüler monolit
- [Kod Yapısı ve Katmanlar](../backend/code-structure.tr.md)
- [Asenkron İşler, Scheduler ve Mesajlaşma](../backend/async-jobs-and-messaging.tr.md): outbox ve subscriber'lar
- [Pattern Sözlüğü](../backend/patterns.tr.md)
- [REST API Tasarımı](../api/rest/rest-api-design.tr.md)
