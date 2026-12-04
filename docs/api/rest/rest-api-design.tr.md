# REST API Tasarım Rehberi

[🇬🇧 English](rest-api-design.md) | 🇹🇷 Türkçe

## 1. Amaç ve temel ilkeler

Bu rehber, hangi dilde veya framework'te yazılırsa yazılsın, bir HTTP/JSON API'sinin nasıl tasarlanacağını tanımlar. Amaç, aynı ekipten çıkan her API'nin aynı şekilde davranması ve istemcinin bir kez öğrendiğini her yerde kullanabilmesidir. Örneklerde alandan bağımsız bir sipariş sistemi (`orders`, `customers`, `products`) kullanılır.

Rehber sekiz ilkeye dayanır:

1. **Sözleşme önerilir.** API'nin bir OpenAPI sözleşmesi olması önerilir ama zorunlu değildir. Sözleşme önce yazılabilir (contract-first) ya da koddan üretilebilir (code-first). Sözleşme varsa gerçek davranışla aynı olmalıdır (bölüm 15).
2. **HTTP'nin kendi anlamını kullan.** Başarı ve hata status koduyla, cache ETag ile, tekrar güvenliği metotla ifade edilir. Bunlar body içinde yeniden icat edilmez.
3. **Tutarlılık zekâdan önemlidir.** Aynı problem her endpoint'te aynı şekilde çözülür: aynı zarf, aynı hata formatı, aynı pagination, aynı isimlendirme.
4. **Makine için kod, insan için mesaj.** Her hata ve uyarının sabit bir `code` alanı vardır. İstemci mantığı bu koda dayanır; metin sadece gösterim içindir.
5. **Sınırsız hiçbir şey yoktur.** Her listede pagination ya da yapısal bir üst sınır vardır; her dosyanın, her batch işlemin bir limiti vardır. Verinin tamamı gerekiyorsa amaca özel ayrı bir endpoint açılır (bölüm 7).
6. **Doğrulanmamış girdi yoktur.** İstekteki her alan (body, query, path, header) sunucuda, tipine ve iş kuralına uygun sınırlarla doğrulanır. Doğrulanmadan içeri giren alan kalmaz (bölüm 9).
7. **Sızdırma.** Hatalar iç yapıyı (stack trace, SQL, başka tenant'ın verisinin varlığı) dışarı vermez.
8. **Geriye uyumluluk önerilir.** Yayımlanmış bir sözleşmeyi kırmak yerine genişletmek tercih edilir. Kırıcı değişiklik gerekiyorsa bilinçli yapılır; ne zaman yeni versiyon gerektiği bölüm 14'te anlatılır.

**Bu rehberdeki kelimeler:** *Zorunlu* yazan kurallara istisnasız uyulur. *Önerilir* yazan kurallardan ancak gerekçesi yazılı olarak sapılabilir.

## 2. URL ve kaynak tasarımı

URL bir **kaynağı** (isim) gösterir; ne yapılacağını HTTP metodu söyler.

| Kural | Doğru | Yanlış |
| --- | --- | --- |
| Çoğul isim | `/orders` | `/order`, `/getOrders` |
| kebab-case yol | `/order-items` | `/orderItems`, `/order_items` |
| camelCase JSON alanı | `createdAt`, `totalAmount` | `created_at`, `TotalAmount` |
| UPPER\_SNAKE\_CASE enum değeri | `"status": "IN_TRANSIT"` | `"in_transit"`, `"InTransit"`, `"IN-TRANSIT"` |
| Fiil URL'de yok (CRUD için) | `DELETE /orders/42` | `POST /orders/42/delete` |
| En fazla bir seviye iç içe | `/orders/42/items` | `/customers/7/orders/42/items/3` |
| Sona eğik çizgi yok | `/orders` | `/orders/` |

**Neden enum değerleri büyük harf?** Hata kodları da (`ORDER_ALREADY_SHIPPED`) aynı biçimde yazılır; böylece API'deki bütün sabit değerler tek bir yazım kuralına uyar. Ayrıca bu yazım Java, Kotlin ve C# enum adlarıyla birebir eşleşir ve ek bir dönüşüm (`@JsonValue` gibi) gerektirmez. Alan adları camelCase kalır; sadece değerler büyük harftir.

**İç içe yollar:** Alt kaynak listelenirken ve oluşturulurken ebeveyninin altında durur (`GET/POST /orders/42/items`). Oluştuktan sonra kendi kök yoluyla erişilir (`GET/PATCH/DELETE /order-items/9`). Böylece URL'ler kısa kalır ve tekil kaynağa ulaşmak için ebeveynin ID'sini bilmek gerekmez.

**Durum geçişleri (action endpoint'leri):** Bir kaynağın bir durum makinesi varsa (taslak → onayda → onaylandı), her geçiş kendi fiil alt yoluyla ve `POST` ile çağrılır:

```http
POST /orders/42/confirm
POST /orders/42/cancel
POST /orders/42/ship
```

`PATCH /orders/42 { "status": "SHIPPED" }` kullanılmaz. Her geçişin kendine ait yetki kuralı, ön koşulu, isteğe bağlı body'si (iptal gerekçesi gibi) ve yan etkisi (mail, stok, muhasebe kaydı) vardır. Bunları tek bir `status` alanının arkasına saklamak hem authorization'ı hem de sözleşmeyi bulanıklaştırır.

**Kaynak olmayan işlemler:** Hesaplama veya arama gibi bir kaynağa bağlanmayan işlemler fiil isimli bir kök yol alır ve `POST` kullanır: `POST /price-quotes`, `POST /search`. Mümkünse işlem bir kaynak olarak modellenir: "fiyat hesapla" yerine "fiyat teklifi oluştur".

**Tenant bilgisi URL'de yer almaz.** Kullanıcının hangi şirkete ait olduğu token'dan okunur. `/companies/5/orders` gibi bir yapı, başka bir şirketin ID'sini deneme kapısı açar.

## 3. HTTP metotları

Her metodun anlamı sabittir; istemciler, proxy'ler ve retry mekanizmaları bu anlama göre davranır.

| Metot | Kullanım | Başarılı cevap | Idempotent |
| --- | --- | --- | --- |
| GET | Okuma; yan etkisi olmaz | 200, 304 | Evet |
| POST | Oluşturma, action, asenkron iş başlatma | 201, 200, 202 | Hayır (`Idempotency-Key` ile güvenli hale gelir) |
| PUT | Kaynağı tamamen değiştirme veya upsert | 200, 201 | Evet |
| PATCH | Kısmi güncelleme | 200 | Hayır |
| DELETE | Silme | 204 | Evet |

**PUT ile PATCH arasındaki fark:** PUT ile gönderilmeyen alan varsayılan değerine döner; PATCH ile gönderilmeyen alan olduğu gibi kalır. PUT, istemcinin kaynağın tamamını bildiği durumlar için uygundur (kullanıcı ayarları, bir N-N ilişkisinin pivot kaydı). Genel güncellemeler için PATCH kullanılır.

**PATCH formatı: JSON Merge Patch (RFC 7396).** İçerik tipi `application/merge-patch+json` olur. Üç kuralı vardır:

- Gönderilmeyen alan değişmez.
- `null` gönderilen alan temizlenir.
- Boş body (`{}`) 422 döner; sözleşmede `minProperties: 1` ile belirtilir.

```http
PATCH /orders/42
Content-Type: application/merge-patch+json
If-Match: "7"

{ "note": null, "shippingAddress": { "line2": "Daire 4" } }
```

Bu istek `note` alanını temizler, adresin sadece `line2` alanını günceller ve diğer her şeye dokunmaz.

**DELETE idempotent davranır.** Önerilen davranış, zaten silinmiş bir kaydı tekrar silmeye çalışan isteğe 404 dönmektir; ama ikinci çağrı hiçbir şeyi bozmaz. "Session'ı kapat" veya "bildirimi okundu yap" gibi işlemler ise her zaman 204 döner; işlem zaten yapılmış olsa bile.

**GET hiçbir şeyi değiştirmez.** Bir GET isteği kayıt oluşturmaz, sayaç artırmaz, durum değiştirmez. Tarayıcılar, crawler'lar ve cache'ler GET'i istedikleri kadar tekrarlayabilir.

## 4. Status kodları

Status kodu hatanın **kategorisini** söyler; hatanın kendisini body'deki `code` alanı söyler. HTTP'de "stok yetersiz" ya da "kredi limiti aşıldı" diye bir kod yoktur ve olmasına gerek yoktur:

```text
409 Conflict  +  "code": "INSUFFICIENT_STOCK"
 ↑ kategori        ↑ asıl hata
```

### Kullanılan kodlar

| Kod | Ne zaman |
| --- | --- |
| 200 OK | Başarılı okuma, güncelleme veya action (body ile) |
| 201 Created | Kayıt oluşturuldu; `Location` header'ı ve oluşturulan kayıt döner |
| 202 Accepted | İş queue'ya alındı, henüz bitmedi; `Location` ile takip edilir |
| 204 No Content | Başarılı, dönecek body yok |
| 302 Found | Dosya indirme; imzalı storage URL'ine redirect |
| 304 Not Modified | `If-None-Match` eşleşti, veri değişmedi |
| 400 Bad Request | İstek ayrıştırılamadı: bozuk JSON, yanlış tipte query parametresi, sınır dışı `size`, bilinmeyen sıralama alanı |
| 401 Unauthorized | Kimlik yok, geçersiz ya da süresi dolmuş |
| 402 Payment Required | Plan veya ücret limiti (isteğe bağlı; 403 de seçilebilir, yeter ki tutarlı olsun) |
| 403 Forbidden | Kimlik doğru ama bu işlem için yetki yok |
| 404 Not Found | Kaynak yok **veya kullanıcının görmeye yetkisi olmayan bir tenant'a ait** |
| 405 Method Not Allowed | Yol var ama bu metodu desteklemiyor; `Allow` header'ı döner |
| 409 Conflict | Veri doğru ama kaynağın şu anki durumu işleme izin vermiyor |
| 410 Gone | Kaynak vardı ama artık kullanılamaz (süresi dolmuş link, davet, export) |
| 412 Precondition Failed | `If-Match` eşleşmedi; kayıt siz okuduktan sonra değişmiş |
| 413 / 415 | Dosya veya body çok büyük / desteklenmeyen içerik tipi |
| 422 Unprocessable Content | JSON geçerli ama doğrulamaya veya iş kuralına uymuyor |
| 428 Precondition Required | Bu işlem için `If-Match` zorunlu ama gönderilmedi |
| 429 Too Many Requests | Rate limit veya kota; `Retry-After` header'ı döner |
| 500 Internal Server Error | Beklenmeyen hata; sadece `traceId` döner |
| 502 / 503 / 504 | Bağımlı servis hatası / geçici olarak kullanılamaz (`Retry-After` ile) / timeout |

### Business hataları için karar ağacı

Bir iş kuralı ihlali için kod seçerken soruları sırayla sor; ilk "evet" cevabı kodu belirler:

1. Kimlik belli değil mi? → **401**
2. Bu kullanıcının bu işi yapmaya hakkı yok mu? → **403** (`SELF_APPROVAL_FORBIDDEN`, `EMAIL_NOT_VERIFIED`)
3. Kaynak yok ya da kullanıcı onu göremiyor mu? → **404**
4. Gönderilen veri kurala aykırı mı? Aynı istek başka bir veriyle gelse geçer miydi? → **422** (`PRODUCT_DISCONTINUED`, `DELIVERY_DATE_IN_PAST`)
5. Veri doğru ama kaynağın **şu anki durumu** izin vermiyor mu? Aynı istek başka bir zamanda geçebilir miydi? → **409** (`ORDER_ALREADY_SHIPPED`, `INSUFFICIENT_STOCK`)
6. Kota veya hız sınırına mı takıldı? → **429**
7. Ücretli plan sınırına mı takıldı? → **402** veya **403**

Pratikte business hatalarının neredeyse tamamı 403, 409 ve 422 kategorilerine düşer.

### Sık karıştırılan çiftler

**400 ile 422:** Body veya parametre ayrıştırılamıyorsa (bozuk JSON, sayı beklenen yerde metin, `size=500`) 400 döner. Ayrıştırıldı ama içerik kurala uymuyorsa (zorunlu alan eksik, tutar negatif, tarih geçmişte) 422 döner. Ayrımın faydası: 400 genelde istemci kodunda bir hatadır, 422 ise kullanıcıya form üzerinde gösterilecek bir durumdur.

**409 ile 422:** Soru "veri mi yanlış, zamanlama mı?" Siparişi iptal etmek isteyen kullanıcının isteği doğrudur ama sipariş kargoya verilmişse 409 alır. Aynı kullanıcı geçmiş bir teslim tarihi gönderirse, zamanı ne olursa olsun 422 alır.

**401 ile 403:** 401 "seni tanımıyorum", 403 "seni tanıyorum ama izin vermiyorum" demektir. 401 alan istemci token yeniler veya giriş ekranına yönlendirir; 403 alan istemci tekrar denemez.

**403 ile 404:** Kullanıcının bir kaynağın **varlığını bilmemesi** gerekiyorsa (başka tenant'ın verisi) 404 döner. Varlığını görebiliyor ama üzerinde işlem yapamiyorsa 403 döner.

### Yasaklar

- **Uydurma status kodu kullanılmaz** (460, 499, 7xx). HTTP sadece 100–599 aralığını tanımlar. Bilinmeyen kodlar bazı istemcilerde exception fırlatır, bazılarında başarılı sayılır. Gateway'ler bu kodları 502'ye çevirebilir ve monitoring hata oranını yanlış hesaplar.
- **`200` ile birlikte `{ "success": false }` dönülmez.** Cache, retry, log ve kod üreticilerin hepsi bu isteği başarılı sanır.
- **Her şey için 400 dönülmez.** Yanlış sayılmaz ama istemciye hiç bilgi vermez.

## 5. Başarılı response yapısı

Başarılı her cevap aynı zarfı kullanır: `{ "data": ..., "meta": ... }`. Hatalar bu zarfı kullanmaz; RFC 9457 Problem formatında döner (bölüm 6). Başarıyı veya hatayı body değil, status kodu söyler.

| Alan | Zorunlu | İçerik |
| --- | --- | --- |
| `data` | Evet | Tekil kayıt (nesne), liste (dizi) ya da işlem sonucu |
| `meta` | Hayır | Pagination bilgisi, toplamlar, rapor üretim zamanı, `notice` |
| `meta.notice` | Hayır | İstemcinin kendi başına bilemeyeceği tek bir uyarı veya bilgi mesajı |

### Tekil kayıt

```http
GET /orders/42
```

```json
{
  "data": {
    "id": 42,
    "status": "CONFIRMED",
    "total": { "amount": "1250.50", "currency": "TRY" },
    "createdAt": "2026-11-20T09:30:00Z"
  }
}
```

### Liste

```json
{
  "data": [ { "id": 42, "...": "..." }, { "id": 41, "...": "..." } ],
  "meta": { "page": 1, "size": 20, "totalItems": 137, "totalPages": 7 }
}
```

### Boş liste

Boş liste bir hata değildir: **200** döner, **404 dönmez**. "Kayıt bulunamadı" yazısını istemci `data.length === 0` kontrolüyle kendisi gösterir.

```json
{ "data": [], "meta": { "page": 1, "size": 20, "totalItems": 0, "totalPages": 0 } }
```

Filtre yüzünden mi boş, hiç kayıt olmadığı için mi boş ayrımı arayüzde önemliyse ("Henüz siparişiniz yok" ile "Bu filtreye uyan sipariş yok" farkı), `meta` alanına `"filtered": true` eklenebilir. Tekil bir kayıt (`GET /orders/42`) bulunamadığında ise 404 döner; bu gerçek bir hatadır.

### Backend'den mesaj: `meta.notice`

"Kayıt eklendi" gibi her başarıda gösterilen mesajlar UI metnidir ve istemciye aittir. İstemci hangi işlemi yaptığını bilir; metni kendi i18n dosyasından üretir. Backend'in her cevaba mesaj koyması, aynı metnin hem sunucuda hem istemcide yazılması ve senkron tutulması demektir.

Backend'den gelen mesaj sadece istemcinin **kendi başına bilemeyeceği** bir şey olduğunda anlamlıdır: bir uyarı, bir yan etki, kısmen gerçekleşen bir şey. Bunun yeri `meta.notice` alanıdır:

```http
POST /orders/42/confirm
```

```json
{
  "data": { "id": 42, "status": "CONFIRMED" },
  "meta": {
    "notice": {
      "code": "STOCK_LOW",
      "level": "WARNING",
      "message": "Ürünün stokta 2 adedi kaldı.",
      "field": "items[0].productId"
    }
  }
}
```

| Alan | Açıklama |
| --- | --- |
| `code` | Zorunlu, sabit. İstemci i18n key'i olarak kullanır. |
| `level` | `INFO`, `WARNING` veya `SUCCESS`. Hata için notice kullanılmaz; hata 4xx/5xx döner. |
| `message` | `Accept-Language` header'ına göre çevrilmiş varsayılan metin. İstemci kendi çevirisini bulamazsa bunu gösterir. |
| `field` | İsteğe bağlı; mesajın bağlı olduğu alanın JSON yolu. |

**Bir cevapta en fazla bir mesaj olur.** Kullanıcıya aynı anda birden fazla mesaj göstermek pratikte işe yaramaz; arayüzde tek bir toast veya uyarı kutusu vardır. Birden fazla durum oluşursa sunucu en önemlisini seçer: `WARNING`, `INFO`'dan önce gelir. Diğer bilgiler gerekiyorsa mesaj olarak değil, `data` içinde alan olarak döner (örneğin `"invoiceEmailStatus": "QUEUED"`).

### Kısmi başarı (batch işlemler)

Batch işlemde her kalem ayrı değerlendirilir. HTTP cevabı **200** olur ve her kalemin sonucu ayrı ayrı döner. 207 Multi-Status, WebDAV'a ait olduğu için kullanılmaz.

```json
{
  "data": {
    "results": [
      { "id": 41, "success": true },
      { "id": 42, "success": false,
        "error": { "status": 409, "code": "ORDER_ALREADY_SHIPPED", "title": "Sipariş kargoya verilmiş" } }
    ],
    "summary": { "succeeded": 1, "failed": 1 }
  }
}
```

Buradaki `success` alanı bir istisnadır: tek bir HTTP cevabı birden fazla işlemi taşıdığı için her kalemin sonucunu ayrıca belirtmek gerekir.

### Body'siz cevaplar

- **204:** silme, "okundu işaretle", çıkış gibi dönecek verisi olmayan işlemler.
- **Güncelleme ve action'lar** güncel kaydı `data` içinde döner (200). Böylece istemci ek bir GET yapmadan ekranı güncelleyebilir.

### Neden `{ success, message, data }` değil?

Yaygın bir kalıp olan `{ "success": true, "message": "...", "data": ... }` bu rehberde kullanılmaz:

- `success` alanı status kodunun aynısını tekrar eder ve iki kaynak birbiriyle çelişebilir (`200` + `success: false`).
- Zorunlu bir `message` alanı, her işlem için metin üretmeye zorlar; bu metinlerin çoğu istemcinin zaten bildiği şeylerdir.
- Hata ve başarı aynı şekli taşıdığında kod üreticiler doğru tipler üretemez.

### Neden tekil kayıtlar da zarflı?

Tekil kayıt çıplak (zarfsız) dönerse, ileride o cevaba `notice` veya başka bir meta bilgi eklemek kırıcı bir değişiklik olur. Zarf baştan konursa API geriye uyumlu şekilde büyüyebilir. Sunucu tarafında tek bir response helper, istemci tarafında da tek bir `unwrap` fonksiyonu yeterlidir.

## 6. Hata formatı ve hata kataloğu

Tüm hatalar RFC 9457 (Problem Details) formatında ve `application/problem+json` içerik tipiyle döner. Hatalar `{ data, meta }` zarfını kullanmaz.

```http
POST /orders
Content-Type: application/json

{ "customerId": 7, "items": [ { "productId": 15, "quantity": 0 } ], "deliveryDate": "2025-01-01" }
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Doğrulama hatası",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "2 alan geçersiz.",
  "instance": "/orders",
  "traceId": "01JD3K9Z6Q2W8",
  "errors": [
    { "field": "items[0].quantity", "code": "OUT_OF_RANGE", "message": "Adet 1 ile 999 arasında olmalı.", "params": { "min": 1, "max": 999 } },
    { "field": "deliveryDate", "code": "DATE_IN_PAST", "message": "Teslim tarihi geçmişte olamaz." }
  ]
}
```

| Alan | Zorunlu | Açıklama |
| --- | --- | --- |
| `type` | Evet | Hata türünü tanımlayan URI. Bir doküman sayfasına işaret etmesi önerilir. |
| `title` | Evet | Hata türünün kısa, sabit başlığı. |
| `status` | Evet | HTTP status kodunun aynısı. |
| `code` | Evet | Makinenin okuyacağı sabit kod. İstemci mantığı buna dayanır. |
| `detail` | Hayır | Bu olaya özel açıklama. |
| `instance` | Hayır | Hatanın oluştuğu istek yolu. |
| `traceId` | Evet | Loglarda aynı isteği bulmak için. `X-Request-Id` header'ı ile aynıdır. |
| `errors[]` | Hayır | Alan bazlı hatalar: `field` (JSON yolu), `code`, `message` ve isteğe bağlı `params` (bölüm 9). |

**Bir hata, dört ayrı örnek:**

```json
{ "type": "https://errors.example.com/conflict", "title": "Sipariş kargoya verilmiş",
  "status": 409, "code": "ORDER_ALREADY_SHIPPED", "traceId": "01JD3M..." }
```

```json
{ "type": "https://errors.example.com/forbidden", "title": "Bu işlem için yetkiniz yok",
  "status": 403, "code": "INSUFFICIENT_ROLE", "detail": "İade onayı için 'manager' rolü gerekir.", "traceId": "01JD3N..." }
```

```json
{ "type": "https://errors.example.com/precondition-failed", "title": "Kayıt değişmiş",
  "status": 412, "code": "VERSION_MISMATCH", "detail": "Sayfayı yenileyip tekrar deneyin.", "traceId": "01JD3P..." }
```

```json
{ "type": "https://errors.example.com/internal", "title": "Beklenmeyen bir hata oluştu",
  "status": 500, "code": "INTERNAL_ERROR", "traceId": "01JD3Q..." }
```

**500 hataları hiçbir zaman** stack trace, SQL, dosya yolu, sınıf adı veya bağımlı servisin ham hata mesajını içermez. Ayrıntı loglarda `traceId` ile bulunur.

### Hata kodu kataloğu

Hata kodları dağınık sabitler olarak değil, tek bir katalog dosyasında tutulur (örneğin `errors.yaml`). Sunucu tarafındaki enum'lar ve istemcinin i18n key'leri bu dosyadan üretilir. Böylece "bu hata hangi status'la dönüyordu?" sorusunun tek bir cevabı olur.

| code | status | Varsayılan mesaj | İstemci ne yapar |
| --- | --- | --- | --- |
| `MALFORMED_REQUEST` | 400 | İstek okunamadı | İstemci kodu hatası; loglanır |
| `VALIDATION_FAILED` | 422 | Doğrulama hatası | `errors[]` içindeki alanları form üzerinde işaretler |
| `INVALID_CREDENTIALS` | 401 | E-posta veya şifre hatalı | Formu temizlemeden hata gösterir |
| `TOKEN_EXPIRED` | 401 | Oturum süresi doldu | Sessizce token yeniler, isteği tekrarlar |
| `INSUFFICIENT_ROLE` | 403 | Bu işlem için yetkiniz yok | Butonu gizler veya devre dışı bırakır |
| `RESOURCE_NOT_FOUND` | 404 | Kayıt bulunamadı | Liste sayfasına yönlendirir |
| `ORDER_ALREADY_SHIPPED` | 409 | Sipariş kargoya verilmiş | Kaydı yeniden yükler, "iptal" butonunu kaldırır |
| `INSUFFICIENT_STOCK` | 409 | Yeterli stok yok | Adet alanını işaretler, mevcut stoku gösterir |
| `DUPLICATE_EMAIL` | 409 | Bu e-posta zaten kayıtlı | E-posta alanını işaretler |
| `VERSION_MISMATCH` | 412 | Kayıt başka biri tarafından değiştirildi | Güncel veriyi çeker, kullanıcıya farkı gösterir |
| `IF_MATCH_REQUIRED` | 428 | Sürüm bilgisi eksik | İstemci kodu hatası; loglanır |
| `SYNC_CURSOR_EXPIRED` | 410 | Senkron bilgisi eskidi | Yerel veriyi silip baştan senkron yapar |
| `RATE_LIMITED` | 429 | Çok fazla istek | `Retry-After` kadar bekleyip tekrar dener |
| `INTERNAL_ERROR` | 500 | Beklenmeyen bir hata oluştu | Genel hata ekranı ve `traceId` gösterir |

**Katalog kuralları:**

- Kodlar `SCREAMING_SNAKE_CASE` yazılır ve olayı anlatır: `ORDER_ALREADY_SHIPPED` olur, `ERR_1042` olmaz.
- Bir kod yayımlandıktan sonra anlamı ve status'u değişmez. Gerekirse yeni bir kod eklenir.
- Aynı kod her zaman aynı status ile döner.
- İstemci bilmediği bir kodla karşılaşırsa status kategorisine göre genel davranışı uygular.

### Mesajların dili

- Sunucu `Accept-Language` header'ına göre `title`, `message` ve `detail` alanlarını çevirir. Desteklenmeyen bir dil gelirse varsayılan dil kullanılır. Dil seçiminin ayrıntıları bölüm 8'dedir.
- İstemci önce kendi i18n dosyasında `code` karşılığına bakar; bulamazsa sunucudan gelen metni gösterir.
- `code` ve `field` alanları hiçbir zaman çevrilmez.

## 7. Listeler: pagination, filtreleme, sıralama

Her liste endpoint'i üç stratejiden birini kullanır. Strateji, listenin **büyüyebileceği üst sınıra** ve arayüzün ihtiyacına göre seçilir.

| Strateji | Ne zaman | Örnekler |
| --- | --- | --- |
| Offset | Sayfa numarası ve toplam kayıt sayısı gereken yönetim tabloları | Siparişler, müşteriler, ürünler |
| Cursor | Sürekli yeni kayıt eklenen akışlar veya toplam sayımın pahalı olduğu büyük tablolar | Bildirimler, yorumlar, aktivite geçmişi, audit log |
| Pagination'sız | Yapısal bir üst sınırı olan küçük listeler ve verinin tamamının gerektiği amaca özel endpoint'ler | Kategoriler, para birimleri, bir siparişin kalemleri, dropdown seçenekleri, haritadaki mağazalar |

### Offset pagination

```http
GET /orders?page=2&size=20&status=PENDING&status=CONFIRMED&sort=-createdAt
```

```json
{
  "data": [ "...20 kayıt..." ],
  "meta": { "page": 2, "size": 20, "totalItems": 137, "totalPages": 7 }
}
```

- `page` 1'den başlar. `size` varsayılanı 20, üst sınırı 100'dür.
- `size=500` gibi sınır dışı bir değer **400 döner**; sessizce 100'e düşürülmez. Sessiz düzeltme, istemcinin eksik veriyle çalıştığını fark etmemesine yol açar.
- Son sayfadan sonrası (`page=99`) boş `data` ve doğru `meta` ile 200 döner.
- **Sıralama deterministik olmalıdır.** Sunucu, verilen sıralamanın sonuna her zaman `id` ekler. Aksi halde aynı `createdAt` değerine sahip kayıtlar sayfalar arasında kayar; biri iki kez görünür, biri hiç görünmez.
- Filtreye uyan tüm kayıtların toplamı gerekiyorsa (sadece o sayfanın değil) `meta.totals` alanında döner.

### Cursor pagination

```http
GET /notifications?limit=20
GET /notifications?limit=20&cursor=eyJjIjoiMjAyNi0xMS0yMFQwOTozMDowMFoiLCJpIjo5ODd9
```

```json
{
  "data": [ "...20 kayıt..." ],
  "meta": { "nextCursor": "eyJjIjoiMjAyNi0xMS0yMFQwOToxMjowMFoiLCJpIjo5NjF9", "hasMore": true }
}
```

- Cursor **opak** bir string'dir. İstemci içeriğini yorumlamaz, sadece geri gönderir. Sunucu tarafında genelde son kaydın sıralama değerleri ile `id`'nin base64 halidir.
- Sorgu `OFFSET` kullanmaz: `WHERE (created_at, id) < (:c, :i) ORDER BY created_at DESC, id DESC LIMIT :limit`. Bu yüzden milyonlarca satırda bile hızlıdır ve araya yeni kayıt eklense de kayma olmaz.
- Toplam kayıt sayısı hesaplanmaz. Son sayfada `nextCursor: null`, `hasMore: false` döner.
- Geçersiz veya bozulmuş bir cursor 400 döner.

### Tüm verinin gerektiği durumlar

Bazen pagination işe yaramaz ve verinin tamamı gerekir: bir dropdown'daki bütün seçenekler, haritada bütün mağazalar, mobil uygulamanın çevrimdışı çalışmak için indirdiği ürün kataloğu, Excel'e aktarılacak bir liste. Bu ihtiyaçlar sayfalı liste endpoint'ine bir parametre eklenerek değil, **amaca özel ayrı bir endpoint** ile karşılanır.

**`?size=all` veya `?paginate=false` diye bir seçenek yoktur.** Sayfalı bir endpoint'e "hepsini ver" parametresi eklemek şunlara yol açar: tek bir isteğin bütün tabloyu belleğe yüklemesi, cevabın şeklinin parametreye göre değişmesi ve endpoint'in sınırının fiilen ortadan kalkması. Ayrı endpoint'in kendi şeması, kendi alan seti, kendi sınırı ve kendi cache kuralı olur.

| İhtiyaç | Çözüm | Örnek | Sınır |
| --- | --- | --- | --- |
| Küçük ve sabit referans verisi (kategori, şehir, para birimi, rol listesi) | Pagination'sız liste; ETag ve `Cache-Control` ile cache'lenir | `GET /categories`, `GET /currencies` | Yapısal üst sınır; sunucuda sert sınır (örneğin 1000) |
| Büyük bir tablodan seçim yapmak (müşteri seç, ürün seç) | Lookup: hafif alanlar ve `q` ile arama | `GET /customers/lookup?q=ayşe` | En fazla 50 sonuç |
| Ekranın bütün kayıtlarla çalışması (haritada mağazalar, istemcide filtrelenen küçük tablo) | Özet (summary) endpoint'i: sadece ekranın ihtiyaç duyduğu alanlar, pagination'sız | `GET /stores/summary` | Sert sınır (örneğin 5000) |
| Mobil çevrimdışı kullanım, başka sisteme senkron | Senkron endpoint'i: cursor ile bütün sayfalar dolaşılır, sonraki seferlerde sadece değişenler alınır | `GET /products/sync?cursor=...` | Sayfa başına 500–1000 kayıt |
| Excel, CSV, PDF rapor | Asenkron export (bölüm 11) | `POST /exports` | Dosya; queue'da üretilir |
| Servisler arası büyük veri aktarımı | Akış (streaming) halinde NDJSON; sadece iç API'de | `GET /internal/products/stream` | Kimlik ve rate limit iç servise göre |

#### İsimlendirme

- Tamamı dönen liste kaynağın altında bir alt yol olarak açılır: `/customers/lookup`, `/stores/summary`, `/products/sync`. Yol, endpoint'in ne için olduğunu söyler.
- Bu alt yollar `/{id}` yolundan önce tanımlanır; ID'ler sayı veya ULID olduğu için `lookup` gibi bir kelimeyle çakışmaz.
- Doğası gereği küçük olan kaynakların (kategoriler, para birimleri) ayrıca bir alt yola ihtiyacı yoktur; `GET /categories` zaten pagination'sızdır ve sözleşmede böyle yazılır.

#### Pagination'sız cevap

Cevap yine aynı zarfı kullanır; böylece ileride pagination'a geçmek gerekirse sözleşme kırılmaz:

```http
GET /stores/summary
If-None-Match: "a91f"
```

```http
HTTP/1.1 200 OK
ETag: "b07c"
Cache-Control: private, max-age=300

{
  "data": [
    { "id": 3, "name": "Kadıköy", "lat": 40.9903, "lng": 29.0290, "isOpen": true },
    { "id": 8, "name": "Beşiktaş", "lat": 41.0422, "lng": 29.0083, "isOpen": false }
  ],
  "meta": { "totalItems": 214, "truncated": false }
}
```

- Sadece ekranın ihtiyaç duyduğu alanlar döner. Tam kayıt için detay endpoint'i (`GET /stores/3`) kullanılır.
- Veri değişmediyse `If-None-Match` sayesinde `304` döner ve body tekrar gönderilmez.
- **Sert sınır sessizce aşılmaz.** Sunucu sınırdan bir fazla kayıt okur (`LIMIT 5001`). Sınır aşılırsa ilk 5000 kaydı `"truncated": true` ile döner ve alarm üretir. İstemci bu durumda kullanıcıdan filtre uygulamasını ister. Bu alarm, endpoint'in artık pagination'a veya senkron modeline geçmesi gerektiğinin işaretidir.
- Yetki ve tenant filtresi aynen uygulanır; "hepsi", kullanıcının görebildiği kayıtların hepsi demektir.

#### Lookup

Autocomplete ve dropdown'lar için ayrı bir **lookup** endpoint'i açılır: sadece `id` ve `name` gibi hafif alanları döner, `q` ile filtrelenir ve sabit bir `limit` (en fazla 50) ile sınırlıdır.

```http
GET /customers/lookup?q=ayşe&limit=10
```

```json
{ "data": [ { "id": 7, "name": "Ayşe Yılmaz" }, { "id": 31, "name": "Ayşe Demir" } ] }
```

Seçili değeri düzenleme ekranında göstermek için (kayıt listenin ilk 50'sinde olmayabilir) aynı endpoint ID ile de çağrılabilir: `GET /customers/lookup?ids=7,31`.

#### Senkron (bütün kayıtları dolaşmak)

Mobil uygulama veya başka bir sistem verinin tamamına ihtiyaç duyuyorsa, tek dev bir cevap yerine cursor ile sayfa sayfa ilerler. İlk senkronda bütün sayfalar dolaşılır; sonraki senkronlarda sadece son senkrondan bu yana değişen kayıtlar gelir:

```http
GET /products/sync?limit=500
GET /products/sync?limit=500&cursor=eyJ1IjoiMjAyNi0xMS0yMFQwOTozMDowMFoiLCJpIjo5ODd9
```

```json
{
  "data": [
    { "id": 15, "name": "Kablosuz mouse", "price": { "amount": "450.00", "currency": "TRY" },
      "updatedAt": "2026-11-20T09:30:00Z", "deleted": false },
    { "id": 16, "deleted": true, "updatedAt": "2026-11-20T09:31:00Z" }
  ],
  "meta": { "nextCursor": "eyJ1Ijoi...", "hasMore": true }
}
```

- Sıralama `updatedAt, id` üzerindendir; böylece senkron sırasında değişen kayıtlar kaçırılmaz.
- Silinen kayıtlar `"deleted": true` ile döner. Aksi halde istemci bir kaydın silindiğini hiçbir zaman öğrenemez.
- Son sayfadaki `nextCursor` istemcide saklanır ve bir sonraki senkron o noktadan başlar. `hasMore: false` "şimdilik bu kadar" demektir; sonraki senkronda aynı cursor yeni değişiklikleri getirir.
- Saklanan cursor çok eskiyse (örneğin silinen kayıtların izi temizlendiyse) sunucu 410 `SYNC_CURSOR_EXPIRED` döner ve istemci baştan senkron yapar.

**Hiçbir durumda** sınırsız bir sorgu bir HTTP isteğinin içinde çalıştırılmaz.

### Filtreleme

| İhtiyaç | Yazım | Örnek |
| --- | --- | --- |
| Eşitlik | `alan=değer` | `?customerId=7` |
| Birden fazla değer (VEYA) | Parametre tekrar edilir | `?status=PENDING&status=CONFIRMED` |
| Tarih aralığı (iki uç dahil) | `<alan>From`, `<alan>To` | `?createdFrom=2026-01-01&createdTo=2026-01-31` |
| Sayı aralığı | `<alan>Min`, `<alan>Max` | `?totalMin=100&totalMax=500` |
| Serbest metin | `q` (en az 2 karakter) | `?q=laptop` |
| Boolean | `true` / `false` | `?hasInvoice=true` |
| Görünürlük kapsamı | `scope` | `?scope=MINE`, `?scope=TEAM`, `?scope=ALL` |
| Silinmişleri de getir | `includeDeleted` | `?includeDeleted=true` (yetki gerektirir) |

Kurallar:

- Birden fazla farklı filtre **VE** ile birleştirilir; aynı filtrenin birden fazla değeri **VEYA** ile birleştirilir. `?status=A&status=B&customerId=7` şu anlama gelir: (status A veya B) ve müşteri 7.
- `createdFrom > createdTo` gibi tutarsız bir aralık 400 döner.
- Kullanıcının rolünün izin vermediği bir `scope` değeri 403 döner. Yetki kontrolü filtreye bağlı değildir; filtre gönderilmese bile kullanıcı sadece görebildiği kayıtları alır.
- Bilinmeyen query parametreleri yok sayılır.
- Çok karmaşık filtreler (iç içe VE/VEYA, kullanıcının kaydettiği filtreler) URL'e sığmıyorsa `POST /orders/search` ile JSON body'de gönderilir. Bu endpoint hiçbir şeyi değiştirmez.

### Sıralama

```http
GET /orders?sort=-total,createdAt
```

- Virgülle ayrılmış alan listesi. Başında `-` olan alan azalan, olmayan artan sıralanır.
- Her endpoint'in izin verdiği sıralama alanları sözleşmede yazılıdır. Listede olmayan bir alan **400 döner.** Bu whitelist aynı zamanda SQL injection'a karşı korumadır; `sort` değeri asla doğrudan SQL'e yazılmaz.
- Her listenin sözleşmede belirtilmiş bir varsayılan sıralaması vardır.

## 8. Veri tipleri ve formatlar

Aynı tür veri her endpoint'te aynı biçimde taşınır.

| Veri | Biçim | Örnek | Not |
| --- | --- | --- | --- |
| Para | `{ amount: string, currency: string }` | `{ "amount": "1250.50", "currency": "TRY" }` | Asla float kullanılmaz |
| Zaman damgası | ISO 8601, UTC, `Z` ile | `"2026-11-20T09:30:00Z"` | Yerel saate çevirme işi istemcinindir |
| Takvim tarihi | `YYYY-MM-DD` | `"2026-11-20"` | Saat dilimi içermez (doğum günü, teslim günü) |
| Süre | Birimi alan adında olan tam sayı | `"timeoutSeconds": 30` | ISO 8601 süre biçimi (`PT30S`) yerine önerilir |
| ID | int64 veya string | `42`, `"ord_01JD3K..."` | Bir API içinde tek bir tür seçilir |
| Para birimi | ISO 4217 | `"TRY"`, `"EUR"` |  |
| Ülke | ISO 3166-1 alpha-2 | `"TR"` |  |
| Dil | BCP 47 | `"tr"`, `"en-US"` |  |
| Telefon | E.164 | `"+905321234567"` |  |
| Enum | UPPER\_SNAKE\_CASE string | `"IN_TRANSIT"` | Sayı kodu (`3`) kullanılmaz |
| Boolean | `true` / `false` | `"isActive": true` | `"Y"`, `1`, `"true"` kullanılmaz |
| Yüzde | 0–100 arası sayı | `"discountPercent": 12.5` | Alan adı birimi söyler |

**Para neden string?** JSON sayıları çoğu dilde kayan noktalı (float) olarak okunur ve `0.1 + 0.2` gibi işlemler yanlış sonuç verir. Tutar string olarak taşınır; veritabanında `NUMERIC(15,2)`, Java'da `BigDecimal`, Go'da `shopspring/decimal`, JavaScript'te `decimal.js` gibi bir tipe çevrilir. Para birimi her zaman tutarın yanında durur; "bu alan hangi para biriminde?" sorusu hiç sorulmaz.

**ID'ler için uyarı:** JavaScript, 2^53'ten büyük tam sayıları doğru tutamaz. Snowflake gibi büyük sayısal ID'ler kullanılıyorsa string olarak taşınır. Sıralı ID'ler kayıt sayısını ve oluşturulma hızını dışarıya sızdırır; bu bir sorunsa ULID veya UUIDv7 gibi tahmin edilemeyen ama sıralanabilen ID'ler tercih edilir. Bu karar baştan verilmelidir, sonradan değiştirmek kırıcıdır.

**`null`, boş ve eksik:**

- **Cevaplarda** sözleşmedeki her alan her zaman bulunur. Değeri yoksa `null` döner; alanın hiç gelmemesi istemciyi "alan eksik mi, değer mi yok?" sorusuyla baş başa bırakır.
- **Diziler** hiçbir zaman `null` olmaz; boşsa `[]` döner.
- **PATCH isteklerinde** eksik alan "dokunma", `null` alan "temizle" anlamına gelir (bölüm 3).
- Boş string (`""`) ile `null` aynı şey değildir. Bir alan opsiyonelse ve değeri yoksa `null` kullanılır.

**İlişkili kayıtlar:** Bir kayıt başka bir kayda referans veriyorsa, cevapta sadece ID değil, ekranda gösterilecek kadar özet bilgi döner. Bu, istemcinin her satır için ayrı bir istek atmasını (N+1) önler:

```json
"customer": { "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com" }
```

İsteklerde ise sadece ID gönderilir: `"customerId": 7`.

### Dil ve yerelleştirme (i18n)

API birden fazla dili destekler. Dil, her istekte `Accept-Language` header'ıyla seçilir.

#### Dilin seçilmesi

```http
GET /api/v1/orders/42
Accept-Language: en-GB,en;q=0.9,tr;q=0.8
```

```http
HTTP/1.1 200 OK
Content-Language: en
Vary: Accept-Language
```

- Desteklenen diller sözleşmede yazılır (örneğin `tr` ve `en`) ve bunlardan biri **varsayılan dildir**.
- Sunucu, header'daki dilleri `q` değerlerine göre sırayla dener: önce tam eşleşme (`en-GB`), sonra ana dil (`en`). Hiçbiri desteklenmiyorsa varsayılan dil kullanılır. Header hiç gelmezse de varsayılan dil kullanılır.
- Desteklenmeyen bir dil hata değildir; **406 dönmez**, varsayılan dile düşülür.
- Cevap, hangi dilin kullanıldığını `Content-Language` header'ında söyler.
- Cevabın içeriği dile göre değişiyorsa `Vary: Accept-Language` döner. Aksi halde bir cache Türkçe cevabı İngilizce isteyen kullanıcıya verebilir.
- Dil `?lang=tr` gibi bir query parametresiyle seçilmez. Tek istisna, header'ın kontrol edilemediği paylaşılan linklerdir (e-postadaki indirme linki gibi).

**Header mı, profil mi?** Kullanıcının profilinde kayıtlı bir dil tercihi olabilir. İki kaynak farklı işlerde kullanılır:

| Durum | Kullanılan dil |
| --- | --- |
| Bir isteğe dönen cevap (hata, `notice`, çözümlenmiş içerik) | `Accept-Language`. İstemci bu header'ı kendi arayüz diline göre gönderir |
| İstek olmadan üretilen içerik (e-posta, push bildirimi, queue'da üretilen export) | Kullanıcının profilindeki dil; yoksa tenant'ın varsayılan dili |

Kullanıcı arayüzde dili değiştirdiğinde istemci hem header'ı değiştirir hem de profil tercihini günceller (`PATCH /me { "language": "en" }`). Böylece arka planda gönderilen e-postalar da yeni dilde gider.

#### Nelerin çevrildiği

| Çevrilir | Çevrilmez |
| --- | --- |
| Hatalardaki `title`, `detail`, `errors[].message` | `code`, `field`, `params` |
| `meta.notice.message` | Enum değerleri (`"CONFIRMED"`) |
| Sunucunun ürettiği içerik (export dosyası, e-posta, PDF) | Alan adları, ID'ler, tarih ve sayı değerleri |
| Kullanıcının girdiği çok dilli içerik (aşağıda) | Kullanıcının girdiği tek dilli içerik (sipariş notu, yorum) |

**Enum'ların ekrandaki karşılığı** istemcinin i18n dosyasındadır (`orderStatus.CONFIRMED` → "Onaylandı"). Enum değerleri başka sistemler tarafından da yönetiliyorsa ya da çok sık değişiyorsa, sunucu etiketleri çevrilmiş şekilde bir referans endpoint'inden döner:

```http
GET /order-statuses
Accept-Language: tr
```

```json
{ "data": [ { "code": "DRAFT", "label": "Taslak" }, { "code": "CONFIRMED", "label": "Onaylandı" } ] }
```

#### Çok dilli içerik

Ürün adı veya kategori açıklaması gibi içerik birden fazla dilde girilebiliyorsa, okuma ve düzenleme farklı biçimler kullanır.

**Okurken** alan, istenen dile göre çözümlenmiş tek bir string olarak döner. O dilde çeviri yoksa varsayılan dildeki değer döner:

```http
GET /products/15
Accept-Language: en
```

```json
{ "data": { "id": 15, "name": "Wireless mouse", "description": "2.4 GHz, 3 buttons" } }
```

**Düzenlerken** (yönetim ekranı) bütün çeviriler `include=translations` ile istenir:

```http
GET /products/15?include=translations
```

```json
{
  "data": {
    "id": 15,
    "name": "Kablosuz mouse",
    "translations": {
      "name": { "tr": "Kablosuz mouse", "en": "Wireless mouse" },
      "description": { "tr": "2.4 GHz, 3 tuşlu", "en": null }
    }
  }
}
```

Güncelleme JSON Merge Patch ile yapılır; sadece gönderilen dil değişir, `null` gönderilen çeviri silinir:

```http
PATCH /products/15
Content-Type: application/merge-patch+json

{ "translations": { "description": { "en": "2.4 GHz, 3 buttons" } } }
```

- Varsayılan dildeki değer zorunludur; diğer diller isteğe bağlıdır.
- Dil key'leri sadece desteklenen dillerden olabilir; `"de"` gelirse `INVALID_ENUM` döner.
- Her dildeki değer, alanın kendi doğrulama kurallarına tabidir (uzunluk, tek satır vb.).

#### Biçimlendirme, saat dilimi ve arama

- **API değerleri yerelleştirilmiş biçimde döndürmez.** `"1.250,50 ₺"` veya `"20 Kasım 2026"` gibi metinler dönmez; ham değer döner (`"1250.50"`, `"2026-11-20"`). Biçimlendirmeyi istemci, kullanıcının diline göre yapar (`Intl.NumberFormat`, `Intl.DateTimeFormat`).
- İstisna, sunucunun ürettiği dosyalardır (Excel, PDF, e-posta). Bunlar kullanıcının diline ve saat dilimine göre biçimlendirilir. Export isteği bu bilgileri açıkça taşıyabilir: `{ "locale": "tr-TR", "timeZone": "Europe/Istanbul" }`.
- **Dil ile saat dilimi ayrı şeylerdir.** Saat dilimi `Accept-Language`'den çıkarılmaz. "Bugün", "yarından itibaren" veya "bu ay" gibi hesaplar için kullanıcının profilindeki IANA saat dilimi (`Europe/Istanbul`) kullanılır; profilde yoksa tenant'ın saat dilimi kullanılır.
- **Türkçe karakterlere dikkat:** Büyük-küçük harf duyarsız arama ve isme göre sıralama, dile uygun collation ile yapılır. `q=istanbul` araması "İstanbul" kaydını bulmalı; "ı/I" ve "i/İ" dönüşümleri doğru yapılmalıdır. Varsayılan (İngilizce) kurallarla yapılan `LOWER()` bu harflerde yanlış sonuç verir.

## 9. İstek doğrulama

İstekle gelen her alan sunucuda doğrulanır: body, query parametreleri, path parametreleri ve header'lar. İstemcideki doğrulama kullanıcı deneyimi içindir; güvenlik ve veri bütünlüğü sunucudaki doğrulamaya dayanır. Doğrulanmadan iş mantığına veya veritabanına ulaşan tek bir alan kalmaz.

### Genel kurallar

- **Her alanın bir sınırı vardır.** Her string'in en kısa ve en uzun uzunluğu, her sayının en küçük ve en büyük değeri, her dizinin en fazla eleman sayısı tanımlıdır. "Veritabanı kolonu zaten 255 karakter" bir sınır değildir; sınır iş kuralından gelir.
- **Sınır, alanın ne olduğuna göre seçilir.** Ürün adı ile sipariş notu ikisi de string'dir ama aynı kuralları almaz (aşağıdaki örnek tablo).
- **Tüm hatalar tek seferde döner.** İlk hatada durulmaz. Kullanıcı formu bir kez düzeltip tekrar gönderebilmelidir; bu yüzden bütün alan hataları `errors[]` içinde birlikte döner.
- **Doğrulama iki aşamalıdır.** Önce yapı doğrulanır: tip, zorunluluk, uzunluk, format, aralık. Bu aşama veritabanına gitmez. Ardından kayıt gerektiren kurallar kontrol edilir: referans verilen kayıt var mı, aynı tenant'a mı ait. İkinci aşama, birinci aşama temiz geçerse çalışır.
- **Bilinmeyen body alanları reddedilir.** Şemada olmayan bir alan `UNKNOWN_FIELD` hatası alır. Bu, yazım hatalarını (`delivery_date`) yakalar ve mass assignment'ı engeller (bölüm 13). Bilinmeyen query parametreleri ise yok sayılır (bölüm 7).
- **Sessiz düzeltme yapılmaz.** Sunucu, string'lerin başındaki ve sonundaki boşlukları kırpar ve e-postayı küçük harfe çevirir. Bunun dışında değeri değiştirmez: fazla uzun metni kesmez, sınır dışı sayıyı sınıra çekmez, hata döner. Kırpıldıktan sonra boş kalan zorunlu bir alan `REQUIRED` alır.
- **Status kodu bölüm 4'e göre seçilir.** Body okunamıyorsa (bozuk JSON) veya bir alanın tipi yanlışsa (`"quantity": "iki"`) **400** döner. Tip doğru ama değer kurala uymuyorsa **422** döner. İki durumda da sorunlu alanlar `errors[]` içinde gösterilir.

### Tipe göre kurallar

| Tip | Her zaman kontrol edilenler | Not |
| --- | --- | --- |
| String | `minLength`, `maxLength`; kırpıldıktan sonra boş mu; kontrol karakteri (`\u0000` gibi) içeriyor mu | Tek satırlık alanlarda satır sonu reddedilir. Not ve açıklama gibi çok satırlı alanlarda izin verilir |
| Formatlı string | Regex veya bilinen bir format: e-posta, telefon, IBAN, SKU, posta kodu | Regex her zaman başa ve sona bağlanır: `^...$` |
| Tam sayı | `minimum`, `maximum`; ondalıklı değer gelirse reddedilir | `"quantity": 2.5` → 400 `INVALID_TYPE` |
| Ondalık ve para | İşaret (pozitif mi), üst sınır, ondalık hane sayısı | `"amount": "10.999"` → `INVALID_SCALE` (TRY için en fazla 2 hane) |
| Tarih ve zaman | Format; bugüne göre izin verilen aralık; başlangıç ≤ bitiş; aralığın en fazla ne kadar uzun olabileceği | Doğum tarihi gelecekte olamaz; rapor aralığı en fazla 1 yıl |
| Enum | Sadece tanımlı değerler; büyük-küçük harfe duyarlı | `"gold"` → `INVALID_ENUM`, doğrusu `"GOLD"` |
| Boolean | Sadece `true` / `false` | `"true"`, `1`, `"Y"` → 400 `INVALID_TYPE` |
| ID ve referans | Format (pozitif sayı, geçerli ULID); kayıt var mı; aynı tenant'a mı ait | Body'deki referans bulunamazsa 422 `NOT_FOUND`; path'teki ID bulunamazsa 404 |
| Dizi | `minItems`, `maxItems`; tekrar eden eleman; her eleman ayrıca doğrulanır | Hata yolu elemanı gösterir: `items[2].quantity` |
| İç içe nesne | Nesnenin kendisi zorunlu mu; içindeki her alan kendi kuralıyla | Adres gönderildiyse `line1`, `city`, `postalCode` zorunludur |
| URL | `https` şeması; en fazla 2048 karakter | Sunucu bu adrese istek atacaksa iç ağ adresleri (`localhost`, `10.x`, `169.254.x`) reddedilir (SSRF) |
| Dosya | Boyut, içeriğe göre gerçek tip | Bölüm 11 |

### Sınırlar iş kuralından gelir

Aşağıdaki tablo tipik bir müşteri ve sipariş sistemi için örnektir. Sayılar üründen ürüne değişir; önemli olan her alan için böyle bir kararın verilmiş ve sözleşmede ya da DTO'da yazılı olmasıdır.

| Alan | Kural | Neden |
| --- | --- | --- |
| `fullName` | 2–100 karakter, tek satır, en az bir harf içerir | Tek harfli ya da sadece rakamdan oluşan isim gerçek bir isim değildir |
| `email` | En fazla 254 karakter, e-posta formatı, küçük harfe çevrilir | 254, RFC 5321'den gelen pratik sınırdır |
| `phone` | E.164: `^\+[1-9][0-9]{7,14}$` | Ülke kodu olmayan numaraya SMS gönderilemez |
| `birthDate` | `YYYY-MM-DD`; 1900-01-01'den sonra; bugünden en az 18 yıl önce | Yaş sınırı bir iş kuralıdır |
| `taxNumber` | TCKN ise 11 hane ve kontrol hanesi algoritması; VKN ise 10 hane | Biçimi doğru ama kontrol hanesi yanlış numara da reddedilir |
| `iban` | Boşluklar kırpılır; `^TR[0-9]{24}$`; mod-97 kontrolü | Yanlış IBAN'a yapılan ödeme geri döner |
| `password` | 12–128 karakter; sık kullanılan şifreler listesinde olmamalı | Üst sınır, hash fonksiyonuna devasa girdi gönderilmesini engeller |
| `sku` | `^[A-Z0-9-]{3,32}$` | Barkod ve depo sistemleri bu biçimi bekler |
| `productName` | 2–150 karakter, tek satır | Listeye ve fatura satırına sığmalıdır |
| `description` | 0–5000 karakter, çok satırlı; HTML kabul edilmez | Zengin metin gerekiyorsa ayrı bir alan açılır ve sanitize edilir |
| `price.amount` | `0`'dan büyük, en fazla `9999999.99`, en fazla 2 ondalık hane | Negatif fiyatı ve fazladan yazılmış sıfırları yakalar |
| `items` | 1–100 eleman; aynı `productId` iki kez yer almaz | Boş sipariş anlamsızdır; aynı ürün iki kez değil, adetle ifade edilir |
| `items[].quantity` | Tam sayı, 1–999 | 0 adet anlamsızdır; 10.000 adet büyük ihtimalle yazım hatasıdır |
| `discountPercent` | 0–100, en fazla 2 ondalık hane | %150 indirim olmaz |
| `deliveryDate` | Yarından başlayarak en fazla 90 gün sonrası | Geçmiş tarih ya da planlanamayacak kadar uzak tarih reddedilir |
| `note` | 0–500 karakter, çok satırlı | Kargo etiketine basılır |
| `reason` (iptal) | 5–500 karakter | "x" gibi anlamsız gerekçeleri engeller |
| `createdFrom` / `createdTo` (query) | Geçerli tarih; `from ≤ to`; aralık en fazla 366 gün | Sınırsız aralık rapor sorgusunu ağırlaştırır |
| `q` (query) | 2–100 karakter | Tek karakterlik arama bütün tabloyu tarar |
| `Idempotency-Key` (header) | UUID formatı | Rastgele string'ler çakışabilir |

### Alanlar arası kurallar

Bazı kurallar tek bir alana değil, birkaç alanın birlikte durumuna bağlıdır. Bu hatalar da alan bazında döner; `field`, kullanıcının düzeltmesi gereken alanı gösterir.

| Kural | `field` · `code` |
| --- | --- |
| `endDate`, `startDate`'ten sonra olmalı | `endDate` · `MUST_BE_AFTER` |
| `paymentMethod` `BANK_TRANSFER` ise `iban` zorunlu | `iban` · `REQUIRED` |
| `shippingMethod` `PICKUP` ise `shippingAddress` gönderilmez | `shippingAddress` · `MUST_BE_NULL` |
| `minPrice` ≤ `maxPrice` | `maxPrice` · `MUST_BE_AFTER_OR_EQUAL` |
| İndirim tutarı sipariş toplamını aşamaz | `discount.amount` · `OUT_OF_RANGE` |

**Doğrulama mı, durum mu?** Aynı istek başka bir zamanda geçebilecekse sorun verinin değil, kaynağın durumunun sorunudur. Stok yetersizliği, zaten kayıtlı bir e-posta veya başka bir durumdaki sipariş 409 döner ve hata kataloğundaki kodu kullanır (`INSUFFICIENT_STOCK`, `DUPLICATE_EMAIL`). Doğrulama sadece gönderilen verinin kendisine bakar.

### Alan hata kodları

Alan hataları da sabit kodlar taşır. Sınır değerleri `params` içinde döner; böylece istemci mesajı kendi dilinde üretebilir ("En az {min} karakter olmalı").

| code | Anlamı | params |
| --- | --- | --- |
| `REQUIRED` | Zorunlu alan gelmedi, `null` geldi ya da kırpıldıktan sonra boş kaldı | |
| `INVALID_TYPE` | Tip yanlış (sayı yerine metin, tam sayı yerine ondalık) | `expected` |
| `TOO_SHORT` / `TOO_LONG` | String uzunluğu sınırın dışında | `min` / `max` |
| `OUT_OF_RANGE` | Sayı veya tarih izin verilen aralığın dışında | `min`, `max` |
| `INVALID_FORMAT` | Format veya regex uymuyor | `format` ya da `pattern` |
| `INVALID_CHECKSUM` | Biçim doğru ama kontrol hanesi yanlış (TCKN, IBAN) | |
| `INVALID_SCALE` | Ondalık hane sayısı fazla | `maxScale` |
| `INVALID_ENUM` | Tanımlı olmayan değer | `allowed` |
| `TOO_FEW_ITEMS` / `TOO_MANY_ITEMS` | Dizideki eleman sayısı sınırın dışında | `min` / `max` |
| `DUPLICATE_ITEM` | Dizide tekrar eden eleman | |
| `UNKNOWN_FIELD` | Şemada olmayan alan | |
| `MUST_BE_AFTER` / `MUST_BE_AFTER_OR_EQUAL` | Alanlar arası sıra kuralı | `other` |
| `MUST_BE_NULL` | Bu koşulda gönderilmemesi gereken alan | |
| `NOT_FOUND` | Referans verilen kayıt yok ya da kullanıcı onu göremiyor | |

Genel kod yeterince açık değilse daha anlamlı bir kod kullanılabilir (`DATE_IN_PAST`, `UNDERAGE`). Yeni kodlar da hata kataloğuna eklenir.

### Örnek: birçok hatası olan bir istek

```http
POST /api/v1/customers
Content-Type: application/json

{
  "fullName": " A ",
  "email": "ayse@example",
  "phone": "05321234567",
  "birthDate": "2015-03-10",
  "taxNumber": "12345678901",
  "segment": "gold",
  "marketingConsent": true,
  "addresses": [
    { "type": "SHIPPING", "line1": "  ", "city": "İstanbul", "postalCode": "3400", "countryCode": "TR" }
  ],
  "role": "ADMIN"
}
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Doğrulama hatası",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "9 alan geçersiz.",
  "traceId": "01JD4A2B7N5X3",
  "errors": [
    { "field": "fullName", "code": "TOO_SHORT", "message": "Ad soyad en az 2 karakter olmalı.",
      "params": { "min": 2 } },
    { "field": "email", "code": "INVALID_FORMAT", "message": "Geçerli bir e-posta adresi girin.",
      "params": { "format": "email" } },
    { "field": "phone", "code": "INVALID_FORMAT", "message": "Telefon ülke koduyla girilmeli (+90...).",
      "params": { "format": "e164" } },
    { "field": "birthDate", "code": "UNDERAGE", "message": "18 yaşından küçükler kayıt olamaz.",
      "params": { "max": "2008-12-04" } },
    { "field": "taxNumber", "code": "INVALID_CHECKSUM", "message": "T.C. kimlik numarası geçersiz." },
    { "field": "segment", "code": "INVALID_ENUM", "message": "Geçersiz segment.",
      "params": { "allowed": ["STANDARD", "SILVER", "GOLD"] } },
    { "field": "addresses[0].line1", "code": "REQUIRED", "message": "Adres satırı zorunlu." },
    { "field": "addresses[0].postalCode", "code": "INVALID_FORMAT", "message": "Posta kodu 5 haneli olmalı.",
      "params": { "pattern": "^[0-9]{5}$" } },
    { "field": "role", "code": "UNKNOWN_FIELD", "message": "Bu alan kabul edilmiyor." }
  ]
}
```

Dikkat edilecek noktalar:

- `fullName` kırpıldıktan sonra `"A"` olur ve uzunluk kontrolü bu değere yapılır.
- `addresses[0].line1` sadece boşluktan oluştuğu için kırpıldıktan sonra boş kalır ve `REQUIRED` alır.
- `segment` büyük-küçük harfe duyarlıdır; `"gold"` geçmez.
- `role` müşteri oluşturma şemasında yoktur. Sessizce yok sayılmaz, reddedilir.
- `marketingConsent` gibi doğru gelen alanlar listede yer almaz.

### Örnek: tip hatası (400)

```http
POST /api/v1/orders
Content-Type: application/json

{ "customerId": "yedi", "items": [ { "productId": 15, "quantity": 2.5 } ] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/malformed-request",
  "title": "İstek okunamadı",
  "status": 400,
  "code": "MALFORMED_REQUEST",
  "traceId": "01JD4A9F2Q8L1",
  "errors": [
    { "field": "customerId", "code": "INVALID_TYPE", "message": "Sayı olmalı.", "params": { "expected": "integer" } },
    { "field": "items[0].quantity", "code": "INVALID_TYPE", "message": "Tam sayı olmalı.", "params": { "expected": "integer" } }
  ]
}
```

### Kuralları nerede yazmalı?

Sözleşme varsa yapısal kurallar şemaya yazılır. Böylece hem sunucu hem istemci aynı kuralları kullanır:

```yaml
CustomerCreateRequest:
  type: object
  additionalProperties: false          # bilinmeyen alan → UNKNOWN_FIELD
  required: [fullName, email, phone, segment, addresses]
  properties:
    fullName:  { type: string, minLength: 2, maxLength: 100 }
    email:     { type: string, format: email, maxLength: 254 }
    phone:     { type: string, pattern: '^\+[1-9][0-9]{7,14}$' }
    birthDate:
      type: [string, 'null']
      format: date
      description: En az 18 yaş. 1900-01-01'den önce olamaz.
    taxNumber:
      type: string
      pattern: '^[0-9]{10,11}$'
      description: 11 hane ise TCKN kontrol hanesi algoritması uygulanır.
    segment:   { type: string, enum: [STANDARD, SILVER, GOLD] }
    marketingConsent: { type: boolean, default: false }
    addresses:
      type: array
      minItems: 1
      maxItems: 5
      items: { $ref: '#/components/schemas/AddressInput' }
```

- Şemaya yazılamayan kurallar (kontrol hanesi, yaş, alanlar arası kurallar, veritabanı kontrolleri) `description` alanında anlatılır ve kodda uygulanır.
- Sözleşme yoksa aynı kurallar istek DTO'su üzerinde tanımlanır: Java'da Bean Validation (`@Size`, `@Pattern`, `@Min`, `@Valid`), TypeScript'te zod veya class-validator, Go'da go-playground/validator.
- Kurallar controller veya service içinde dağınık `if` blokları olarak yazılmaz. Yapısal kurallar DTO'da, kayıt gerektiren kurallar tek bir doğrulama katmanında durur.
- Her kuralın sınır değerleri test edilir. Örneğin `maxLength: 100` için 100 karakter geçmeli, 101 karakter `TOO_LONG` almalıdır.

## 10. Concurrency ve tekrar güvenliği

İki kullanıcının aynı kaydı aynı anda değiştirmesi ve ağ hatası yüzünden aynı isteğin iki kez gelmesi, her API'nin er geç karşılaşacağı iki durumdur. İkisinin de standart bir çözümü vardır.

### Optimistic locking: ETag ve If-Match

Değişebilen her kayıt bir `version` alanı taşır ve GET cevabında `ETag` header'ı olarak döner. Güncelleme ve action istekleri bu değeri `If-Match` header'ında geri gönderir.

```http
GET /orders/42

HTTP/1.1 200 OK
ETag: "7"
```

```http
PATCH /orders/42
If-Match: "7"
Content-Type: application/merge-patch+json

{ "note": "Kapıya bırakın" }

HTTP/1.1 200 OK
ETag: "8"
```

Bu arada başka biri kaydı güncellediyse (version artık 8 ise) aynı istek **412 Precondition Failed** alır. `If-Match` header'ı hiç gönderilmezse **428 Precondition Required** döner.

```mermaid
sequenceDiagram
    participant A as İstemci A
    participant B as İstemci B
    participant API as API
    A->>API: GET /orders/42
    API-->>A: 200 OK, ETag: "7"
    B->>API: GET /orders/42
    API-->>B: 200 OK, ETag: "7"
    B->>API: PATCH /orders/42 (If-Match: "7")
    API-->>B: 200 OK, ETag: "8"
    A->>API: PATCH /orders/42 (If-Match: "7")
    API-->>A: 412 Precondition Failed
```

Sunucu tarafında bu tek bir sorgudur: `UPDATE orders SET ..., version = version + 1 WHERE id = :id AND version = :expected`. Etkilenen satır sayısı 0 ise 412 döner.

### Pessimistic locking

Bir işlem ortak bir kaynağı tüketiyorsa (stok, bütçe, kontenjan) ve iki concurrent istek limiti birlikte aşabiliyorsa, o kaynak transaction süresince lock'lanır: `SELECT ... FOR UPDATE`. Bu, API sözleşmesini değil sunucu içini ilgilendirir; ama sözleşmede "bu işlem stok yetmezse 409 INSUFFICIENT\_STOCK döner" diye yazılır.

### Idempotency-Key

Para veya stok etkisi olan `POST` isteklerinde (sipariş oluşturma, ödeme, iade) istemci bir `Idempotency-Key` header'ı gönderir. Bu key bir UUID'dir ve istemci tarafından üretilir.

```http
POST /orders
Idempotency-Key: 5f1c2a9e-7b1d-4c3e-9a8f-2d6e4b0c1a77
Content-Type: application/json

{ "customerId": 7, "items": [ { "productId": 15, "quantity": 2 } ] }
```

| Durum | Sunucunun davranışı |
| --- | --- |
| Key ilk kez geliyor | İstek işlenir; cevap key ile birlikte 24 saat saklanır |
| Aynı key, aynı body | İstek yeniden işlenmez; saklanan cevap `Idempotent-Replayed: true` header'ıyla aynen döner |
| Aynı key, farklı body | 422 `IDEMPOTENCY_KEY_REUSED` |
| Aynı key ile ilk istek hâlâ işleniyor | 409 `REQUEST_IN_PROGRESS` |
| Header zorunlu ama gelmedi | 400 |

Key, kullanıcı ID'si ile birlikte saklanır; başka kullanıcının key'i bir şey ifade etmez. İstemci aynı işlem için yaptığı her tekrarda aynı key'i kullanır, yeni bir işlem için yeni key üretir.

Ağ hatasından sonra yapılan bir retry şöyle görünür:

```mermaid
sequenceDiagram
    participant C as İstemci
    participant API as API
    C->>API: POST /orders, Idempotency-Key: 5f1c...
    Note over API: İlk kez: istek işlenir,<br/>cevap key ile birlikte 24 saat saklanır
    API--xC: 201 Created (ağ hatası yüzünden ulaşmadı)
    C->>API: Retry: POST /orders, aynı key, aynı body
    Note over API: Yeniden işlenmez
    API-->>C: Saklanan cevap + Idempotent-Replayed: true
```

### Batch işlemler

```http
POST /orders/batch-cancel

{ "ids": [41, 42, 43], "reason": "Müşteri talebi" }
```

- Her kalem kendi transaction'ında işlenir; birinin başarısız olması diğerlerini geri almaz.
- Cevap 200'dür ve her kalemin sonucu ayrı ayrı döner (bölüm 5, kısmi başarı).
- Kalem sayısının bir üst sınırı vardır (örneğin 100). Aşılırsa 422 döner.
- "Hepsi ya da hiçbiri" davranışı gerekiyorsa bu bir batch işlem değil, tek bir işlemdir ve tek bir status döner.
- Batch işlemlerde `If-Match` kullanılmaz. Bu sırada değişmiş bir kayıt, o kalem için başarısız sayılır.

## 11. Asenkron işler, dosyalar ve event'ler

Bir istek birkaç saniyeden uzun sürebilecekse (rapor üretme, bulk import, video işleme) HTTP isteğinin içinde yapılmaz. İş queue'ya alınır ve istemciye hemen cevap döner.

### Asenkron iş akışı

İstemci işi başlatır, `Location`'daki adresi yoklar ve dosya hazır olunca indirir:

```mermaid
sequenceDiagram
    participant C as İstemci
    participant API as API
    participant S as Storage
    C->>API: POST /exports
    API-->>C: 202 Accepted, Location: /exports/91, status QUEUED
    loop İş çalışırken (Retry-After: 3)
        C->>API: GET /exports/91
        API-->>C: 200 OK, status PROCESSING
    end
    C->>API: GET /exports/91
    API-->>C: status COMPLETED
    C->>API: GET /exports/91/download
    API-->>C: 302 Found, presigned URL
    C->>S: Dosyayı presigned URL ile indirir
```

```http
POST /exports
Idempotency-Key: 9a7e...

{ "type": "ORDER_LIST", "format": "XLSX", "filters": { "createdFrom": "2026-10-01", "createdTo": "2026-10-31" } }

HTTP/1.1 202 Accepted
Location: /exports/91
Retry-After: 3

{ "data": { "id": 91, "status": "QUEUED", "progressPercent": 0 } }
```

```http
GET /exports/91

HTTP/1.1 200 OK
Retry-After: 3

{ "data": { "id": 91, "status": "PROCESSING", "progressPercent": 40 } }
```

```http
GET /exports/91

{ "data": { "id": 91, "status": "COMPLETED", "fileName": "siparisler-2026-10.xlsx",
            "expiresAt": "2026-11-27T09:30:00Z" } }
```

```http
GET /exports/91/download

HTTP/1.1 302 Found
Location: https://storage.example.com/exports/91.xlsx?signature=...&expires=...
```

- İş durumları: `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`, `EXPIRED`.
- İş devam ederken `Retry-After` ne kadar sonra tekrar sorulacağını önerir.
- Hazır olmayan bir dosya istenirse 409, süresi dolmuş bir dosya istenirse 410 döner.
- İş bittiğinde kullanıcıya bildirim veya e-posta gönderilebilir; böylece istemcinin sürekli sorgulaması gerekmez.
- `DELETE /exports/91` devam eden işi iptal eder ya da bitmiş dosyayı siler.
- Kullanıcı başına aynı anda çalışabilecek iş sayısı sınırlıdır; aşılırsa 429 döner.

### Dosya yükleme

Küçük dosyalar (örneğin 10 MB'a kadar) doğrudan API'ye `multipart/form-data` ile yüklenir:

```http
POST /orders/42/attachments
Content-Type: multipart/form-data; boundary=---x

---x
Content-Disposition: form-data; name="file"; filename="fatura.pdf"
Content-Type: application/pdf

<binary>
---x--
```

Büyük dosyalarda iki adımlı imzalı URL (presigned URL) akışı kullanılır. Dosya API sunucusundan geçmez:

1. `POST /uploads` → sunucu bir yükleme kaydı ve 15 dakika geçerli bir imzalı PUT URL'i döner.
2. İstemci dosyayı doğrudan storage'a (S3, MinIO, GCS) yükler.
3. `POST /orders/42/attachments { "uploadId": "..." }` → sunucu dosyayı doğrular ve kayda bağlar.

Dosyalar için kurallar:

- Dosya tipi uzantıya veya istemcinin söylediği `Content-Type`'a göre değil, içeriğin ilk baytlarına (magic bytes) göre kontrol edilir.
- Boyut sınırı aşılırsa 413, desteklenmeyen tip için 415 döner.
- Thumbnail üretme, virüs taraması, OCR gibi işlemler queue'da yapılır. Yükleme cevabı 202 olabilir ve kayıtta bir `processingStatus` alanı bulunur.
- Storage bucket'ı public değildir. İndirme, kısa süreli imzalı bir URL'e 302 redirect'iyle yapılır.

### Event'ler: outbox ve inbox

API bir işlem sonucunda başka bir sisteme haber veriyorsa (e-posta, message queue, webhook) bunu doğrudan transaction'ın içinden yapmaz.

```mermaid
flowchart LR
    A["API işlemi"] --> TX
    subgraph TX["Aynı transaction"]
        D["İş verisi"]
        O["outbox_messages"]
    end
    W["Worker"] -->|okur| O
    W -->|"publish eder"| E["E-posta / message queue / webhook"]
    IN["Gelen webhook ya da<br/>queue mesajı"] --> IB["inbox_messages<br/>UNIQUE (source, messageId)"]
    IB -->|yeni| P["İşlenir"]
    IB -->|"aynı mesaj tekrar"| X["İşlenmez"]
```

- **Transactional outbox:** Event, iş verisiyle **aynı transaction'da** bir `outbox_messages` tablosuna yazılır. Ayrı bir worker bu tabloyu okuyup event'i publish eder. Böylece "veritabanına yazıldı ama mail gitmedi" ya da "mail gitti ama işlem geri alındı" durumları oluşmaz.
- **Inbox (idempotent consumer):** Dışarıdan gelen webhook'lar ve queue mesajları önce bir `inbox_messages` tablosuna `(source, messageId)` UNIQUE kısıtıyla yazılır. Aynı mesaj ikinci kez gelirse işlenmez. Gönderici sistemler aynı mesajı birden fazla kez yollayabilir; bu bir hata değil, normal davranıştır.
- **Webhook alma:** Gelen webhook'lar HMAC imzasıyla doğrulanır. İmza geçersizse 401 döner. Geçerliyse istek hızlıca kaydedilip 200 dönülür; asıl işleme queue'da yapılır.
- **Webhook gönderme:** API kendisi webhook gönderiyorsa her event'in benzersiz bir `id`'si, `type` alanı ve `occurredAt` zamanı olur. Body HMAC ile imzalanır ve başarısız gönderimler artan aralıklarla (exponential backoff) retry edilir.

## 12. Birden fazla kaynaktan veri toplama ve döngüsel ilişkiler

Bir ekran birden fazla kaynaktan veri istediğinde üç yol vardır: istemcinin paralel çağrı yapması, `include` ile ilişkili kayıtları gömmek ya da o ekrana özel bir görünüm endpoint'i yazmak. Seçim, verinin kaç kaynaktan geldiğine ve kaynakların aynı veritabanında mı yoksa farklı servislerde mi olduğuna bağlıdır.

### Örnek: müşteri 360 ekranı

Müşteri hizmetleri temsilcisi bir müşteriyi açtığında tek ekranda şunları görür:

| Bölüm | Kaynağı | Gösterilen | Kritik mi? |
| --- | --- | --- | --- |
| Profil | Müşteri servisi | Ad, iletişim, segment, kayıt tarihi | Evet; yoksa ekranın anlamı kalmaz |
| Siparişler | Sipariş servisi | Son 5 sipariş, toplam sayı ve tutar | Hayır |
| Destek talepleri | Destek servisi | Açık talepler | Hayır |
| Ödeme durumu | Fatura servisi | Bakiye, geciken ödeme | Hayır |
| Yorumlar | Yorum servisi | Ortalama puan, son 3 yorum | Hayır |
| Sadakat | Sadakat servisi | Puan, seviye | Hayır |

Altı kaynak, altı farklı hız ve altı farklı hata ihtimali demektir. Ayrıca kayıtlar birbirine bağlıdır: siparişin müşterisi, destek talebinin siparişi, yorumun ürünü vardır.

### Üç yol

| Yol | Ne zaman | Artısı | Eksisi |
| --- | --- | --- | --- |
| İstemci paralel çağırır | 2–3 kaynak; her bölüm ekranda bağımsız yüklenebilir | Sunucuda ek kod yok; bir bölümün hatası diğerini etkilemez | Mobilde çok istek; birleştirme mantığı istemciye dağılır |
| `include` ile gömme | İlişkili kayıtlar aynı servis ve veritabanında (sipariş, kalemleri, müşteri özeti) | Tek istek; kaynak odaklı tasarım korunur | Kontrolsüz bırakılırsa ağır sorgu ve döngü riski |
| Görünüm (composite) endpoint'i | Çok kaynak, tek ekran; kaynaklar farklı servislerde | Tek istek; timeout, kısmi hata ve cache tek yerde yönetilir | Ekrana bağımlıdır; ekran değişince endpoint de değişir |

Birçok farklı ekran aynı verilerin farklı birleşimlerini istiyorsa GraphQL de değerlendirilebilir. Bu rehber REST'i kapsar; GraphQL'de de aşağıdaki döngü, derinlik ve kısmi hata kuralları aynı şekilde geçerlidir.

### 1. İstemci tarafında paralel çağrılar

```http
GET /customers/7
GET /orders?customerId=7&sort=-createdAt&size=5
GET /tickets?customerId=7&status=OPEN
```

- İstekler sırayla değil, aynı anda atılır. Her bölüm kendi yükleniyor ve hata durumunu gösterir.
- Başka bir servise ait kayıtlar, ebeveynin altında iç içe yol yerine kök koleksiyon üzerinde filtreyle istenir: `/orders?customerId=7`. Siparişler müşteri servisinin değil sipariş servisinin sorumluluğundadır; URL de bunu yansıtır.

### 2. `include` ile ilişkili kayıtları gömme

Varsayılan cevap ilişkileri sadece **özet** olarak taşır. İstemci daha fazlasına ihtiyaç duyarsa `include` parametresiyle ister:

```http
GET /orders/42?include=items.product,customer
```

```json
{
  "data": {
    "id": 42,
    "status": "CONFIRMED",
    "customer": { "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com", "segment": "GOLD" },
    "items": [
      { "id": 301, "quantity": 2,
        "product": { "id": 15, "name": "Kablosuz mouse", "sku": "MS-15", "imageUrl": "https://..." } }
    ]
  }
}
```

- Her endpoint'in kabul ettiği `include` değerleri sözleşmede listelenir. Listede olmayan bir değer **400** döner.
- Derinlik en fazla 2'dir (`items.product` olur, `items.product.supplier.country` olmaz).
- Gömülen listeler sınırlıdır. Kalemi sınırsız olabilecek bir ilişki gömülmez; ilk N kayıt ve toplam sayı döner ya da ayrı bir liste endpoint'ine yönlendirilir.
- Gömülen kayıt, ana kaydın içinde yerinde durur. JSON:API'deki gibi ayrı bir `included` dizisi de bir seçenektir; hangisi seçilirse seçilsin tüm API'de aynı biçim kullanılır.
- `include` sadece aynı servisin kendi verisi için kullanılır. Başka bir servise ağ çağrısı gerektiren birleşimler görünüm endpoint'ine aittir.

### 3. Görünüm (composite) endpoint'i

Birden fazla servisten veri toplayan endpoint bir kaynak değil, bir **okuma modelidir**. Bu yüzden adı bunu belli eder:

```http
GET /customers/7/overview
```

ya da ayrı bir BFF (Backend for Frontend) katmanında:

```http
GET /views/customer-360/7
```

```json
{
  "data": {
    "profile": {
      "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com",
      "segment": "GOLD", "customerSince": "2023-04-12"
    },
    "orders": {
      "totalCount": 38,
      "lifetimeValue": { "amount": "48210.00", "currency": "TRY" },
      "recent": [
        { "id": 42, "status": "CONFIRMED", "total": { "amount": "1050.00", "currency": "TRY" },
          "createdAt": "2026-11-20T09:30:00Z" }
      ]
    },
    "openTickets": [
      { "id": 913, "subject": "Kargo gecikti", "priority": "HIGH",
        "order": { "id": 40 }, "openedAt": "2026-11-18T16:05:00Z" }
    ],
    "billing": {
      "balance": { "amount": "0.00", "currency": "TRY" },
      "overdueInvoiceCount": 0
    },
    "reviews": {
      "averageRating": 4.6,
      "count": 12,
      "latest": [ { "id": 77, "rating": 5, "product": { "id": 15, "name": "Kablosuz mouse" } } ]
    },
    "loyalty": null
  },
  "meta": {
    "sections": {
      "profile": "OK", "orders": "OK", "openTickets": "OK",
      "billing": "OK", "reviews": "OK", "loyalty": "UNAVAILABLE"
    },
    "notice": {
      "code": "SECTION_UNAVAILABLE", "level": "WARNING", "field": "loyalty",
      "message": "Sadakat bilgisi şu anda alınamadı."
    },
    "generatedAt": "2026-11-20T09:31:02Z"
  }
}
```

Görünüm endpoint'inin kuralları:

- Her bölüm kendi şekline sahiptir ve sözleşmede ayrı bir şema olarak tanımlanır.
- Listeler kısa tutulur (`recent`, `latest`) ve yanında toplam sayı döner. "Tümünü gör" bağlantısı normal liste endpoint'ine gider (`/orders?customerId=7`).
- Kaynaklar **paralel** çağrılır. Her kaynağın kendi timeout'u (örneğin 800 ms) ve isteklerin tamamı için bir üst süre sınırı (örneğin 2 saniye) vardır. Sürekli hata veren bir kaynak circuit breaker ile bir süre hiç çağrılmaz.
- Görünüm endpoint'i sadece okur. Yazma işlemleri her zaman ilgili kaynağın kendi endpoint'ine gider.

### Kısmi hata

Kaynaklardan biri cevap vermezse ne olacağı, sözleşmede bölüm bazında yazılır:

| Durum | Cevap |
| --- | --- |
| Kritik kaynak (profil) bulunamadı | 404 |
| Kritik kaynak cevap vermedi | 502, 503 veya 504; tüm istek başarısız |
| Kritik olmayan bir kaynak cevap vermedi | 200; o bölüm `null`, `meta.sections` içinde `UNAVAILABLE`, `meta.notice` içinde uyarı. Birden fazla bölüm alınamadıysa tek bir özet uyarı döner; hangi bölümlerin eksik olduğu `meta.sections` içindedir |
| Kullanıcının bir bölümü görme yetkisi yok | 200; o bölüm `null`, `meta.sections` içinde `FORBIDDEN` |
| Kaynak cevap verdi ama veri yok | 200; boş liste `[]` veya sıfır değerler, durum `OK` |

Buradaki ince ama önemli ayrım şudur: **`null` "alınamadı", `[]` "yok" demektir.** İstemci birinde "şu an gösterilemiyor, tekrar dene", diğerinde "açık talep yok" yazar. İkisini karıştırmak, temsilcinin müşteriye yanlış bilgi vermesine yol açar.

Kısmi başarı için 207 Multi-Status kullanılmaz. Cevap 200'dür, ayrıntı `meta` içindedir.

### Döngüsel ilişkiler

Kayıtlar birbirine iki yönlü bağlıdır: müşterinin siparişleri, siparişin müşterisi vardır. Destek talebi bir siparişe, sipariş bir müşteriye, müşteri de destek taleplerine bağlıdır. Bunlar kontrolsüzce gömülürse sonsuz bir JSON ya da çok ağır bir sorgu ortaya çıkar.

**1. Her kaynağın iki şeması olur: tam ve özet.**

```yaml
Customer:              # GET /customers/7 cevabı
  id, name, email, phone, segment, addresses[], createdAt, ...
CustomerRef:           # başka bir kaydın içinde göründüğünde
  id, name             # başka hiçbir ilişki taşımaz
```

Özet şemalar hiçbir ilişki alanı taşımaz. Bu sayede döngü yapısal olarak imkansız hale gelir: `Order.customer` bir `CustomerRef`'tir ve `CustomerRef`'in siparişleri yoktur.

**2. Geri referans her zaman özet ya da ID'dir.** Siparişin içindeki müşteri `CustomerRef`, destek talebinin içindeki sipariş `{ "id": 40 }` olarak döner. İstemci daha fazlasını isterse o kaydı kendi endpoint'inden alır.

**3. `include` geri dönemez.** `GET /customers/7?include=orders.customer` gibi bir istek, başladığı kaynağa geri döndüğü için **400** alır. Derinlik sınırı (2) da aynı korumayı sağlar.

**4. Veritabanı nesneleri doğrudan döndürülmez.** ORM entity'leri genelde iki yönlü ilişki taşır. Doğrudan JSON'a çevrildiklerinde ya sonsuz döngüye girerler (Java'da Jackson'ın `StackOverflowError` hatası bilinen bir örnektir) ya da her ilişki için ayrı sorgu atarlar. Her endpoint, sözleşmedeki şemaya karşılık gelen bir DTO döndürür.

### Döngüsel bağımlı oluşturma

Bazen iki kayıt birbiri olmadan oluşturulamaz. Örneğin üye olmadan alışveriş yapan biri için sipariş bir müşteriye, müşteri kaydı da ilk siparişe bağlıdır. İki çözüm vardır:

- **Tek istekte birlikte oluştur.** Bağımlı kayıtları kapsayan bir işlem endpoint'i yazılır ve hepsi tek bir transaction'da oluşturulur: `POST /checkouts { "customer": {...}, "shippingAddress": {...}, "items": [...] }` → `201` ve oluşan `customerId` ile `orderId`.
- **Taslak oluştur, sonra bağla.** Kayıtlardan biri eksik alanlarla `DRAFT` olarak oluşturulur, diğeri ona bağlanır ve son adımda taslak tamamlanır. Bu yol, adımların farklı ekranlarda veya farklı zamanlarda yapıldığı akışlar için uygundur.

İstemcinin iki ayrı isteği sırayla atması ve aradaki hatayı kendisinin toparlaması beklenmez.

### Servisler arası döngü

Sipariş servisi müşteri adını göstermek için müşteri servisini, müşteri servisi de "toplam sipariş" için sipariş servisini çağırıyorsa servisler birbirine kilitlenmiştir. Biri yavaşladığında diğeri de yavaşlar; biri çöktüğünde ikisi birden çöker.

Çözüm, istekleri event'lerle değiştirmektir. Sipariş servisi her siparişte bir `OrderPlaced` event'i publish eder. Müşteri servisi bu event'i dinleyip kendi tarafında bir özet tutar (`orderCount`, `lastOrderAt`, `lifetimeValue`). Sipariş servisi de müşteri adını sipariş anında kendi kaydına kopyalar. Bu kopya veri biraz gecikmeli olabilir; ekranda "son güncelleme" zamanı gösterilir.

### N+1: listede her satır için istek atmak

20 siparişlik bir listede her siparişin müşteri adını göstermek için 20 ayrı istek atılmaz.

- **Sunucu tarafında:** İlişkili kayıtlar tek sorguda veya batch bir çağrıyla alınır (`WHERE id IN (...)`, DataLoader kalıbı).
- **İstemci tarafında:** Batch okuma endpoint'i kullanılır: `GET /customers?ids=3,7,12,19` (en fazla 100 ID; bulunamayan ID'ler sessizce atlanır ve cevapta yer almaz).

### Karar özeti

| Durum | Çözüm |
| --- | --- |
| Aynı servis, yakın ilişki (sipariş + kalemler) | `include`, derinlik en fazla 2 |
| Farklı servisler, tek ekran | Görünüm endpoint'i veya BFF |
| 2–3 bağımsız bölüm | İstemci paralel çağırır |
| Bir bölüm alınamadı | 200, bölüm `null`, `meta.sections` ve `notice` |
| İki yönlü ilişki | Tam ve özet şema; geri referans her zaman özet |
| Birbirine bağımlı oluşturma | Tek işlem endpoint'i veya taslak ve bağlama |
| Servisler birbirini çağırıyor | Event'ler ve okuma için kopya veri |
| Listede her satır için ilişkili kayıt | Batch yükleme veya `?ids=` endpoint'i |

## 13. Güvenlik, authorization ve limitler

### Authentication

- Her istek `Authorization: Bearer <access token>` header'ı taşır. Token query parametresinde (`?token=`) taşınmaz; URL'ler loglara, tarayıcı geçmişine ve `Referer` header'ına düşer.
- Access token kısa ömürlüdür (10–15 dakika). Tarayıcı istemcilerinde refresh token `HttpOnly; Secure; SameSite=Strict` bir cookie'de, yolu sadece `/auth` ile sınırlı olarak taşınır; JavaScript ona erişemez.
- **Refresh token rotation:** Her yenilemede yeni bir refresh token verilir, eskisi geçersiz olur. İptal edilmiş bir token tekrar kullanılırsa (çalınma şüphesi) kullanıcının tüm session'ları kapatılır.
- Şifre değiştirme ve şifre sıfırlama, diğer tüm session'ları kapatır.
- Token'ın hangi API için verildiği `aud` claim'inde yazar. Bir API'ye ait token diğerinde kabul edilmez.

### Kullanıcı varlığını sızdırmamak

- Girişte hatalı e-posta ile hatalı şifre aynı cevabı alır: `401 INVALID_CREDENTIALS`.
- "Şifremi unuttum" ve "doğrulama mailini tekrar gönder" istekleri, hesap olsa da olmasa da `202` döner.
- Başka bir tenant'a ait kayıt için 403 değil 404 döner.

### Authorization

- Yetki her istekte sunucuda kontrol edilir. İstemciye dönen `permissions` veya `allowedActions` alanları sadece arayüzde buton göstermek içindir; güvenlik bunlara dayanmaz.
- Rol kontrolü ("manager mı?") ile sahiplik kontrolü ("bu kayıt onun mu?") ayrı ayrı yapılır. İkincisinin unutulması, OWASP API Top 10 listesinin bir numaralı açığıdır (BOLA: Broken Object Level Authorization).
- İstemcinin gönderdiği body'de yetki alanı kabul edilmez (mass assignment). `PATCH /users/7 { "role": "admin" }` gibi bir istek, sözleşmede ayrıca izin verilmemişse 422 döner. Body'ler sözleşmedeki şemaya göre doğrulanır; bilinmeyen alanlar reddedilir.

### Multi-tenant sistemler

- Tenant kimliği token'dan okunur, URL'den veya body'den değil.
- Her sorgu tenant filtresi içermek zorundadır. Bunu her geliştiricinin hatırlamasına bırakmak yerine veri erişim katmanında zorunlu kıl: ORM filtresi, ortak bir sorgu yardımcısı ya da PostgreSQL row-level security.
- İç içe ilişkilerde (`/orders/42/items`) hem ebeveynin hem çocuğun aynı tenant'a ait olduğu kontrol edilir.

### Rate limit

- Giriş, kayıt ve şifre sıfırlama gibi endpoint'ler hem IP hem hesap başına sınırlanır (örneğin 5 başarısız denemeden sonra 15 dakika).
- Genel istekler kullanıcı veya API key'i başına sınırlanır (örneğin dakikada 300).
- Pahalı işlemler (export, batch işlem) ayrı ve daha düşük bir kotaya sahiptir.
- Cevaplar kalan hakkı gösterir:

```http
RateLimit-Limit: 300
RateLimit-Remaining: 287
RateLimit-Reset: 41
```

Limit aşılırsa `429` ve `Retry-After` header'ı döner.

### Diğer kurallar

- Sadece HTTPS kullanılır; HTTP istekleri redirect edilmez, reddedilir.
- CORS'ta `Access-Control-Allow-Origin: *` kullanılmaz; izin verilen origin'ler listelenir.
- Request body'sinin bir boyut sınırı vardır (örneğin JSON için 1 MB).
- Her cevap bir `X-Request-Id` header'ı taşır. İstemci kendi ID'sini gönderirse sunucu aynısını kullanır.
- Şifre, token, kart numarası gibi hassas alanlar loglanmaz; loglarda maskelenir.
- `GET /health` (liveness) ve `GET /ready` (veritabanı, queue ve storage bağlantıları) authentication gerektirmez ve iç detay dönmez.

## 14. API ayrımı ve versiyonlama

### Ne zaman ayrı bir API?

Kullanıcı kitlesi, güvenlik gereksinimi veya yük profili belirgin şekilde farklıysa API'ler ayrı sözleşmelere bölünür. Tipik bir üründe üç API olur:

| API | Base path | Kim kullanır | Neden ayrı |
| --- | --- | --- | --- |
| Uygulama | `/api/v1` | Son kullanıcılar ve onların yöneticileri | Ürünün kendisi; yazma ağırlıklı |
| Raporlama | `/reports/v1` | Yönetici rolleri | Ağır aggregate sorguları; ileride read replica'ya veya ayrı servise taşınabilir |
| Backoffice | `/admin/v1` | Platform operatörü (kendi ekibin) | Tenant'lar arası erişim, ayrı kullanıcı tablosu, 2FA, VPN veya IP kısıtı |

Dikkat edilecek noktalar:

- **Şirket yöneticisi ile platform admini farklı kişilerdir.** Şirket içi yönetim (kullanıcı davet etme, rolleri düzenleme) uygulama API'sinde kalır. Backoffice, tüm tenant'ları gören ve altyapıyı (queue'lar, outbox, scheduled job'lar, mail logları) yöneten ekibe aittir.
- **Sözleşmeler ayrı, kod başlangıçta ortak olabilir.** Üç API tek bir uygulamada (modüler monolit) farklı route prefix'leriyle çalışabilir. Modül sınırları temiz tutulursa sonradan ayrı servislere bölmek kolaydır.
- **Token'lar ayrıdır.** Uygulama token'ı backoffice'te, backoffice token'ı uygulamada geçmez.
- **Backoffice'teki her yazma işlemi** zorunlu bir `reason` alanı ister ve audit log'a yazılır.
- **Kullanıcı adına işlem (impersonation)** gerekiyorsa kısa süreli, tercihen salt okunur bir token üretilir; token'da işlemi yapan admin'in kimliği de yer alır.

### Versiyonlama

Major versiyon URL'de yer alır: `/api/v1`. Küçük ve geriye uyumlu değişiklikler versiyon gerektirmez.

| Değişiklik | Kırıcı mı? |
| --- | --- |
| Yeni endpoint eklemek | Hayır |
| Cevaba yeni alan eklemek | Hayır |
| İsteğe opsiyonel alan eklemek | Hayır |
| Enum'a yeni değer eklemek | Hayır, istemciler bilinmeyen değere dayanıklıysa |
| Yeni hata kodu eklemek | Hayır |
| Alan silmek veya yeniden adlandırmak | Evet |
| Alanın tipini değiştirmek | Evet |
| İsteğe yeni zorunlu alan eklemek | Evet |
| Enum'dan değer çıkarmak | Evet |
| Bir hatanın status kodunu değiştirmek | Evet |
| Varsayılan sıralamayı veya sayfa boyutunu değiştirmek | Evet |

**Ne zaman yeni versiyon gerekir?** Geriye uyumluluk tercih edilir ama zorunlu değildir. Karar, API'yi kimin kullandığına bağlıdır:

- API'yi sadece aynı ekibin, birlikte deploy edilen istemcisi kullanıyorsa (örneğin tek bir web frontend'i), kırıcı değişiklik yapılabilir. Backend ve frontend aynı sürümde birlikte güncellenir; yeni versiyon açmaya gerek yoktur.
- API'yi senin kontrol etmediğin istemciler kullanıyorsa (mobil uygulama, dış entegrasyon, başka ekip), kırıcı değişiklik eski istemcileri bozar. Bu durumda aşağıdaki süreç uygulanır. Mobil uygulamalarda dikkatli olmak gerekir: kullanıcılar uygulamayı güncellemeyebilir ve eski sürüm aylarca çalışmaya devam eder.

**Dışarıdan kullanılan bir API'de kırıcı değişiklik gerektiğinde:**

1. Yeni davranış `/v2` altında yayımlanır; `/v1` çalışmaya devam eder.
2. Eski endpoint'ler `Deprecation` ve `Sunset` header'larıyla işaretlenir: `Sunset: Wed, 30 Jun 2027 00:00:00 GMT`.
3. Kullanım izlenir; kapatma tarihi istemcilere önceden duyurulur.
4. Tarih geldiğinde eski versiyon 410 döner.

**İstemciler için kural:** Bilinmeyen alanlar yok sayılır. Bilinmeyen bir enum değeri genel bir "diğer" durumu olarak gösterilir, uygulama çökmez.

## 15. Sözleşme ve araçlar

Bir OpenAPI sözleşmesi olması önerilir ama zorunlu değildir. Sözleşmeye iki yoldan ulaşılır:

| Yol | Nasıl | Ne zaman uygun |
| --- | --- | --- |
| Contract-first | Sözleşme elle yazılır; kod ve istemci ondan üretilir | Frontend ve backend paralel geliştiriliyor; birden fazla istemci veya dış entegrasyon var; API birden fazla dilde yazılıyor |
| Code-first | Kod yazılır; sözleşme koddan üretilir (springdoc, NestJS Swagger, FastAPI, swag) | Tek ekip ve tek istemci var; hızlı ilerlemek önemli |

Hangi yol seçilirse seçilsin kural aynıdır: yayımlanan sözleşme gerçek davranışı anlatır. Code-first'te sözleşme CI'da koddan üretilir ve elle düzenlenmez.

### Contract-first akışı

1. **Sözleşmeyi yaz.** Endpoint'ler, istek ve cevap şemaları, hata cevapları ve kurallar (`description` alanlarında) OpenAPI dosyasına yazılır.
2. **Gözden geçir.** Sözleşme bir pull request olarak açılır. Frontend ve backend geliştiricileri kod yazılmadan önce üzerinde anlaşır.
3. **Lint'ten geçir.** Bu rehberdeki kuralların çoğu otomatik kontrol edilebilir: isimlendirme, her operasyonda hata cevapları, `operationId` benzersizliği.
4. **Kodu üret.** İstemci tipleri ve fonksiyonları, sunucu tarafındaki DTO'lar ve arayüzler sözleşmeden üretilir.
5. **Mock ile paralel çalış.** Frontend, backend hazır olmadan sözleşmeden üretilen mock sunucuya karşı geliştirilir.
6. **Sözleşmeye karşı test et.** Gerçek sunucunun cevaplarının sözleşmeye uyduğu otomatik testlerle doğrulanır. Aynı API'nin birden fazla implementasyonu varsa (farklı dillerde) hepsi aynı test paketini geçmek zorundadır.

### Dosya düzeni

```text
api/
├── common.yaml          # ortak şemalar: Problem, Money, PageMeta, parametreler, hata cevapları
├── app-api.yaml         # uygulama API'si
├── reports-api.yaml     # raporlama API'si
├── admin-api.yaml       # backoffice API'si
├── errors.yaml          # hata kodu kataloğu
├── redocly.yaml         # lint kuralları
└── dist/                # tek dosyaya birleştirilmiş çıktılar (kod üreticiler için)
```

Ortak parçalar `$ref: './common.yaml#/components/schemas/Problem'` gibi referanslarla paylaşılır. Kod üreticilerin çoğu tek dosya istediği için CI'da önce birleştirme (bundle) yapılır.

### Araçlar

| İş | Araç | Komut |
| --- | --- | --- |
| Lint | Redocly CLI veya Spectral | `npx @redocly/cli lint app-api.yaml` |
| Tek dosyaya birleştirme | Redocly CLI | `npx @redocly/cli bundle app-api.yaml -o dist/app-api.yaml` |
| Dokümantasyon | Redocly, Swagger UI, Scalar | `npx @redocly/cli preview-docs app-api.yaml` |
| Mock sunucu | Prism | `npx @stoplight/prism-cli mock dist/app-api.yaml` |
| TypeScript istemci | openapi-typescript, orval | `npx openapi-typescript dist/app-api.yaml -o src/api/app.d.ts` |
| Go | oapi-codegen, ogen | şemalardan struct ve server arayüzü |
| Java / Kotlin | openapi-generator | DTO'lar ve controller arayüzleri |
| Kırıcı değişiklik kontrolü | oasdiff | `oasdiff breaking old.yaml new.yaml` (CI'da PR'larda çalışır) |

OpenAPI 3.1'i destekleme düzeyi araçtan araca değişir. Özellikle `type: [string, 'null']` ve `if/then` gibi yapılar bazı kod üreticilerde sorun çıkarabilir. Bir üretici bir şemada takılırsa o şemayı elle yazmak, bütün sözleşmeyi eski sürüme indirmekten daha iyidir.

### Sözleşmede her operasyon için bulunması gerekenler

- Benzersiz bir `operationId` (üretilen fonksiyon adı olur: `listOrders`, `confirmOrder`).
- Kısa bir `summary` ve iş kurallarını anlatan bir `description`.
- Bu işlemin dönebileceği **tüm** status kodları ve hangi durumda hangi `code` ile döndüğü.
- Gerekiyorsa `If-Match`, `Idempotency-Key` gibi header'lar.
- Listelerde izin verilen sıralama alanları, varsayılan sıralama ve filtreler.
- Yetki gereksinimi (hangi rol veya yetki).

## 16. Uçtan uca örnek: sipariş kaynağı

Aşağıdaki set, bu rehberdeki kuralların bir kaynak üzerinde birlikte nasıl uygulandığını gösterir. Yeni bir kaynak tasarlarken şablon olarak kullanılabilir.

### Endpoint listesi

| Metot | Yol | Amaç | Başarı |
| --- | --- | --- | --- |
| GET | `/orders` | Listele (offset, filtre, sıralama) | 200 |
| POST | `/orders` | Oluştur (`Idempotency-Key` zorunlu) | 201 |
| GET | `/orders/{id}` | Detay (ETag döner) | 200 |
| PATCH | `/orders/{id}` | Kısmi güncelle (`If-Match` zorunlu) | 200 |
| DELETE | `/orders/{id}` | Sil (sadece `DRAFT` durumunda) | 204 |
| POST | `/orders/{id}/confirm` | DRAFT → CONFIRMED | 200 |
| POST | `/orders/{id}/cancel` | CONFIRMED → CANCELLED (gerekçe zorunlu) | 200 |
| POST | `/orders/{id}/ship` | CONFIRMED → SHIPPED | 200 |
| GET | `/orders/{id}/items` | Kalemler (pagination'sız, en fazla 100) | 200 |
| GET | `/orders/{id}/activity` | Değişiklik geçmişi (cursor) | 200 |
| POST | `/orders/batch-cancel` | Batch iptal (kalem bazında sonuç) | 200 |
| POST | `/exports` | Sipariş listesini dışa aktar | 202 |

Bu endpoint'lerin arkasındaki durum geçişleri:

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST /orders
    DRAFT --> CONFIRMED: confirm
    DRAFT --> [*]: DELETE
    CONFIRMED --> CANCELLED: cancel (gerekçe zorunlu)
    CONFIRMED --> SHIPPED: ship
```

### Oluşturma

```http
POST /api/v1/orders
Authorization: Bearer eyJhbGciOi...
Idempotency-Key: 5f1c2a9e-7b1d-4c3e-9a8f-2d6e4b0c1a77
Content-Type: application/json
Accept-Language: tr

{
  "customerId": 7,
  "items": [
    { "productId": 15, "quantity": 2 },
    { "productId": 22, "quantity": 1 }
  ],
  "deliveryDate": "2026-11-25",
  "note": "Kapıya bırakın"
}
```

```http
HTTP/1.1 201 Created
Location: /api/v1/orders/42
ETag: "1"
Content-Language: tr
X-Request-Id: 01JD3K9Z6Q2W8
Content-Type: application/json

{
  "data": {
    "id": 42,
    "status": "DRAFT",
    "customer": { "id": 7, "name": "Ayşe Yılmaz" },
    "items": [
      { "id": 301, "product": { "id": 15, "name": "Kablosuz mouse" }, "quantity": 2,
        "unitPrice": { "amount": "450.00", "currency": "TRY" } },
      { "id": 302, "product": { "id": 22, "name": "Mousepad" }, "quantity": 1,
        "unitPrice": { "amount": "150.00", "currency": "TRY" } }
    ],
    "total": { "amount": "1050.00", "currency": "TRY" },
    "deliveryDate": "2026-11-25",
    "note": "Kapıya bırakın",
    "allowedActions": ["EDIT", "DELETE", "CONFIRM"],
    "version": 1,
    "createdAt": "2026-11-20T09:30:00Z",
    "updatedAt": "2026-11-20T09:30:00Z"
  }
}
```

### Listeleme

```http
GET /api/v1/orders?status=CONFIRMED&status=SHIPPED&createdFrom=2026-11-01&sort=-total&page=1&size=2
```

```json
{
  "data": [
    { "id": 40, "status": "SHIPPED", "customer": { "id": 3, "name": "Mehmet Kaya" },
      "total": { "amount": "8900.00", "currency": "TRY" }, "createdAt": "2026-11-12T14:02:00Z" },
    { "id": 38, "status": "CONFIRMED", "customer": { "id": 7, "name": "Ayşe Yılmaz" },
      "total": { "amount": "3200.00", "currency": "TRY" }, "createdAt": "2026-11-08T10:45:00Z" }
  ],
  "meta": {
    "page": 1, "size": 2, "totalItems": 14, "totalPages": 7,
    "totals": { "amount": "41250.00", "currency": "TRY" }
  }
}
```

### Durum geçişi ve uyarı

```http
POST /api/v1/orders/42/confirm
If-Match: "1"
```

```json
{
  "data": { "id": 42, "status": "CONFIRMED", "allowedActions": ["CANCEL", "SHIP"], "version": 2, "...": "..." },
  "meta": {
    "notice": {
      "code": "STOCK_LOW", "level": "WARNING", "message": "Kablosuz mouse stokta 2 adet kaldı.",
      "field": "items[0].productId"
    }
  }
}
```

### Aynı kaydı iki kişi aynı anda değiştirirse

```http
PATCH /api/v1/orders/42
If-Match: "1"
Content-Type: application/merge-patch+json

{ "note": "Komşuya bırakın" }
```

```http
HTTP/1.1 412 Precondition Failed
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/precondition-failed",
  "title": "Kayıt başka biri tarafından değiştirildi",
  "status": 412,
  "code": "VERSION_MISMATCH",
  "detail": "Kayıt şu anda 2. sürümde. Sayfayı yenileyip tekrar deneyin.",
  "traceId": "01JD3M4R8T1Y5"
}
```

### Geçersiz durum geçişi

```http
POST /api/v1/orders/40/cancel
If-Match: "5"
Content-Type: application/json

{ "reason": "Müşteri vazgeçti" }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/conflict",
  "title": "Sipariş kargoya verilmiş",
  "status": 409,
  "code": "ORDER_ALREADY_SHIPPED",
  "detail": "Kargoya verilmiş bir sipariş iptal edilemez; iade sürecini başlatın.",
  "traceId": "01JD3N7W2K9P4"
}
```

### Doğrulama hatası

```http
POST /api/v1/orders
Idempotency-Key: 0b3e...
Content-Type: application/json

{ "customerId": 7, "items": [], "deliveryDate": "2026-11-18" }
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Doğrulama hatası",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "traceId": "01JD3P1C6V3H8",
  "errors": [
    { "field": "items", "code": "TOO_FEW_ITEMS", "message": "En az bir ürün eklenmeli.", "params": { "min": 1 } },
    { "field": "deliveryDate", "code": "DATE_IN_PAST", "message": "Teslim tarihi geçmişte olamaz." }
  ]
}
```

### OpenAPI sözleşmesinden bir parça

```yaml
/orders/{id}/cancel:
  post:
    operationId: cancelOrder
    summary: Siparişi iptal et (CONFIRMED → CANCELLED)
    description: |
      Sadece `CONFIRMED` durumdaki siparişler iptal edilebilir.
      - Kargoya verilmişse: 409 ORDER_ALREADY_SHIPPED
      - Kullanıcı siparişin sahibi veya manager değilse: 403 INSUFFICIENT_ROLE
      Stok iadesi ve müşteri bildirimi outbox üzerinden yapılır.
    parameters:
      - $ref: './common.yaml#/components/parameters/Id'
      - $ref: './common.yaml#/components/parameters/IfMatch'
    requestBody:
      required: true
      content:
        application/json:
          schema:
            type: object
            required: [reason]
            properties:
              reason: { type: string, minLength: 5, maxLength: 500 }
    responses:
      '200':
        description: İptal edildi.
        headers:
          ETag: { $ref: './common.yaml#/components/headers/ETag' }
        content:
          application/json:
            schema: { $ref: '#/components/schemas/OrderResponse' }
      '401': { $ref: './common.yaml#/components/responses/Unauthorized' }
      '403': { $ref: './common.yaml#/components/responses/Forbidden' }
      '404': { $ref: './common.yaml#/components/responses/NotFound' }
      '409': { $ref: './common.yaml#/components/responses/Conflict' }
      '412': { $ref: './common.yaml#/components/responses/PreconditionFailed' }
      '422': { $ref: './common.yaml#/components/responses/UnprocessableEntity' }
      '428': { $ref: './common.yaml#/components/responses/PreconditionRequired' }
```

## 17. Yapılmaması gerekenler ve kontrol listesi

### Yapılmaması gerekenler

| Yanlış | Doğrusu |
| --- | --- |
| `200` + `{ "success": false, "error": "..." }` | 4xx/5xx + Problem body'si |
| Uydurma status kodu (460, 499, 7xx) | Standart kod + body'de `code` |
| Her hata için 400 | Karar ağacına göre 401, 403, 404, 409, 422 |
| Boş liste için 404 | 200 + `"data": []` |
| Her başarılı cevapta zorunlu `message` | UI metni istemcide; sadece gerekirse `meta.notice` |
| `GET /getOrders`, `POST /orders/42/delete` | `GET /orders`, `DELETE /orders/42` |
| `PATCH { "status": "SHIPPED" }` | `POST /orders/42/ship` |
| `/companies/5/orders` (tenant URL'de) | Tenant token'dan okunur |
| Para için float: `"total": 1050.5` | `{ "amount": "1050.50", "currency": "TRY" }` |
| Yerel saat: `"2026-11-20 12:30"` | UTC ISO 8601: `"2026-11-20T09:30:00Z"` |
| Enum için sayı: `"status": 3` | `"status": "SHIPPED"` |
| `?size=all`, `?paginate=false` veya sınırsız liste | Amaca özel endpoint: lookup, summary, sync veya export |
| `size` sınırını sessizce düzeltmek | 400 dönmek |
| `sort` değerini doğrudan SQL'e yazmak | Whitelist, bilinmeyen alana 400 |
| Uzun işlemi HTTP isteğinin içinde yapmak | 202 + queue + polling |
| Transaction içinden doğrudan mail veya queue mesajı | Transactional outbox |
| Token'ı query parametresinde taşımak | `Authorization` header'ı |
| Dili `?lang=tr` ile seçmek | `Accept-Language` header'ı |
| Biçimlendirilmiş değer dönmek: `"1.250,50 ₺"`, `"20 Kasım 2026"` | Ham değer; biçimlendirme istemcide |
| 500 cevabında stack trace | Sadece `traceId` |
| Başka tenant'ın kaydı için 403 | 404 |
| Sözleşmenin koddan farklı davranışı anlatması | Contract-first ya da sözleşmeyi CI'da koddan üretmek |
| Doğrulamayı sadece istemcide yapmak | Her alan sunucuda doğrulanır |
| Sınırı olmayan string, sayı veya dizi alanı | Her alan için iş kuralına göre min/max |
| İlk hatada durup tek hata dönmek | Tüm alan hataları tek seferde `errors[]` içinde |

### Yeni endpoint kontrol listesi

Bir endpoint yayımlanmadan önce:

**Tasarım**

- [ ] Yol çoğul isim ve kebab-case; fiil yok (action endpoint'leri hariç).
- [ ] Metot doğru; GET'in yan etkisi yok.
- [ ] Durum değişikliği varsa ayrı bir action endpoint'i olarak tanımlandı.
- [ ] `operationId`, `summary` ve iş kurallarını anlatan `description` yazıldı.

**İstek**

- [ ] Body, query, path ve header'daki her alan doğrulanıyor: zorunluluk, tip, uzunluk veya değer sınırı, format ve iş kuralı (bölüm 9).
- [ ] Bilinmeyen body alanları reddediliyor.
- [ ] PATCH ise `application/merge-patch+json` ve `minProperties: 1` kullanıldı.
- [ ] Değişen bir kayıtsa `If-Match` zorunlu.
- [ ] Para veya stok etkisi olan bir POST ise `Idempotency-Key` zorunlu.
- [ ] Para, tarih, ID, enum alanları bölüm 8'deki biçimlerde.
- [ ] Dile göre değişen içerik varsa `Accept-Language` dikkate alınıyor; cevapta `Content-Language` ve `Vary: Accept-Language` dönüyor.

**Cevap**

- [ ] Başarılı cevap `{ data, meta? }` zarfında.
- [ ] Oluşturmada `201` + `Location`; asenkron işte `202` + `Location`.
- [ ] Liste ise pagination stratejisi seçildi; sıralama alanları ve varsayılan sıralama yazıldı.
- [ ] İlişkili kayıtlar ekranda gösterilecek kadar özet bilgiyle dönüyor.

**Hatalar**

- [ ] Dönebilecek tüm status kodları listelendi.
- [ ] Her business hatasının `code` değeri hata kataloğuna eklendi.
- [ ] Yetki kuralı (rol ve sahiplik) yazılı.
- [ ] Tenant izolasyonu düşünüldü; başka tenant'ın kaydı 404 dönüyor.

**Sınırlar ve kalite**

- [ ] Liste boyutu, dosya boyutu ve batch işlem kalem sayısının bir üst sınırı var.
- [ ] Rate limit gerekip gerekmediği değerlendirildi.
- [ ] Sözleşme varsa lint hatasız geçiyor.
- [ ] Kırıcı değişiklik varsa bilinçli yapıldı; dış istemciler etkileniyorsa versiyonlandı (bölüm 14).
- [ ] Testler yazıldı: başarılı durum, her hata kodu, doğrulama kurallarının sınır değerleri, yetkisiz erişim ve başka tenant'ın verisi.

### Kaynaklar

- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) — metotlar, status kodları, koşullu istekler
- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457) — hata formatı
- [RFC 7396: JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) — PATCH body'si
- [RFC 8594: The Sunset HTTP Header](https://www.rfc-editor.org/rfc/rfc8594) — versiyon kapatma
- [OpenAPI Specification 3.1](https://spec.openapis.org/oas/v3.1.0) — sözleşme formatı
- [OWASP API Security Top 10](https://owasp.org/API-Security/) — API güvenlik açıkları
