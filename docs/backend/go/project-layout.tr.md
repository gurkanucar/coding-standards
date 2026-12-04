# Go Proje Yapısı

[🇬🇧 English](project-layout.md) | 🇹🇷 Türkçe

Bu doküman, [Proje Yapısı](../../architecture/project-structure.tr.md) dokümanındaki ortak kuralların bir Go servisinde nasıl göründüğünü gösterir. Referans projeden türetilmiştir: Go, chi, PostgreSQL, pgx + sqlc, goose migration'ları ve transactional outbox ile kurulmuş, feature-first bir modular monolith. Tek Go modülü, tek binary, tek veritabanı. Wire formatları [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)'ne uyar; katman kurallarının genel hali [Kod Yapısı](../code-structure.tr.md) dokümanındadır.

## Klasör yapısı

```text
cmd/api/main.go                 entrypoint: load config, build logger, call app.Run
internal/
  app/                          composition root: DI, router, outbox wiring; the ONLY place features meet
  features/<feature>/           business areas (users, catalog, inventory, orders, notifications)
    module.go                   wiring only: builds the layers, exposes Handler / Service / Subscribe
    domain/                     models, filters, sentinel errors, pure rules (no I/O) + table tests
    service/                    use cases; ports.go = interfaces it needs from OTHER features
    repository/
      repository.go             the Repository interface the service depends on
      postgres.go               its implementation (postgres_<area>.go when it grows)
      db/                       sqlc output; only repository/ may import it
    handler/                    HTTP: routes.go, handlers, request decoding, list specs
    subscriber/                 only if the feature consumes events: outbox handlers calling the service
  platform/                     technical code, knows no feature
    apperr/ httpx/ listing/ opt/ trace/ logger/ config/ database/ outbox/
  contracts/events/             versioned event payloads: data only, no imports
  architecture/                 architecture_test.go: import rules, run by `make check`
db/
  migrations/                   goose, append-only (00005_inventory.sql, ...)
  queries/<feature>/            sqlc queries, one folder per feature
api/openapi.yaml                contract; a test keeps router and spec in sync
sqlc.yaml                       per-feature schema lists = table ownership
```

Bir feature altındaki her klasör ayrı bir Go package'ıdır. Böylece katmanlar arası her import hem derleyici hem de mimari testi tarafından görülebilir.

## Feature içindeki dosya ve klasörlerin rolleri

| Yol | Rol | Import edebilir |
| --- | --- | --- |
| `module.go` | repository → service → handler bağlantısını kurar; başka feature'lardan ihtiyaç duyulan `Deps`'i tanımlar | kendi feature'ının tüm katmanları, `platform` |
| `domain/model.go` | Tipler, enum'lar, sentinel hatalar (`ErrNotFound = apperr.NotFound(...)`) | `platform/apperr`, stdlib |
| `domain/<rule>.go` | Saf kurallar: durum makinesi, fiyatlama, doğrulama; fake olmadan table test'lerle test edilir | yukarıdakiyle aynı; DB, HTTP veya pgx yok |
| `service/` | Use case'ler: yükle, kontrol et, kaydet, publish et, logla; transaction'ların sahibi | `domain`, `repository` (sadece interface), `contracts`, `platform` |
| `service/ports.go` | Bu feature'ın başka feature'lardan beklediği dar interface'ler (`ProductReader`) | sadece stdlib tipleri |
| `repository/repository.go` | Domain tipleriyle yazılmış `Repository` interface'i | `domain`, `platform/listing` |
| `repository/postgres.go` | Implementasyon; sqlc satırlarını domain tiplerine çevirir; `var _ Repository = (*Postgres)(nil)` | `repository/db`, `platform/database`, pgx |
| `repository/db/` | sqlc tarafından üretilir; elle düzenlenmez | pgx |
| `handler/routes.go` | Feature'ın tüm route'larını içeren `chi.Router`; `internal/app` mount eder | `service`, `domain`, `platform/httpx`, `platform/listing` |
| `handler/<use_case>.go` | İsteği decode eder, service'i çağırır, status/header/body yazar | yukarıdakiyle aynı |
| `subscriber/` | `contracts/events`'ten bir event'i decode edip service'i çağırır | `service`, `contracts`, `platform/outbox` |
| `*_test.go` | Kodun yanında: domain table test'leri, fake `Repository` ile service test'leri | — |

Bir service büyüdüğünde şu sırayla bölünür: aynı package içinde dosyalara (`service_user.go`, `service_role.go`), saf kuralların `domain/`'e taşınması, her use case için bir dosya (`place_order.go` hem `service/` hem `handler/` içinde) ve son olarak bir alt alan kendi tablolarına kavuştuğunda yeni bir feature (inventory, catalog'dan böyle ayrıldı).

## İstek akışı

`POST /api/v1/orders` şu adımlardan geçer.

```mermaid
sequenceDiagram
  participant C as İstemci
  participant H as handler.PlaceOrder
  participant UC as PlaceOrder use case
  participant P as ProductReader (catalog)
  participant R as orders repository
  participant S as StockReserver (inventory)
  participant E as outbox
  C->>H: POST /api/v1/orders
  H->>H: httpx.Decode (hatalı body'de 400/413)
  H->>UC: Execute(ctx, input)
  UC->>UC: domain.ValidatePlaceOrder
  UC->>P: ActivePrices(ids)
  critical uc.tx.WithinTx
    UC->>R: Create(userID, total, lines)
    UC->>S: Reserve(orderID, lines)
    UC->>E: Publish(OrderPlaced)
  option Reserve başarısız
    S-->>UC: 409 INSUFFICIENT_STOCK, order insert'ü de geri alınır
  end
  UC-->>H: OrderDetail veya hata
  H-->>C: 201 + Location, ETag (hatalar httpx.Handle ile)
```

1. **Entrypoint ve composition root.** `main` config'i yükleyip `app.Run`'ı çağırır; `build` her modülü dependency sırasıyla oluşturur ve diğer feature'ların service'lerini interface olarak içeri verir.

```go
func build(cfg config.Config, log *slog.Logger, pg *database.DB) (http.Handler, *outbox.Outbox) {
	bus := outbox.New(pg, log, outbox.Config{PollInterval: cfg.OutboxPollInterval})

	usersMod := users.New(pg, log)
	catalogMod := catalog.New(pg, log)
	inventoryMod := inventory.New(pg, log, catalogMod.Service)
	ordersMod := orders.New(pg, log, orders.Deps{
		Users: usersMod.Service, Products: catalogMod.Service,
		Stock: inventoryMod.Service, Events: bus,
	})
	inventoryMod.Subscribe(bus)

	return NewRouter(log, pg, []mount{
		{"/orders", ordersMod.Handler.Routes()},
		{"/inventory", inventoryMod.Handler.Routes()},
	}), bus
}
```

2. **Route.** `handler/routes.go` her route'u tek bir handler'a bağlar; `httpx.Handle` dönen hatayı hata cevabına çevirir.

```go
func (h *Handler) Routes() chi.Router {
	r := chi.NewRouter()
	r.Get("/", httpx.Handle(h.ListOrders))
	r.Post("/", httpx.Handle(h.PlaceOrder))
	r.Post("/{id}/cancel", httpx.Handle(h.CancelOrder))
	return r
}
```

3. **Handler.** Katı decode (bilinmeyen alan, yanlış tip, 1 MiB üstü → 400/413), use case'i çağırma, sonucu cevaba dönüştürme.

```go
func (h *Handler) PlaceOrder(w http.ResponseWriter, r *http.Request) error {
	var req placeOrderRequest
	if err := httpx.Decode(w, r, &req); err != nil {
		return err
	}
	o, err := h.uc.PlaceOrder.Execute(r.Context(), req.toInput())
	if err != nil {
		return err
	}
	w.Header().Set("Location", fmt.Sprintf("/api/v1/orders/%d", o.ID))
	httpx.SetETag(w, o.Version)
	httpx.JSON(w, http.StatusCreated, httpx.Data(toOrderResponse(o)))
	return nil
}
```

4. **Use case.** Önce saf doğrulama, ardından port'lar üzerinden diğer feature'lardan okuma, sonra sipariş, stok rezervasyonu ve event için tek bir transaction.

```go
func (uc *PlaceOrder) Execute(ctx context.Context, in PlaceOrderInput) (domain.OrderDetail, error) {
	if errs := domain.ValidatePlaceOrder(in.UserID, in.Items); len(errs) > 0 {
		return domain.OrderDetail{}, apperr.Validation("validation failed", errs...)
	}
	prices, err := uc.products.ActivePrices(ctx, domain.ProductIDs(in.Items))
	if err != nil {
		return domain.OrderDetail{}, err
	}
	lines, total, errs := domain.PriceItems(in.Items, prices)
	if len(errs) > 0 {
		return domain.OrderDetail{}, apperr.Validation("validation failed", errs...)
	}
	var order domain.Order
	err = uc.tx.WithinTx(ctx, func(ctx context.Context) error {
		o, err := uc.repo.Create(ctx, in.UserID, total, lines)
		if err != nil {
			return err
		}
		if err := uc.stock.Reserve(ctx, o.ID, domain.Quantities(lines)); err != nil {
			return err // 409 INSUFFICIENT_STOCK rolls back the order insert too
		}
		order = o
		return uc.events.Publish(ctx, events.OrderPlaced, events.OrderPlacedV1{OrderID: o.ID, UserID: o.UserID})
	})
	return domain.OrderDetail{Order: order, Items: lines}, err
}
```

5. **Repository.** Bağlantıyı her zaman `pg.Conn(ctx)`'ten ister; böylece `WithinTx` içinde çağıranın transaction'ını kullanır. sqlc satırları burada domain tiplerine çevrilir ve package dışına çıkmaz.

```go
type Postgres struct{ pg *database.DB }

var _ Repository = (*Postgres)(nil) // compile-time check

func (r *Postgres) q(ctx context.Context) *db.Queries { return db.New(r.pg.Conn(ctx)) }

func (r *Postgres) Get(ctx context.Context, id int64) (domain.Order, error) {
	o, err := r.q(ctx).GetOrder(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Order{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Order{}, fmt.Errorf("get order: %w", err)
	}
	return toOrder(o), nil
}
```

## Diğer feature'larla konuşmak

Bir feature başka bir feature'ı veya `internal/app`'i asla import etmez. Sınırı geçmenin üç yolu vardır:

| İhtiyaç | Mekanizma | Örnek |
| --- | --- | --- |
| Hemen okuma | Tüketen taraf `service/ports.go` içinde dar bir interface tanımlar; `internal/app` sağlayıcının `*Service`'ini enjekte eder | orders → `ProductReader.ActivePrices` |
| Hemen yazma, aynı sonuç | Sağlayıcının metodu `WithinTx` üzerinden çağıranın transaction'ına katılır | orders → `StockReserver.Reserve` |
| Sonra tepki verme | Transaction içinde outbox üzerinden event publish edilir; diğer feature subscribe olur | `OrderCancelled` → inventory stoğu serbest bırakır |

```go
// orders/service/ports.go: owned by the consumer, primitives and maps only
type ProductReader interface {
	ActivePrices(ctx context.Context, ids []int64) (map[int64]int64, error)
}

// StockReserver must join the caller's transaction.
type StockReserver interface {
	Reserve(ctx context.Context, orderID int64, lines map[int64]int32) error
}
```

Event'ler: payload'lar `internal/contracts/events` içinde, versiyonlu bir topic ile (`orders.order_cancelled.v1`) durur; yayımlanmış bir versiyon değiştirilmez, onun yerine `..._v2` eklenir. `Publish` transaction dışında çalışmayı reddeder; böylece event ancak ve ancak durum değişikliği commit edilirse commit edilir. Her subscriber'ın kendi satırı vardır ve kendi başına retry eder.

```go
func Register(bus Bus, svc *service.Service) {
	bus.Subscribe(events.OrderCancelled, "inventory.release_reservation",
		func(ctx context.Context, e outbox.Event) error {
			var ev events.OrderStatusChangedV1
			if err := e.Decode(&ev); err != nil {
				return err
			}
			return svc.ReleaseReservation(ctx, ev.OrderID) // must be idempotent
		})
}
```

Tablolar: her tablonun tek bir sahibi feature vardır. Feature'lar arası kolonlar (`order_items.product_id`) foreign key'i olmayan mantıksal referanslardır ve hiçbir sorgu başka bir feature'ın tablosuyla join yapmaz. `sqlc.yaml` bunu her feature'a sadece kendi migration'larını vererek zorlar:

```yaml
sql:
  - engine: postgresql
    schema: [db/migrations/00005_inventory.sql]
    queries: db/queries/inventory
    gen: { go: { package: db, out: internal/features/inventory/repository/db, sql_package: pgx/v5 } }
  - engine: postgresql
    schema: [db/migrations/00003_orders.sql, db/migrations/00006_orders_lifecycle.sql]
    queries: db/queries/orders
    gen: { go: { package: db, out: internal/features/orders/repository/db, sql_package: pgx/v5 } }
```

`db/queries/orders` içinde `stock_levels`'a dokunan bir sorgu `make sqlc-check`'te kırılır. Sorgular hakkında daha fazlası [Persistence ve Sorgular](../persistence-and-queries.tr.md) dokümanında, outbox semantiği [Asenkron İşler ve Mesajlaşma](../async-jobs-and-messaging.tr.md) dokümanındadır.

## Platform / infra: orada neler durur

`internal/platform` sadece teknik kod içerir. Feature'ları, `app`'i veya `contracts`'ı import etmez.

| Package | İçerik |
| --- | --- |
| `apperr` | Tipli `*Error{Status, Code, Message, Details}`, constructor'lar (`NotFound`, `Validation`, `Conflict`), bilinmeyen hataları 500'e çeviren `From(err)` |
| `httpx` | `Handle` (hata dönen handler'lar), katı `Decode`, `JSON`, `WriteError`, `PathID`, ETag / `If-Match` yardımcıları, middleware |
| `listing` | Liste sorgularının ayrıştırılması: sayfa, boyut, tie-breaker'lı sıralama whitelist'i, tipli filtreler, `Result[T]` |
| `opt` | PATCH için `opt.Field[T]`: gönderilmedi / null / değer |
| `database` | pgx pool, dıştaki transaction'a katılan `WithinTx`, `Conn(ctx)`, unique/check ihlali yardımcıları |
| `outbox` | `Publish`, satırları `FOR UPDATE SKIP LOCKED` ile alan dispatcher, her handler bir savepoint içinde, backoff ile retry ve ardından `dead`, advisory lock altında retention temizliği |
| `trace`, `logger`, `config` | Context'te trace id ve `X-Trace-ID` header'ı, slog kurulumu, env tabanlı config |

## Hatalar ve cevaplar

Feature'lar hata döner; hatayı sadece `httpx` yazar. Her feature kendi sentinel hatalarını `domain/model.go` içinde tanımlar:

```go
var (
	ErrNotFound         = apperr.NotFound("order not found")
	ErrConcurrentUpdate = apperr.New(409, "CONCURRENT_UPDATE", "order was modified concurrently; reload and retry")
	ErrVersionMismatch  = apperr.PreconditionFailed("order version does not match If-Match")
)
```

`httpx.Handle` dönen her hatayı tek bir yere gönderir; orası da REST rehberinin istediği gibi RFC 9457 problem+json yazar. Bilinmeyen hatalar sadece trace id içeren opak bir 500'e dönüşür; asıl sebep log'a gider.

```go
func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	ae := apperr.From(err)
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(ae.Status)
	_ = json.NewEncoder(w).Encode(problem{
		Type:     "https://errors.example.com/" + strings.ToLower(ae.Code),
		Title:    http.StatusText(ae.Status),
		Status:   ae.Status,
		Code:     ae.Code,
		Detail:   ae.Message,
		Instance: r.URL.Path,
		TraceID:  trace.ID(r.Context()),
		Errors:   ae.Details, // [{field, code, message}]
	})
}
```

Başarılı cevaplar `{ data, meta }` kullanır. Listeler zaten bu şekle sahip olan `listing.Result[T]` döner; tekil kayıtlar `httpx.Data(v)` ile sarılır.

> **Kaynak projede:** hatalar şu an `application/json` ile `{"error":{"code","message","details","trace_id"}}` olarak ve küçük harfli kodlarla (`not_found`) yazılıyor, liste meta'sı `page_size`/`total` kullanıyor ve tekil kayıtlar `data` sarmalayıcısı olmadan dönüyor. Yeni servisler yukarıdaki formatı kullanır; yapı değişmez, sadece `httpx.WriteError`, `httpx.JSON` ve `listing.Meta` değişir.

## Tenancy

Referans proje single-tenant'tır. Multi-tenant bir serviste aynı yapı korunur ve şunlar eklenir (önerilir):

- `platform/httpx` içindeki auth middleware'i token'daki tenant id'yi `ctx`'e koyar (`tenant.From(ctx)`); bu değer asla URL'den veya body'den gelmez.
- Her repository metodu tenant'ı `ctx`'ten okur ve her sorguya geçirir; her sqlc sorgusunda `WHERE tenant_id = $1` bulunur.
- Feature'lar arası port'lar ve event payload'ları `TenantID` taşır; subscriber'lar service'i çağırmadan önce onu `ctx`'e geri koyar.

```sql
-- name: GetOrder :one
SELECT * FROM orders WHERE tenant_id = $1 AND id = $2;
```

Başka bir tenant'a ait kayıt 403 değil, her zaman 404 döner.

## Sınırları zorlamak

`internal/architecture/architecture_test.go`, import'ları `go/parser` ile ayrıştırır ve `make check` içinde çalışır (kısaltılmış):

```go
var forbidden = map[string][]string{
	"domain":     {"service", "repository", "handler", "subscriber"},
	"service":    {"handler", "subscriber"}, // may use repository.Repository, never repository/db
	"repository": {"service", "handler", "subscriber"},
	"handler":    {"repository", "subscriber"},
	"subscriber": {"repository", "handler"},
}

var domainMayNotImport = []string{"/internal/platform/database", "/internal/platform/httpx",
	"/internal/platform/outbox", "/internal/platform/listing", "net/http", "github.com/jackc/"}

func TestFeatureBoundaries(t *testing.T) {
	for _, i := range imports(t, "../features") {
		own, _ := featureAndLayer(i.file)
		if k := strings.Index(i.path, featuresSeg); k >= 0 {
			if other, _ := featureAndLayer(i.path[k+1:] + "/x.go"); other != own {
				t.Errorf("%s imports %s: cross-feature import", i.file, i.path)
			}
		}
	}
}
```

Aynı dosyadaki diğer test'ler: sqlc tipleri (`repository/db`) sadece `repository/` içinde, platform hiçbir feature/app/contracts'ı import etmez, contracts hiçbir iç package'ı import etmez. `make check` ayrıca `sqlc diff`, `gofmt`, `go vet`, race test'leri ve OpenAPI route test'ini de çalıştırır.

"Service HTTP'yi görmez" kuralı dokümante edilmiş ama henüz test edilmiyor. `TestLayerBoundaries` içinde, domain kuralının yanına eklenir:

```go
var serviceMayNotImport = []string{"net/http", "/internal/platform/httpx"}

if layer == "service" {
	for _, bad := range serviceMayNotImport {
		if strings.Contains(i.path, bad) {
			t.Errorf("%s imports %s: service must not depend on HTTP", i.file, i.path)
		}
	}
}
```

Projede CI dosyası yok. Önerilen minimal GitHub Actions workflow'u (`.github/workflows/ci.yml`):

```yaml
name: ci
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with: { go-version-file: go.mod }
      - run: make check
```

Integration test'leri (`//go:build integration`, gerçek Postgres) [Backend Testleri](../../testing/backend-testing.tr.md) dokümanında anlatılır.

## Yeni bir feature eklemek

- [ ] `module.go`, `domain/`, `service/`, `repository/`, `handler/` ile `internal/features/<feature>/` oluştur (`subscriber/` sadece event tüketiyorsa).
- [ ] `db/migrations/` içine bir goose migration'ı ekle (yeni dosya; uygulanmış olanı asla düzenleme); başka feature'ların tablolarına FK verme.
- [ ] `sqlc.yaml`'a sadece bu feature'ın migration'larını içeren bir `sql:` girdisi ekle; sorguları `db/queries/<feature>/` içine yaz; `make sqlc` çalıştır.
- [ ] `domain/model.go`: tipler ve feature'a özel kodlu sentinel hatalar; table test'li saf kurallar.
- [ ] `repository/repository.go` interface'i + `var _ Repository = (*Postgres)(nil)` içeren `postgres.go`.
- [ ] `service/`: use case'ler; başka feature'lardan beklenenleri `ports.go`'ya koy; çok adımlı yazmaları `WithinTx` ile sar; `Publish`'i sadece onun içinde çağır.
- [ ] `handler/routes.go` + handler'lar; liste endpoint'leri sıralama whitelist'i ile `listing` kullanır.
- [ ] `internal/app/app.go` içinde bağla (graf döngüsüz kalsın) ve route'ları mount et.
- [ ] Yeni event'ler: `contracts/events`'e versiyonlu bir payload ekle; subscriber isimleri `<feature>.<purpose>` olur.
- [ ] `api/openapi.yaml`'ı güncelle; `make check` çalıştır.

## İsimlendirme kuralları

| Öğe | Kural | Örnek |
| --- | --- | --- |
| Feature klasörü / package | küçük harf, çoğul isim | `orders`, `inventory` |
| Katman package'ları | sabit isimler | `domain`, `service`, `repository`, `handler`, `subscriber` |
| Use case dosyası | snake_case fiil, `service/` ve `handler/` içinde aynı isim | `place_order.go`, `cancel_order.go` |
| Use case tipi | fiil ifadesi + `Execute` metodu | `PlaceOrder.Execute` |
| Service girdisi | `service/` içinde `<UseCase>Input` | `PlaceOrderInput` |
| Request / response DTO | export edilmez, `handler/` içinde | `placeOrderRequest`, `orderResponse` |
| Port interface'i | yetenek + `-er` / `Reader` | `ProductReader`, `StockReserver`, `TxRunner` |
| Sentinel hata | `Err` + ne olduğu | `ErrNotFound`, `ErrConcurrentUpdate` |
| Hata kodu | UPPER_SNAKE_CASE | `INSUFFICIENT_STOCK` |
| Migration | 5 haneli sıra + feature | `00005_inventory.sql` |
| Event topic / payload | `<feature>.<event>.v<N>` / `<Event>V<N>` | `orders.order_placed.v1` / `OrderPlacedV1` |
| Subscriber ismi | `<feature>.<purpose>` | `inventory.release_reservation` |

## Kaçınılması gereken sapmalar

- **Port'ları dağıtma.** Başka feature'lardan beklenen interface'ler tek bir tane bile olsa `service/ports.go`'ya konur (bazı feature'lar bunları `service.go`'nun başında tanımlıyor). `TxRunner` da oraya aittir.
- **Girdi DTO'larını üç yere koyma.** Request DTO'ları `handler/` içinde decode edilir, service girdi struct'ları `service/` içinde durur, `domain/` sadece domain tiplerini ve kurallarını tutar. `domain/` içindeki bir `NewProduct` ya da body'den doğrudan decode edilen JSON tag'li bir `PlaceOrderInput`, wire formatını use case'e bağlar.
- **Domain tiplerini varsayılan olarak JSON diye dönme.** Bugün domain struct'ları `json` tag'leri taşıyor ve doğrudan yazılıyor. Şekiller aynı kaldığı sürece sorun yok; wire şekli farklılaştığı anda (alan adı değişti, bir kolon gizlenecek, camelCase gerekiyor) `handler/` içinde bir response tipine map'le.
- **Bir kuralı sadece yazıda bırakma.** `AGENTS.md`'de olup testi olmayan bir kural (örneğin "service HTTP import etmez") zamanla bozulur; onu `architecture_test.go`'ya ekle.
- **`make check`'in lokalde çalıştırılmasına güvenme.** Her push ve pull request'te CI'da çalıştır.
- **İkinci bir hata veya liste formatı icat etme.** Her şey `httpx.WriteError` ve `listing.Result` üzerinden geçer.
