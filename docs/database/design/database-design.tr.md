# Veritabanı Tasarım Rehberi

[🇬🇧 English](database-design.md) | 🇹🇷 Türkçe

## 1. Amaç ve temel ilkeler

Bu rehber, ilişkisel bir veritabanının şemasının nasıl tasarlanacağını, nasıl adlandırılacağını ve nasıl değiştirileceğini tanımlar. Örnekler PostgreSQL ile yazılmıştır; kuralların büyük kısmı MySQL, SQL Server ve diğer ilişkisel veritabanları için de geçerlidir. Farklılaştığı yerler ayrıca belirtilir. Örnek alan olarak bir sipariş sistemi (`customers`, `orders`, `products`) kullanılır.

Rehber yedi ilkeye dayanır:

1. **Veritabanı kuralların son savunma hattıdır.** Uygulama koduna güvenilmez; bir gün başka bir servis, bir script ya da elle yazılmış bir sorgu aynı tabloya yazar. Zorunlu alan `NOT NULL`, benzersiz değer `UNIQUE`, ilişki `FOREIGN KEY`, değer aralığı `CHECK` ile korunur.
2. **Şema bir sözleşmedir.** Tablo ve kolon adları uygulamadan, raporlardan, ETL işlerinden ve insanlardan okunur. Bir kez yayımlanan isim kolay değişmez; bu yüzden ilk seferde doğru konur.
3. **Tutarlılık zekâdan önemlidir.** Her tabloda aynı isimlendirme, aynı standart kolonlar, aynı tipler kullanılır. Bir kolonun adına bakarak tipini ve anlamını tahmin edebilmek gerekir.
4. **Önce doğruluk, sonra performans.** Şema önce normalize tasarlanır. Denormalizasyon (kopya veri, önceden hesaplanmış toplam) ölçülmüş bir performans sorunu olduğunda ve nasıl senkron tutulacağı yazılı olduğunda yapılır.
5. **Her değişiklik bir migration'dır.** Şema elle değiştirilmez. Her değişiklik versiyonlanmış bir migration dosyası olarak kodla birlikte ilerler.
6. **Silmek, değiştirmekten zordur.** Kolon ve tablo kaldırmak, tip değiştirmek kesinti ve veri kaybı riski taşır. Yeni bir şey eklemek her zaman güvenlidir; mevcut bir şeyi değiştirmek adım adım yapılır (bölüm 10).
7. **Veri modeli API modeliyle aynı değildir.** Tablolar verinin nasıl saklandığını, API şemaları nasıl sunulduğunu tanımlar. İkisi arasında her zaman bir dönüşüm katmanı (DTO) bulunur.

**Bu rehberdeki kelimeler:** *Zorunlu* yazan kurallara istisnasız uyulur. *Önerilir* yazan kurallardan ancak gerekçesi yazılı olarak sapılabilir.

## 2. İsimlendirme

Tüm isimler küçük harf ve snake_case yazılır, İngilizcedir ve kısaltma içermez. PostgreSQL tırnaksız isimleri küçük harfe çevirir; `OrderItems` diye oluşturulan bir tablo, her sorguda `"OrderItems"` diye tırnakla yazılmak zorunda kalır.

### Özet tablo

| Nesne | Kural | Doğru | Yanlış |
| --- | --- | --- | --- |
| Tablo | Çoğul, snake_case | `orders`, `order_items` | `Order`, `tbl_order`, `OrderItems` |
| Kolon | Tekil, snake_case | `first_name`, `total_amount` | `FirstName`, `fname`, `col_total` |
| Primary key kolonu | `id` | `id` | `order_id` (kendi tablosunda), `ID`, `pk` |
| Foreign key kolonu | `<tekil_tablo>_id` | `customer_id`, `parent_id` | `customer`, `cust_id`, `fk_customer` |
| Pivot tablo | İki tablonun adı, alfabetik ya da anlamlı bir isim | `product_tags`, `team_members` | `products_tags_rel`, `xref1` |
| Boolean | `is_`, `has_`, `can_` ile başlar | `is_active`, `has_invoice` | `active`, `invoice_flag`, `status_bool` |
| Zaman damgası | `_at` ile biter | `created_at`, `shipped_at` | `created`, `ship_date_time` |
| Takvim tarihi | `_on` veya `_date` ile biter | `delivery_date`, `born_on` | `delivery`, `dt` |
| Tutar | Ne olduğu + `_amount` | `total_amount`, `tax_amount` | `total`, `price2` |
| Sayım | `_count` ile biter | `item_count`, `retry_count` | `items`, `num_retry` |
| Kod/Durum | Anlamlı ad | `status`, `currency_code` | `stat`, `cur` |
| Index | `ix_<tablo>__<kolonlar>` | `ix_orders__customer_id_created_at` | `index1`, `orders_idx` |
| Unique | `uq_<tablo>__<kolonlar>` | `uq_users__email` | `users_email_key` (otomatik ad) |
| Foreign key | `fk_<tablo>__<kolon>` | `fk_orders__customer_id` | `orders_ibfk_1` |
| Check | `ck_<tablo>__<kural>` | `ck_orders__total_non_negative` | `check1` |
| Exclusion | `ex_<tablo>__<kural>` | `ex_room_bookings__no_overlap` | (otomatik ad) |
| Primary key | `pk_<tablo>` | `pk_orders` | (otomatik ad) |

### Tablolar

- **Çoğul isim kullanılır:** tablo bir kayıt kümesidir (`orders`). Tekil isim tercih eden ekipler de vardır; önemli olan bir proje içinde tek bir kuralın uygulanmasıdır.
- **Ayrılmış kelimelerden kaçınılır:** `user`, `order`, `group`, `table` gibi kelimeler birçok veritabanında özeldir. Çoğul kullanım (`users`, `orders`) bu sorunu kendiliğinden çözer.
- `tbl_`, `t_` gibi önekler kullanılmaz.
- Modülleri ayırmak gerekiyorsa önek yerine schema kullanılır: `billing.invoices`, `catalog.products`. Önek gerekiyorsa tutarlı olur: `billing_invoices`, `billing_payments`.

### Kolonlar

- Kolon adı tablo adını tekrar etmez: `orders.status` olur, `orders.order_status` olmaz.
- Aynı anlamdaki kolon her tabloda aynı adı taşır. Bir yerde `created_at`, başka yerde `creation_date` olmaz.
- Birim adın içindedir: `weight_grams`, `duration_seconds`, `discount_percent`. Okuyan kişi birimi tahmin etmek zorunda kalmaz.
- Olumsuz boolean kullanılmaz: `is_enabled` olur, `is_not_disabled` olmaz. Çifte olumsuzluk okumayı zorlaştırır.
- Bir kolon birden fazla şey anlatmaz. `type_and_status` gibi birleşik kolonlar iki ayrı kolona bölünür.

### Foreign key'ler

- Ad, referans verilen tablonun tekil hali + `_id`: `customer_id` → `customers.id`.
- Aynı tabloya birden fazla referans varsa ad rolü anlatır: `created_by_user_id`, `approved_by_user_id`, `shipping_address_id`, `billing_address_id`.
- Self-referencing ilişkide ad ilişkiyi anlatır: `parent_id`, `manager_id`.

### Pivot tablolar

- İki tarafın adı birleştirilir: `product_tags` (`products` ↔ `tags`).
- Pivot kendi başına bir anlam taşıyorsa ve fazladan kolonları varsa anlamlı bir isim alır: `team_members` (rolü ve katılma tarihi var), `enrollments` (öğrenci ↔ ders, notu var).

### Constraint ve index adları

Constraint'lere ve index'lere her zaman açıkça isim verilir. Otomatik üretilen adlar (`orders_customer_id_fkey`, `SYS_C0012345`) veritabanına ve sürüme göre değişir. Bu yüzden bir migration'da onları silmek veya değiştirmek gerektiğinde adı tahmin etmek gerekir. Ayrıca bir constraint ihlal edildiğinde hata mesajında bu ad görünür; `uq_users__email` adı, uygulamanın bu hatayı `DUPLICATE_EMAIL` koduna çevirmesini kolaylaştırır.

```sql
ALTER TABLE orders
  ADD CONSTRAINT fk_orders__customer_id
  FOREIGN KEY (customer_id) REFERENCES customers (id);

CREATE INDEX ix_orders__customer_id_created_at
  ON orders (customer_id, created_at DESC);
```

PostgreSQL'de isimler en fazla 63 karakterdir; uzun adlar kısaltılır ama kural bozulmaz.

### Kod ile veritabanı arasında isim dönüşümü

Veritabanı snake_case, kod ve JSON camelCase kullanır (`created_at` ↔ `createdAt`). Bu dönüşüm her dilde tek bir yerde, otomatik olarak yapılır:

| Dil | Araç | Ayar |
| --- | --- | --- |
| Java / Spring | Hibernate | Varsayılan `CamelCaseToUnderscoresNamingStrategy` zaten bunu yapar |
| Go | sqlc / sqlx | sqlc kolon adlarını Go alanlarına otomatik çevirir; JSON için `json:"createdAt"` etiketi |
| Node | Drizzle / Prisma / Knex | Drizzle'da `casing: 'snake_case'`, Prisma'da `@map("created_at")` |

## 3. Veri tipleri ve standart kolonlar

Aynı tür veri her tabloda aynı tiple saklanır.

### Tip seçimi

| Veri | PostgreSQL tipi | Not |
| --- | --- | --- |
| Primary key | `bigint GENERATED ALWAYS AS IDENTITY` veya `uuid` | Bkz. aşağıdaki PK stratejisi |
| Para | `numeric(15,2)` ve yanında `currency_code char(3)` | `float`, `real`, `double` ve `money` tipi kullanılmaz |
| Kur, oran | `numeric(18,8)` | Hassasiyet ihtiyacına göre |
| Zaman damgası | `timestamptz` | `timestamp` (saat dilimsiz) kullanılmaz |
| Takvim tarihi | `date` | Doğum günü, teslim günü, dönem başlangıcı |
| Saat (gün içi) | `time` | "Her gün 08:30" gibi |
| Kısa metin | `text` + `CHECK (char_length(x) <= N)` veya `varchar(N)` | PostgreSQL'de ikisi aynı performanstadır |
| Uzun metin | `text` | |
| Boolean | `boolean NOT NULL DEFAULT false` | `char(1)`, `smallint` ile sahte boolean yapılmaz |
| Durum / tür | `text` + `CHECK (x IN (...))` | Bkz. enum bölümü |
| E-posta | `citext` veya `text` + `lower()` unique index | Büyük/küçük harf duyarsız benzersizlik için |
| Esnek yapı | `jsonb` | Sorgulanacak alanlar kolona çıkarılır |
| IP adresi | `inet` | |
| Dosya | Veritabanında tutulmaz | Dosya object storage'da, tabloda yolu, boyutu ve checksum'ı |

### Primary key stratejisi

| Seçenek | Artısı | Eksisi | Ne zaman |
| --- | --- | --- | --- |
| `bigint` identity | Küçük, hızlı, okunur, sıralı | Kayıt sayısını ve hızı dışarı sızdırır; tahmin edilebilir; dağıtık üretimi zor | Tek veritabanı, iç sistemler, çoğu uygulama |
| UUIDv4 | Tahmin edilemez; her yerde üretilebilir | 16 bayt; rastgele olduğu için index'te dağınık yazım ve performans kaybı | Eski sistemlerle uyum |
| UUIDv7 / ULID | Tahmin edilemez ve zamana göre sıralı; index dostu | 16 bayt | Dışarıya açılan ID'ler, dağıtık sistemler |

Pratik bir orta yol: tabloda `bigint id` (iç ilişkiler için) ve ayrıca `public_id uuid UNIQUE` (API'de gösterilen) tutmak. Hangi yol seçilirse seçilsin, tüm projede aynısı uygulanır.

`SERIAL` yerine `GENERATED ALWAYS AS IDENTITY` kullanılır; standart SQL'dir ve elle ID yazılmasını engeller.

### Neden timestamptz?

`timestamptz` zamanı UTC'ye çevirerek saklar ve okurken session'ın saat dilimine göre gösterir. `timestamp` ise saat dilimi bilgisini atar: sunucu ya da uygulama saat dilimi değiştiğinde aynı değer farklı bir anı gösterir. Uygulama ve veritabanı bağlantısı her zaman UTC ile çalışır; yerel saate çevirme sadece gösterim katmanında yapılır.

### Enum: üç seçenek

| Yöntem | Örnek | Artısı | Eksisi |
| --- | --- | --- | --- |
| `text` + `CHECK` | `status text NOT NULL CHECK (status IN ('DRAFT','CONFIRMED','SHIPPED'))` | Okunur; değer eklemek kolay bir migration | Değer listesi tabloya gömülü |
| Native enum | `CREATE TYPE order_status AS ENUM (...)` | Tip güvenli, kompakt | Değer silmek ve yeniden adlandırmak zahmetli; ORM desteği değişken |
| Lookup tablosu | `order_statuses (code, name, sort_order)` + FK | Değerler veri olarak yönetilir, çeviri ve açıklama tutulabilir | Ek join |

**Öneri:** Kodda sabit olan durumlar için `text` + `CHECK`. Kullanıcının ya da adminin yönettiği listeler (ülkeler, kategoriler, iptal sebepleri) için lookup tablosu. Enum değerleri sayı kodu (1, 2, 3) olarak tutulmaz; veritabanına bakan kişi ne olduğunu anlayamaz.

Değerler UPPER_SNAKE_CASE yazılır (`'DRAFT'`, `'CONFIRMED'`); API'deki ve koddaki enum'larla aynı yazımdır (bkz. [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)), bu yüzden arada bir dönüşüm katmanı gerekmez.

### JSON kolonları

`jsonb` gerçekten esnek ve şeması değişken veri için kullanılır: dış servisten gelen ham payload, kullanıcı tercihleri, audit kaydındaki değişiklik farkları. Şu durumlarda kullanılmaz:

- Alan sık filtreleniyor, sıralanıyor veya join'leniyorsa → ayrı kolon.
- Alan başka bir tabloya referans veriyorsa → FK'li kolon (JSON içinde FK olmaz).
- "Şemayı sonra düşünürüz" diye → şema şimdi düşünülür.

### Standart kolonlar

Her iş tablosu (pivot ve log tabloları hariç) şu kolonlara sahiptir:

```sql
id          bigint      GENERATED ALWAYS AS IDENTITY,
created_at  timestamptz NOT NULL DEFAULT now(),
updated_at  timestamptz NOT NULL DEFAULT now(),
```

Gerektiğinde eklenenler:

| Kolon | Ne zaman | Not |
| --- | --- | --- |
| `version integer NOT NULL DEFAULT 1` | Aynı anda düzenlenebilen kayıtlar | Optimistic locking; her güncellemede +1 |
| `deleted_at timestamptz` | Silinen kayıt geri getirilebilmeli ya da geçmişi korunmalı | Soft delete (bölüm 7) |
| `created_by_user_id bigint` | Kaydı kimin oluşturduğu önemli | FK, nullable (sistem işlemleri için) |
| `updated_by_user_id bigint` | Son değişikliği kimin yaptığı önemli | Tam geçmiş gerekiyorsa audit tablosu |
| `tenant_id bigint NOT NULL` | Multi-tenant sistemler | Bölüm 8 |

`updated_at` değerini uygulama ya da bir trigger günceller. Hangisi seçilirse seçilsin tüm tablolarda aynı yöntem kullanılır. Trigger, uygulama dışından yapılan güncellemeleri de yakaladığı için daha güvenilirdir:

```sql
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders__set_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

### NULL kullanımı

- **Varsayılan `NOT NULL`'dır.** Bir kolon ancak "değer yok" durumu gerçekten anlamlıysa nullable olur (`shipped_at`: henüz kargolanmadı).
- Boolean ve sayım kolonları hiçbir zaman nullable olmaz; varsayılan değerleri vardır.
- Boş string (`''`) "değer yok" anlamında kullanılmaz. Ya `NULL` ya da gerçek bir değer vardır; gerekirse `CHECK (x <> '')` eklenir.

## 4. İlişki türleri

Her ilişki türünün veritabanında bilinen bir karşılığı vardır. Doğru kalıbı seçmek için tek bir soru yeterlidir: "Bir A'nın kaç B'si olabilir, bir B'nin kaç A'sı olabilir?"

| İlişki | Soru | Kalıp | Örnek |
| --- | --- | --- | --- |
| 1-1 | Bir A'nın en fazla bir B'si, bir B'nin tek A'sı | B'de `a_id` + `UNIQUE` | `users` ↔ `user_settings` |
| 1-N | Bir A'nın çok B'si, bir B'nin tek A'sı | B'de `a_id` | `customers` → `orders` |
| N-N | Bir A'nın çok B'si, bir B'nin çok A'sı | Pivot tablo | `products` ↔ `tags` |
| Self-referencing | Bir kayıt aynı tablodaki başka bir kayda bağlı | Aynı tabloda `parent_id` | `categories` ağacı, `employees.manager_id` |
| Polymorphic | Bir kayıt farklı türdeki kayıtlara bağlanabilir | Birkaç yöntem (aşağıda) | Yorumun siparişe veya ürüne bağlanması |

### 1-1

Bir kaydın en fazla bir eşiği vardır. Genelde bir tabloyu bölmek için kullanılır: nadiren okunan, büyük ya da farklı yetkiyle korunan kolonlar ayrı bir tabloya taşınır.

```sql
CREATE TABLE user_settings (
  user_id     bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  locale      text    NOT NULL DEFAULT 'tr',
  timezone    text    NOT NULL DEFAULT 'Europe/Istanbul',
  is_email_opt_in boolean NOT NULL DEFAULT true
);
```

- FK kolonu aynı zamanda PK'dır (ya da `UNIQUE`'tir). 1-1'i 1-N'den ayıran budur; `UNIQUE` unutulursa bir kullanıcının iki ayar satırı olabilir.
- FK, "bağımlı" tarafta durur: ayarlar kullanıcı olmadan var olamaz, tersi mümkündür.
- İki taraf da her zaman birlikte okunuyorsa ve bölmek için bir sebep yoksa, ayrı tablo yerine aynı tabloda kolon olarak kalması daha basittir.

### 1-N

En yaygın ilişkidir. FK, "çok" olan taraftadır.

```sql
CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL,
  status      text   NOT NULL,
  CONSTRAINT fk_orders__customer_id FOREIGN KEY (customer_id) REFERENCES customers (id)
);

CREATE INDEX ix_orders__customer_id ON orders (customer_id);
```

- **PostgreSQL FK kolonlarına otomatik index koymaz.** FK kolonuna index eklemek zorunludur; aksi halde "müşterinin siparişleri" sorgusu ve müşteri silme işlemi tüm tabloyu tarar.
- FK'nin nullable olup olmaması iş kuralıdır: her siparişin mutlaka bir müşterisi varsa `NOT NULL`.

### N-N (pivot tablo)

İki taraf da birden fazla karşılığa sahip olabildiğinde araya bir pivot tablo girer.

```sql
CREATE TABLE product_tags (
  product_id bigint NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id)     ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_product_tags PRIMARY KEY (product_id, tag_id)
);

CREATE INDEX ix_product_tags__tag_id ON product_tags (tag_id);
```

- Bileşik PK aynı çiftin iki kez eklenmesini engeller.
- PK `(product_id, tag_id)` sırasıyla "ürünün etiketleri" sorgusunu hızlandırır. Ters yön ("etiketin ürünleri") için `tag_id` üzerinde ayrı bir index gerekir.

**Pivot'ta ek veri.** İlişkinin kendi bilgisi varsa bu bilgi pivot'ta durur. Bu durumda pivot artık başlı başına bir varlıktır ve anlamlı bir isim alır:

```sql
CREATE TABLE team_members (
  team_id   bigint NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  user_id   bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role      text   NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'APPROVER')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_team_members PRIMARY KEY (team_id, user_id)
);
```

Pivot'a kendi `id`'si, başka tabloların ona referans vermesi gerektiğinde ya da aynı çift birden fazla kez bulunabildiğinde eklenir. Örneğin bir çalışan aynı projede farklı dönemlerde çalışabiliyorsa `(user_id, project_id, started_on)` benzersiz olur ve tablonun kendi `id`'si bulunur.

### Self-referencing (hiyerarşi)

Bir kayıt aynı tablodaki başka bir kayda bağlıdır: kategori ağacı, organizasyon şeması, yorumlara verilen cevaplar. Ağacı saklamanın dört bilinen yöntemi vardır:

| Yöntem | Yapı | Okuma | Yazma / taşıma | Ne zaman |
| --- | --- | --- | --- | --- |
| Adjacency list | `parent_id` | Alt ağaç için recursive CTE | Çok kolay (tek kolon) | Varsayılan seçim; çoğu durum |
| Materialized path | `path = '1/4/9'` (veya PostgreSQL `ltree`) | Alt ağaç tek `LIKE` sorgusu | Taşımayı alt ağacın tamamına yansıtmak gerekir | Sık okunan, seyrek taşınan ağaçlar |
| Closure table | Tüm ata-torun çiftleri ayrı tabloda | Her sorgu hızlı | Taşıma pahalı, ek tablo | Derin ve çok sorgulanan ağaçlar |
| Nested set | `left_value`, `right_value` sayıları | Alt ağaç çok hızlı | Her ekleme birçok satırı günceller | Neredeyse hiç değişmeyen ağaçlar |

Adjacency list ile başlamak ve gerektiğinde yanına `path` eklemek çoğu proje için yeterlidir:

```sql
CREATE TABLE categories (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id bigint REFERENCES categories (id) ON DELETE RESTRICT,
  name      text   NOT NULL,
  CONSTRAINT ck_categories__not_own_parent CHECK (parent_id <> id)
);

CREATE INDEX ix_categories__parent_id ON categories (parent_id);

-- Bir kategorinin tüm alt ağacı
WITH RECURSIVE tree AS (
  SELECT id, parent_id, name, 0 AS depth FROM categories WHERE id = 4
  UNION ALL
  SELECT c.id, c.parent_id, c.name, t.depth + 1
  FROM categories c JOIN tree t ON c.parent_id = t.id
)
SELECT * FROM tree;
```

- `CHECK (parent_id <> id)` sadece doğrudan kendine bağlanmayı engeller. A → B → A gibi daha uzun döngüler uygulama katmanında (taşımadan önce hedefin kendi alt ağacında olmadığı kontrol edilerek) ya da bir trigger ile engellenir.
- Derinlik sınırı bir iş kuralıysa (en fazla 3 seviye) uygulamada kontrol edilir.
- Silme davranışı bilinçli seçilir: `RESTRICT` (altı varsa silinemez), `CASCADE` (alt ağaç da silinir) ya da `SET NULL` (çocuklar köke taşınır).

### Polymorphic (bir kayıt farklı türlere bağlanır)

Bir yorum hem siparişe hem ürüne, bir ek dosya hem faturaya hem destek talebine bağlanabilir. Bunun üç yolu vardır:

**a) Tip ve ID kolonu (ORM'lerin varsayılanı)**

```sql
CREATE TABLE comments (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  commentable_type text   NOT NULL CHECK (commentable_type IN ('ORDER', 'PRODUCT')),
  commentable_id   bigint NOT NULL,
  body             text   NOT NULL
);
CREATE INDEX ix_comments__commentable_type_commentable_id ON comments (commentable_type, commentable_id);
```

Kurması kolaydır ama FK kurulamaz. Veritabanı, `commentable_id`'nin gerçekten var olan bir siparişi gösterdiğini garanti edemez. Sipariş silindiğinde yorumlar sahipsiz kalır.

**b) Her hedef için ayrı nullable FK + CHECK**

```sql
CREATE TABLE comments (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   bigint REFERENCES orders (id)   ON DELETE CASCADE,
  product_id bigint REFERENCES products (id) ON DELETE CASCADE,
  body       text   NOT NULL,
  CONSTRAINT ck_comments__exactly_one_target
    CHECK (num_nonnulls(order_id, product_id) = 1)
);
```

Veri bütünlüğü tam korunur. Hedef türü az ve sabitse (2–4) en iyi seçimdir. Her yeni hedef bir kolon ve bir migration demektir.

**c) Ortak üst tablo (supertype)**

Yorum yapılabilen her şey ortak bir `commentable_entities` tablosunda bir satıra sahip olur. `orders` ve `products` bu tabloya referans verir; `comments` da sadece bu tabloya bağlanır. FK korunur ve yeni tür eklemek kolaydır, ama yapı daha karmaşıktır.

**Öneri:** Hedef sayısı az ve biliniyorsa (b). Hedefler çok ve sık değişiyorsa (a); bu durumda bütünlük uygulamada korunur ve hedef silinirken bağlı kayıtlar da temizlenir. Activity log ve audit log gibi sadece eklenen, "kayıt silinse de geçmişi kalsın" denen tablolarda (a) zaten doğal seçimdir.

## 5. Kısıtlar ve veri bütünlüğü

Uygulamadaki her doğrulama veritabanında da bir karşılığa sahip olmalıdır. Uygulama kullanıcıya anlaşılır bir hata gösterir; veritabanı ise hatalı verinin hiçbir yoldan girmesine izin vermez.

| Kural | Veritabanı karşılığı | Örnek |
| --- | --- | --- |
| Alan zorunlu | `NOT NULL` | `customer_id bigint NOT NULL` |
| Değer benzersiz | `UNIQUE` veya unique index | `uq_users__email` |
| Değer belirli aralıkta | `CHECK` | `CHECK (quantity > 0)` |
| Değer listeden biri | `CHECK (x IN (...))` veya lookup FK | `CHECK (status IN ('DRAFT','CONFIRMED'))` |
| Alanlar arası kural | `CHECK` | `CHECK (ends_on >= starts_on)` |
| Referans gerçek bir kayda gidiyor | `FOREIGN KEY` | `fk_orders__customer_id` |
| Bir koşulda benzersiz | Partial unique index | Silinmemiş kayıtlar arasında e-posta benzersiz |
| Aralıklar çakışmaz | Exclusion constraint | Aynı odaya aynı saatte iki rezervasyon olmaz |

### CHECK örnekleri

```sql
CREATE TABLE order_items (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    bigint NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
  product_id  bigint NOT NULL REFERENCES products (id),
  quantity    integer       NOT NULL,
  unit_price_amount numeric(15,2) NOT NULL,
  discount_percent numeric(5,2) NOT NULL DEFAULT 0,
  CONSTRAINT ck_order_items__quantity_positive   CHECK (quantity > 0),
  CONSTRAINT ck_order_items__price_non_negative  CHECK (unit_price_amount >= 0),
  CONSTRAINT ck_order_items__discount_range      CHECK (discount_percent BETWEEN 0 AND 100),
  CONSTRAINT uq_order_items__order_id_product_id UNIQUE (order_id, product_id)
);
```

### Koşullu benzersizlik ve çakışmama

```sql
-- Silinmemiş kullanıcılar arasında e-posta benzersiz (büyük/küçük harf duyarsız)
CREATE UNIQUE INDEX uq_users__email
  ON users (lower(email)) WHERE deleted_at IS NULL;

-- Bir müşterinin en fazla bir varsayılan adresi olabilir
CREATE UNIQUE INDEX uq_addresses__customer_id
  ON addresses (customer_id) WHERE is_default;

-- Aynı odada zaman aralıkları çakışamaz (btree_gist eklentisi gerekir)
ALTER TABLE room_bookings ADD CONSTRAINT ex_room_bookings__no_overlap
  EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&);
```

Son örnek, uygulama katmanında doğru yapılması çok zor olan bir kuralı tek satırda garanti eder. Aynı anda gelen iki istek aynı boş saati görse bile ikincisi veritabanından geri döner.

### Foreign key ve silme davranışı

Her FK'nin `ON DELETE` davranışı bilinçli olarak seçilir ve açıkça yazılır:

| Davranış | Anlamı | Ne zaman | Örnek |
| --- | --- | --- | --- |
| `RESTRICT` / `NO ACTION` (varsayılan) | Bağlı kayıt varsa ebeveyn silinemez | Bağlı kayıt bağımsız bir anlam taşıyorsa | Siparişi olan müşteri silinemez |
| `CASCADE` | Ebeveyn silinince bağlı kayıtlar da silinir | Bağlı kayıt ebeveynin parçasıysa | Sepet silinince sepet kalemleri; kullanıcı silinince ayarları |
| `SET NULL` | Bağlı kayıttaki FK boşaltılır | İlişki opsiyonelse ve kayıt yaşamaya devam etmeliyse | Yönetici silinince çalışanların `manager_id`'si |
| `SET DEFAULT` | FK varsayılan değere döner | Nadiren | Kategorisi silinen ürün "Diğer" kategorisine taşınır |

Karar vermek için tek bir soru sorulur: "Ebeveyn olmadan bu kayıt bir anlam taşır mı?" Taşımıyorsa `CASCADE`, taşıyorsa `RESTRICT` ya da `SET NULL`.

Finansal ve yasal kayıtlarda (fatura, ödeme, sipariş) `CASCADE` kullanılmaz. Bu kayıtlar hiçbir zaman zincirleme silinmez; ebeveyn soft delete ile işaretlenir ya da arşivlenir.

### Constraint hatalarını uygulamaya çevirmek

Constraint ihlal edildiğinde veritabanı hata kodu ve constraint adıyla döner. Uygulama bu adı bir hata koduna eşler:

| PostgreSQL kodu | Anlamı | Constraint | API hatası |
| --- | --- | --- | --- |
| `23505` | `unique_violation` | `uq_users__email` | `409 DUPLICATE_EMAIL` |
| `23503` | `foreign_key_violation` | `fk_orders__customer_id` | `422 CUSTOMER_NOT_FOUND` |
| `23514` | `check_violation` | `ck_order_items__quantity_positive` | `422 VALIDATION_FAILED` |
| `23P01` | `exclusion_violation` | `ex_room_bookings__no_overlap` | `409 TIME_SLOT_TAKEN` |

Bu eşleme sayesinde "önce kontrol et, sonra ekle" yarışı (iki istek aynı anda kontrolü geçer) ortadan kalkar: doğrudan eklenir, constraint hatası gelirse anlaşılır bir hataya çevrilir (hata formatı: [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)).

## 6. Index stratejisi

Index okumayı hızlandırır, yazmayı yavaşlatır ve disk kaplar. Bu yüzden "her kolona index" yapılmaz; index'ler gerçek sorgulara göre eklenir.

### Her zaman index gerekenler

- **Primary key:** otomatik oluşur.
- **`UNIQUE` constraint:** otomatik oluşur.
- **Foreign key kolonları:** PostgreSQL ve SQL Server otomatik oluşturmaz; elle eklenir. MySQL InnoDB otomatik ekler.
- **Multi-tenant tablolarda `tenant_id`:** genelde bileşik index'in ilk kolonu olarak.

### Sorguya göre eklenenler

Bir index, aşağıdaki yerlerde sık kullanılan kolonlar için düşünülür:

- `WHERE` koşulları
- `JOIN` koşulları
- `ORDER BY` (özellikle pagination'lı listelerde)
- `GROUP BY` ve raporlama sorguları

### Bileşik index ve kolon sırası

Bileşik index soldan sağa kullanılır. `(tenant_id, status, created_at)` index'i şu sorgularda işe yarar:

| Sorgu | Index kullanılır mı? |
| --- | --- |
| `WHERE tenant_id = ?` | Evet |
| `WHERE tenant_id = ? AND status = ?` | Evet |
| `WHERE tenant_id = ? AND status = ? ORDER BY created_at DESC` | Evet, sıralama da index'ten gelir |
| `WHERE status = ?` | Hayır (ilk kolon yok) |
| `WHERE tenant_id = ? ORDER BY created_at` | Kısmen; sıralama için ayrı işlem gerekir |

Kolon sırası için kural: eşitlik koşulları önce, aralık ve sıralama kolonları sonra. Eşitlik kolonları arasında ise sorguların hepsinde bulunan kolon (genelde `tenant_id`) en başa konur.

```sql
-- "Tenant'ın bekleyen siparişleri, en yeniler önce" listesi için
CREATE INDEX ix_orders__tenant_id_status_created_at
  ON orders (tenant_id, status, created_at DESC, id DESC);
```

Sondaki `id DESC`, cursor pagination'da kullanılan `(created_at, id)` sıralamasını da index'ten karşılar.

### Özel index türleri

| Tür | Ne için | Örnek |
| --- | --- | --- |
| Partial | Sadece belirli satırlar sorgulanıyorsa | `ON orders (created_at) WHERE status = 'PENDING'` |
| Expression | Fonksiyon sonucu sorgulanıyorsa | `ON users (lower(email))` |
| Covering (`INCLUDE`) | Tabloya gitmeden cevap vermek için | `ON orders (customer_id) INCLUDE (status, total_amount)` |
| GIN | `jsonb`, dizi ve tam metin arama | `ON products USING gin (attributes)` |
| GIN + `pg_trgm` | `ILIKE '%kelime%'` araması | `ON products USING gin (name gin_trgm_ops)` |
| BRIN | Çok büyük ve zamana göre sıralı eklenen tablolar | `ON events USING brin (created_at)` |

Partial index özellikle kullanışlıdır: tablodaki siparişlerin %98'i tamamlanmış, %2'si bekliyorsa, bekleyenler üzerindeki partial index tam index'in küçük bir parçası boyutundadır.

### Index'in kullanılmadığı durumlar

- **Kolon bir fonksiyonun içinde:** `WHERE lower(email) = ?` sorgusu, `email` üzerindeki düz index'i kullanmaz; expression index gerekir.
- **Başı joker olan `LIKE`:** `LIKE '%mouse'` düz index'i kullanamaz; trigram index gerekir.
- **Tip uyumsuzluğu:** `bigint` kolonu metinle karşılaştırmak.
- **`OR` ile bağlanan farklı kolonlar:** çoğu zaman `UNION` ya da ayrı index'ler gerekir.
- **Tablonun büyük kısmını döndüren sorgular:** planlayıcı bilinçli olarak tablonun tamamını taramayı seçer. Bu bir hata değildir.

### Bakım

- Yeni index production'da `CREATE INDEX CONCURRENTLY` ile eklenir; aksi halde index oluşturulurken tablo yazmaya karşı lock'lanır.
- Kullanılmayan index'ler `pg_stat_user_indexes` görünümünden (`idx_scan = 0`) bulunur ve kaldırılır.
- Aynı kolonlarla başlayan iki index varsa (örneğin `(a)` ve `(a, b)`) kısa olan genelde gereksizdir.

## 7. Soft delete, audit ve geçmiş

Bir kayıt silindiğinde ya da değiştiğinde eski halinin ne olacağı tablo tasarlanırken karar verilir. Sonradan eklemek zordur.

### Silme stratejileri

| Strateji | Nasıl | Ne zaman |
| --- | --- | --- |
| Hard delete | `DELETE FROM ...` | Geçici veri, pivot kayıtları, yasal olarak silinmesi gereken kişisel veri |
| Soft delete | `deleted_at timestamptz` doldurulur | Kullanıcının geri alabilmesi gereken kayıtlar; başka kayıtların referans verdiği kayıtlar |
| Arşivleme / durum | `status = 'ARCHIVED'` veya `is_archived` | Kayıt silinmiyor, sadece aktif listelerden çıkıyor (arşivlenmiş kategori, pasif ürün) |
| Arşiv tablosuna taşıma | Kayıt `orders_archive` tablosuna kopyalanıp silinir | Çok büyüyen tablolarda eski veriyi ayırmak |

### Soft delete kuralları

Soft delete kolay görünür ama dikkat ister:

- **Her sorgu `deleted_at IS NULL` koşulu içermek zorundadır.** Bu, her geliştiricinin hatırlamasına bırakılmaz: ORM filtresi (Hibernate `@SQLRestriction`), ortak bir sorgu yardımcısı ya da aktif kayıtları gösteren bir view (`active_customers`) kullanılır.
- **Benzersizlik partial index ile kurulur.** Aksi halde silinmiş bir kullanıcının e-postasıyla yeniden kayıt olunamaz: `CREATE UNIQUE INDEX ... ON users (lower(email)) WHERE deleted_at IS NULL`.
- **Index'ler de partial olabilir.** Sorguların neredeyse hepsi aktif kayıtlarla ilgiliyse `WHERE deleted_at IS NULL` koşullu index daha küçük ve hızlıdır.
- **FK'ler soft delete'i bilmez.** Silinmiş bir müşteriye yeni sipariş bağlanmasını veritabanı engellemez; uygulama kontrol eder.
- **Kalıcı silme takvimi vardır.** Soft delete edilmiş kayıtlar belirli bir süre sonra (örneğin 30 gün) bir scheduled job ile kalıcı olarak silinir. Kişisel veri için bu bir yasal zorunluluk olabilir (KVKK, GDPR).

### Audit log

"Bu kaydı kim, ne zaman, neden değiştirdi?" sorusunun cevabı audit log'dadır. `updated_at` ve `updated_by_user_id` sadece son değişikliği gösterir; geçmişin tamamı için ayrı bir tablo gerekir.

```sql
CREATE TABLE audit_logs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   bigint,
  actor_type   text   NOT NULL CHECK (actor_type IN ('USER', 'ADMIN', 'SYSTEM')),
  actor_id     bigint,
  action       text   NOT NULL,          -- 'order.confirmed', 'user.role_changed'
  entity_type  text   NOT NULL,          -- 'order'
  entity_id    text   NOT NULL,          -- '42'
  changes      jsonb  NOT NULL DEFAULT '{}',  -- {"status": {"from": "DRAFT", "to": "CONFIRMED"}}
  reason       text,
  request_id   text,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_audit_logs__entity_type_entity_id_created_at ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX ix_audit_logs__tenant_id_created_at ON audit_logs (tenant_id, created_at DESC);
```

- Audit tablosu sadece eklemeye açıktır. Uygulamanın veritabanı kullanıcısına bu tablo için `UPDATE` ve `DELETE` yetkisi verilmez.
- Burada polymorphic "tip + ID" yapısı bilinçli olarak kullanılır ve FK kurulmaz: asıl kayıt silinse bile geçmişi kalmalıdır.
- `entity_id` metin olarak tutulur; böylece farklı tipte ID'lere sahip tablolar aynı log'a yazabilir.
- Audit kaydı, değişiklikle aynı transaction'da yazılır.
- Tablo hızla büyür; tarih bazlı partitioning (`PARTITION BY RANGE (created_at)`) ve eski partition'ları arşivleme baştan planlanır.

### Geçmişin kendisi veri olduğunda

Bazı durumlarda eski değer bir log değil, işin parçasıdır: fiyat geçmişi, maaş geçmişi, sözleşme versiyonları. Bu durumda geçerlilik aralığı olan bir tablo kullanılır:

```sql
CREATE TABLE product_prices (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  bigint NOT NULL REFERENCES products (id),
  price_amount  numeric(15,2) NOT NULL,
  currency_code char(3)       NOT NULL,
  valid_from  timestamptz   NOT NULL,
  valid_to    timestamptz,               -- NULL = şu an geçerli
  CONSTRAINT ex_product_prices__no_overlap
    EXCLUDE USING gist (product_id WITH =, tstzrange(valid_from, valid_to) WITH &&)
);
```

Bir de anlık görüntü (snapshot) kuralı vardır: sipariş verildiğinde ürünün o anki fiyatı ve adı `order_items` tablosuna kopyalanır. Ürün fiyatı sonradan değişse de eski siparişin tutarı değişmemelidir. Faturadaki adres, siparişteki müşteri adı ve vergi oranı için de aynı kural geçerlidir. Bu bir normalizasyon hatası değil, doğru bir tasarımdır.

## 8. Multi-tenancy

Birden fazla müşterinin (tenant) aynı uygulamayı kullandığı sistemlerde en büyük risk, bir tenant'ın diğerinin verisini görmesidir. İzolasyon modeli projenin başında seçilir; sonradan değiştirmek çok pahalıdır.

### Üç model

| Model | Yapı | İzolasyon | Maliyet ve operasyon | Ne zaman |
| --- | --- | --- | --- | --- |
| Ortak tablo | Her tabloda `tenant_id` | Uygulamaya ve RLS'e bağlı | En ucuz; tek migration, tek yedek | Çoğu SaaS, çok sayıda küçük tenant |
| Tenant başına schema | `tenant_42.orders` | Schema seviyesinde | Migration her schema'da çalışır; yüzlerce schema yönetimi zorlaşır | Orta sayıda tenant, özelleştirme ihtiyacı |
| Tenant başına veritabanı | Ayrı DB | Tam | En pahalı; her tenant ayrı operasyon | Az sayıda büyük tenant, yasal veri yerleşimi gereksinimi |

Karma model de mümkündür: küçük tenant'lar ortak tabloda, kurumsal müşteriler kendi veritabanında.

### Ortak tablo modelinin kuralları

1. **Her tenant'a ait tabloda `tenant_id bigint NOT NULL` vardır, alt tablolar dahil.** `order_items` tablosuna da `tenant_id` eklenir; sadece `orders` üzerinden dolaylı bağlanmaya güvenilmez.
2. **Index'ler `tenant_id` ile başlar:** `(tenant_id, status, created_at)`.
3. **Benzersizlik tenant içindedir:** `UNIQUE (tenant_id, sku)`. Bir tenant'ın ürün kodu başka bir tenant'ın kodunu engellemez.
4. **Tenant'lar arası bağlantı veritabanında engellenir.** Bileşik FK ile bir siparişin başka bir tenant'ın müşterisine bağlanması imkansız hale gelir:

   ```sql
   ALTER TABLE customers ADD CONSTRAINT uq_customers__tenant_id_id UNIQUE (tenant_id, id);

   ALTER TABLE orders ADD CONSTRAINT fk_orders__customer_id
     FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);
   ```

5. **Filtre zorunlu kılınır.** Her sorguya `WHERE tenant_id = ?` yazmayı her geliştiricinin hatırlamasına bırakmak, er geç bir veri sızıntısına yol açar (API tarafındaki karşılığı: [API Zafiyetleri](../../security/api-vulnerabilities.tr.md)). Üç yol vardır:
   - ORM seviyesinde global filtre (Hibernate `@Filter` / `@TenantId`, Prisma middleware, Drizzle'da ortak sorgu yardımcısı).
   - Repository katmanında tenant parametresi olmadan çağrılamayan fonksiyonlar.
   - PostgreSQL Row-Level Security (RLS): veritabanının kendisi filtreyi uygular.

   ```sql
   ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

   CREATE POLICY tenant_isolation ON orders
     USING (tenant_id = current_setting('app.tenant_id')::bigint);

   -- Uygulama her transaction başında:
   SET LOCAL app.tenant_id = '42';
   ```

   RLS, uygulama katmanındaki bir hatada bile veriyi korur. Ancak tablo sahibi olan veritabanı kullanıcısı RLS'den muaf olduğu için uygulama tablo sahibi olmayan ayrı bir kullanıcıyla bağlanır (ya da `FORCE ROW LEVEL SECURITY` kullanılır). Connection pool kullanılırken `SET LOCAL` mutlaka transaction içinde yapılır; aksi halde ayar pool'daki bağlantıda kalır ve bir sonraki isteğe sızar.

6. **Tenant'lar arası tablolar açıkça ayrılır.** Para birimleri, ülkeler, sistem ayarları gibi ortak tablolarda `tenant_id` yoktur ve bu tablolar dokümante edilir.
7. **Testlerde iki tenant bulunur.** Her entegrasyon testi en az iki tenant'la çalışır ve birinin diğerinin verisini göremediğini doğrular.

## 9. Altyapı tabloları

Bazı tablolar iş verisini değil, sistemin güvenilir çalışmasını sağlar. Bunlar hemen her projede aynı şekilde tekrar eder (uygulama tarafı: [Asenkron İşler, Scheduler ve Mesajlaşma](../../backend/async-jobs-and-messaging.tr.md)).

| Tablo | Ne için | Temel kural |
| --- | --- | --- |
| `outbox_messages` | İşlemle aynı anda dışarıya event publish etmek | İş verisiyle aynı transaction'da yazılır |
| `inbox_messages` | Dışarıdan gelen mesajı bir kez işlemek | `(source, message_id)` `UNIQUE` |
| `idempotency_keys` | Aynı API isteğinin iki kez işlenmesini önlemek | `(user_id, key)` `UNIQUE`, süreli |
| `jobs` | Veritabanı tabanlı job queue | `FOR UPDATE SKIP LOCKED` ile alınır |
| `scheduled_task_runs` | Scheduled job'ların geçmişi ve lock'u | Aynı job iki instance'ta aynı anda çalışmaz |

### Outbox

```sql
CREATE TABLE outbox_messages (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_type text   NOT NULL,              -- 'order'
  aggregate_id   text   NOT NULL,              -- '42'
  event_type     text   NOT NULL,              -- 'OrderConfirmed'
  payload        jsonb  NOT NULL,
  status         text   NOT NULL DEFAULT 'PENDING'
                 CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
  attempts       integer NOT NULL DEFAULT 0,
  last_error     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz
);

CREATE INDEX ix_outbox_messages__created_at
  ON outbox_messages (created_at) WHERE status = 'PENDING';
```

Uygulama iş verisini ve outbox kaydını tek transaction'da yazar:

```sql
BEGIN;
UPDATE orders SET status = 'CONFIRMED', version = version + 1 WHERE id = 42 AND version = 3;
INSERT INTO outbox_messages (aggregate_type, aggregate_id, event_type, payload)
  VALUES ('order', '42', 'OrderConfirmed', '{"orderId": 42, "customerId": 7}');
COMMIT;
```

Ayrı bir relay işi bekleyen mesajları okur, queue'ya gönderir ve `PUBLISHED` olarak işaretler. Partial index sayesinde tablo milyonlarca satıra ulaşsa bile bekleyenleri bulmak hızlıdır. Publish edilmiş kayıtlar bir süre sonra silinir.

### Inbox

```sql
CREATE TABLE inbox_messages (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source          text   NOT NULL,              -- 'payment_provider'
  message_id      text   NOT NULL,              -- gönderenin verdiği ID
  event_type      text,
  payload         jsonb  NOT NULL,
  status          text   NOT NULL DEFAULT 'RECEIVED'
                  CHECK (status IN ('RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED')),
  duplicate_count integer NOT NULL DEFAULT 0,
  received_at     timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz,
  CONSTRAINT uq_inbox_messages__source_message_id UNIQUE (source, message_id)
);
```

```sql
INSERT INTO inbox_messages (source, message_id, event_type, payload)
VALUES ($1, $2, $3, $4)
ON CONFLICT (source, message_id)
DO UPDATE SET duplicate_count = inbox_messages.duplicate_count + 1
RETURNING (xmax = 0) AS is_new;   -- true: ilk kez geldi, işle; false: tekrar, atla
```

### Idempotency key'leri

```sql
CREATE TABLE idempotency_keys (
  user_id         bigint NOT NULL,
  key             uuid   NOT NULL,
  request_hash    text   NOT NULL,           -- metot + yol + body'nin hash'i
  status          text   NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  CONSTRAINT pk_idempotency_keys PRIMARY KEY (user_id, key)
);
```

Aynı key aynı hash ile gelirse saklanan cevap döner, farklı hash ile gelirse hata döner. Süresi dolan kayıtlar bir scheduled job ile silinir.

### Veritabanı tabanlı job queue

Ayrı bir message queue (RabbitMQ, SQS) kullanmadan da güvenilir bir queue kurulabilir. Anahtar `SKIP LOCKED` ifadesidir: birden fazla worker aynı anda çalışsa bile aynı job'ı iki worker almaz.

```sql
CREATE TABLE jobs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  queue         text    NOT NULL,
  type          text    NOT NULL,
  payload       jsonb   NOT NULL,
  status        text    NOT NULL DEFAULT 'QUEUED'
                CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'DEAD')),
  attempts      integer NOT NULL DEFAULT 0,
  max_attempts  integer NOT NULL DEFAULT 5,
  run_after     timestamptz NOT NULL DEFAULT now(),
  locked_by     text,
  locked_at     timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_jobs__queue_run_after ON jobs (queue, run_after) WHERE status = 'QUEUED';

-- Worker bir job alır
UPDATE jobs SET status = 'PROCESSING', locked_by = $1, locked_at = now(), attempts = attempts + 1
WHERE id = (
  SELECT id FROM jobs
  WHERE queue = $2 AND status = 'QUEUED' AND run_after <= now()
  ORDER BY run_after
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;
```

Başarısız bir job `run_after` artan aralıklarla ileri alınarak tekrar queue'ya döner (örneğin 10 sn, 1 dk, 10 dk). `max_attempts` aşılınca `DEAD` olur. Uzun süre `PROCESSING`'de kalan job'lar (worker çöktü) bir scheduled job ile tekrar `QUEUED` yapılır.

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> PROCESSING: worker alır (SKIP LOCKED)
    PROCESSING --> COMPLETED: başarılı
    PROCESSING --> FAILED: hata
    FAILED --> QUEUED: run_after ileri alınır (10 sn, 1 dk, 10 dk)
    FAILED --> DEAD: max_attempts aşıldı
    PROCESSING --> QUEUED: worker çöktü, scheduled job geri alır
    COMPLETED --> [*]
    DEAD --> [*]
```

### Scheduled job'larda tek çalışma garantisi

Uygulama birden fazla instance'ta çalışıyorsa her instance'taki scheduler aynı job'ı tetikler. Bir kez çalışması için PostgreSQL advisory lock kullanılabilir:

```sql
SELECT pg_try_advisory_lock(hashtext('exchange-rates.fetch'));  -- true dönerse çalışır, false ise atlar
```

Alternatif olarak ShedLock (Java), go-redsync (Go) veya veritabanı tablosunda bir lock satırı kullanılır.

## 10. Migration kuralları

Şemadaki her değişiklik bir migration dosyasıdır. Migration'lar sıralıdır, kodla aynı repoda durur ve her ortamda (lokal, test, production) aynı sırayla çalışır.

### Temel kurallar

- **Çalışmış bir migration değiştirilmez.** Hata varsa düzeltmek için yeni bir migration yazılır. Migration araçları dosyaların checksum'ını tutar; değişen dosya diğer ortamlarda hataya ya da tutarsızlığa yol açar.
- **Dosya adı sıra ve açıklama taşır:** `V20261120_0930__create_orders.sql` veya `0007_add_status_to_orders.sql`. Zaman damgalı adlar birden fazla geliştiricinin aynı anda migration eklemesinde çakışmayı azaltır.
- **Bir migration tek bir iş yapar.** "Tabloyu oluştur, veriyi taşı, eski kolonu sil" üç ayrı migration'dır.
- **Migration'lar mümkünse idempotent yazılır:** `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`.
- **Şema değişikliği ile büyük veri güncellemesi ayrılır.** Milyonlarca satırı güncelleyen işlem migration içinde değil, partiler halinde çalışan ayrı bir işle yapılır.
- **Geri alma planlıdır.** Her migration'ın ya bir "down" karşılığı vardır ya da neden geri alınamayacağı yazılıdır. Production'da geri alma genelde "down" çalıştırmak değil, düzelten yeni bir migration yazmaktır.
- **ORM'nin otomatik şema üretimi production'da kullanılmaz.** Hibernate `ddl-auto=update`, Prisma `db push` gibi araçlar sadece lokalde denemek içindir.

### Güvenli ve riskli değişiklikler

| Değişiklik | Risk | Güvenli yöntem |
| --- | --- | --- |
| Yeni tablo | Yok | Doğrudan |
| Nullable kolon ekleme | Yok | Doğrudan |
| Varsayılan değerli `NOT NULL` kolon ekleme | PostgreSQL 11+ için yok | Doğrudan |
| Index ekleme | Yazmayı lock'lar | `CREATE INDEX CONCURRENTLY` (transaction dışında) |
| FK veya `CHECK` ekleme | Tüm tabloyu tarar, lock'lar | Önce `NOT VALID` ile ekle, sonra ayrı adımda `VALIDATE CONSTRAINT` |
| Mevcut kolonu `NOT NULL` yapma | Tüm tabloyu tarar | Önce `CHECK (x IS NOT NULL) NOT VALID`, doğrula, sonra `SET NOT NULL` |
| Kolon yeniden adlandırma | Çalışan kod eski adı kullanır | Expand-contract (aşağıda) |
| Kolon tipini değiştirme | Tablo yeniden yazılır, kod kırılır | Expand-contract |
| Kolon veya tablo silme | Çalışan kod hâlâ okuyor olabilir | Önce kodu kaldır, sonraki sürümde sil |

### Expand-contract: kesintisiz değişiklik

Uygulama birden fazla instance'ta çalışırken deploy sırasında bir süre eski ve yeni kod aynı anda çalışır. Bu yüzden bir kolonu yeniden adlandırmak tek adımda yapılmaz. Örnek: `customers.name` kolonunu `full_name` yapmak.

```mermaid
flowchart LR
    S1["Genişlet (expand)<br/>full_name ekle"] --> S2["İkisine birden yaz<br/>deploy"]
    S2 --> S3["Eski veriyi taşı<br/>partiler halinde"]
    S3 --> S4["Yeniden oku<br/>sadece full_name<br/>deploy"]
    S4 --> S5["Eskiye yazmayı bırak"]
    S5 --> S6["Daralt (contract)<br/>name kolonunu sil"]
```

1. **Genişlet (expand):** Yeni kolonu ekle: `ALTER TABLE customers ADD COLUMN full_name text;`
2. **İkisine birden yaz:** Kodu, hem `name` hem `full_name` kolonuna yazacak şekilde güncelle ve deploy et.
3. **Eski veriyi taşı:** Mevcut satırları partiler halinde kopyala: `UPDATE customers SET full_name = name WHERE full_name IS NULL AND id BETWEEN ...`
4. **Yeniden oku:** Kodu, sadece `full_name` kolonundan okuyacak şekilde güncelle ve deploy et.
5. **Eskiye yazmayı bırak:** Kod artık sadece `full_name` kolonuna yazar.
6. **Daralt (contract):** Bir sonraki sürümde eski kolonu sil: `ALTER TABLE customers DROP COLUMN name;`

Her adım tek başına geri alınabilir; hiçbir anında çalışan kod var olmayan bir kolonu aramaz (deploy tarafı: [Konfigürasyon ve Deployment](../../backend/configuration-and-deployment.tr.md)).

### Lock'lar ve timeout

Bazı `ALTER TABLE` komutları kısa da olsa tabloyu lock'lar. Tabloda uzun süren bir sorgu varsa migration onu bekler ve bu arada diğer tüm sorgular da migration'ı bekleyerek sıraya girer. Bunu önlemek için migration'lar kısa bir lock bekleme süresiyle çalıştırılır:

```sql
SET lock_timeout = '5s';
SET statement_timeout = '60s';
ALTER TABLE orders ADD COLUMN tracking_code text;
```

Lock alınamazsa migration hata verir ve tekrar denenir; bu, tüm uygulamanın durmasından iyidir.

### Araçlar

| Ekosistem | Araç |
| --- | --- |
| Dilden bağımsız (düz SQL) | Flyway, Liquibase, golang-migrate, dbmate, Atlas |
| Java / Spring | Flyway veya Liquibase |
| Go | golang-migrate, goose, Atlas |
| Node | Drizzle Kit, Prisma Migrate, Knex |

Aynı veritabanını birden fazla dilde yazılmış uygulama kullanıyorsa migration'lar düz SQL dosyaları olarak ortak bir klasörde tutulur ve dilden bağımsız bir araçla (Flyway, golang-migrate, dbmate) ayrı bir adımda çalıştırılır. Böylece şemayı hiçbir uygulama tek başına sahiplenmez.

## 11. Sorgu ve performans

Performans sorunlarının çoğu birkaç tanıdık kalıptan gelir. Tahmin etmek yerine ölçülür: yavaş sorgu logları ve `pg_stat_statements` hangi sorguların en çok zaman aldığını gösterir. (N+1, pagination ve bulk güncellemelerin uygulama tarafı: [Persistence ve Sorgu Performansı](../../backend/persistence-and-queries.tr.md).)

### N+1 sorgu

20 siparişlik bir listede her siparişin müşterisini ayrı sorguyla almak, 1 yerine 21 sorgu demektir. ORM'lerde lazy loading bu hatayı görünmez kılar.

```sql
-- Yanlış: döngü içinde her sipariş için
SELECT * FROM customers WHERE id = $1;

-- Doğru: tek join
SELECT o.*, c.name AS customer_name
FROM orders o JOIN customers c ON c.id = o.customer_id
WHERE o.tenant_id = $1
ORDER BY o.created_at DESC LIMIT 20;

-- Ya da: ikinci sorgu toplu olarak
SELECT id, name FROM customers WHERE id = ANY($1);
```

ORM'lerde karşılığı: Hibernate'te `JOIN FETCH` veya `@EntityGraph`, Prisma'da `include`, Drizzle'da `with`. Geliştirme ortamında sorgu sayısını loglamak N+1'i erken yakalar.

### Pagination

```sql
-- Offset: sayfa ilerledikçe yavaşlar; 10.000. sayfa için 200.000 satır okunup atılır
SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 200000;

-- Keyset (cursor): her sayfa aynı hızda
SELECT * FROM orders
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

Toplam sayı (`COUNT(*)`) büyük tablolarda pahalıdır. Gerekmiyorsa hesaplanmaz; gerekiyorsa filtre index'le desteklenir ya da yaklaşık değer kullanılır.

### EXPLAIN okumak

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE tenant_id = 5 AND status = 'PENDING' ORDER BY created_at DESC LIMIT 20;
```

| Planda görülen | Anlamı | Ne yapılır |
| --- | --- | --- |
| `Seq Scan` büyük tabloda | Tüm tablo okunuyor | Filtre kolonlarına index |
| `Index Scan` / `Index Only Scan` | Index kullanılıyor | İyi; Index Only daha da iyi |
| `Sort` ve yüksek süre | Sıralama bellekte veya diskte yapılıyor | `ORDER BY` kolonlarını index'e ekle |
| `rows=10` tahmin, `actual rows=500000` | İstatistikler eski | `ANALYZE orders;` |
| `Nested Loop` ve çok satır | Join yöntemi uygun değil | Join kolonuna index; istatistik |
| `Buffers: read` yüksek | Veri diskten okunuyor | Daha seçici index, daha az kolon |

### Diğer kurallar

- **`SELECT *` kullanılmaz.** Gereken kolonlar yazılır; büyük `text` ve `jsonb` kolonları gereksiz yere taşınmaz ve covering index kullanılabilir.
- **Transaction'lar kısa tutulur.** Transaction içinde HTTP çağrısı, dosya işlemi ya da kullanıcı beklemesi yapılmaz. Uzun transaction'lar lock tutar ve PostgreSQL'in eski satırları temizlemesini (vacuum) engeller.
- **Bulk işlemler partiler halinde yapılır.** Bir milyon satırı tek `UPDATE` ile değil, 1.000–10.000'lik gruplar halinde güncellemek lock süresini ve replikasyon gecikmesini azaltır.
- **Connection pool doğru boyutlandırılır.** Her bağlantı sunucuda bellek tüketir. Uygulama instance sayısı × pool boyutu, veritabanının `max_connections` değerini aşmaz. Çok sayıda instance varsa araya PgBouncer konur.
- **Okuma yükü ayrılabilir.** Ağır raporlar read replica'ya yönlendirilebilir. Replica birkaç saniye geriden gelebilir; "yazdım, hemen okudum" senaryoları ana veritabanından okunur.
- **Denormalizasyon ölçerek yapılır.** Sık hesaplanan bir toplam (`orders.item_count`, `customers.lifetime_value`) kolon olarak tutulabilir; ama nasıl güncel tutulacağı (aynı transaction, trigger veya event) açıkça yazılır.

## 12. Uçtan uca örnek şema: sipariş sistemi

Aşağıdaki şema, rehberdeki kuralların birlikte nasıl uygulandığını gösterir: multi-tenant yapı, tüm ilişki türleri, açıkça adlandırılmış kısıtlar, soft delete, optimistic locking ve fiyat anlık görüntüsü.

```mermaid
erDiagram
    tenants ||--o{ users : "sahip"
    tenants ||--o{ user_settings : "sahip"
    tenants ||--o{ customers : "sahip"
    tenants ||--o{ categories : "sahip"
    tenants ||--o{ products : "sahip"
    tenants ||--o{ tags : "sahip"
    tenants ||--o{ product_tags : "sahip"
    tenants ||--o{ orders : "sahip"
    tenants ||--o{ order_items : "sahip"
    tenants ||--o{ comments : "sahip"
    users |o--o{ users : "yönetir (manager_id)"
    users ||--o| user_settings : "ayarları"
    categories |o--o{ categories : "üst kategori (parent_id)"
    categories ||--o{ products : "içerir"
    products ||--o{ product_tags : "etiketlenir"
    tags ||--o{ product_tags : "uygulanır"
    customers ||--o{ orders : "verir"
    users |o--o{ orders : "oluşturur (created_by_user_id)"
    orders ||--o{ order_items : "içerir"
    products ||--o{ order_items : "sipariş edilir"
    users ||--o{ comments : "yazar"
    orders |o--o{ comments : "yorum alır"
    products |o--o{ comments : "yorum alır"

    tenants {
        bigint id PK
    }
    users {
        bigint id PK
        bigint tenant_id FK
        bigint manager_id FK
    }
    user_settings {
        bigint user_id PK, FK
        bigint tenant_id FK
    }
    customers {
        bigint id PK
        bigint tenant_id FK
    }
    categories {
        bigint id PK
        bigint tenant_id FK
        bigint parent_id FK
    }
    products {
        bigint id PK
        bigint tenant_id FK
        bigint category_id FK
    }
    tags {
        bigint id PK
        bigint tenant_id FK
    }
    product_tags {
        bigint tenant_id PK, FK
        bigint product_id PK, FK
        bigint tag_id PK, FK
    }
    orders {
        bigint id PK
        bigint tenant_id FK
        bigint customer_id FK
        bigint created_by_user_id FK
    }
    order_items {
        bigint id PK
        bigint tenant_id FK
        bigint order_id FK
        bigint product_id FK
    }
    comments {
        bigint id PK
        bigint tenant_id FK
        bigint author_user_id FK
        bigint order_id FK
        bigint product_id FK
    }
```

| Tablo | İlişki türü | Gösterdiği kural |
| --- | --- | --- |
| `tenants` | Kök | Tenant tablosu |
| `users` → `user_settings` | 1-1 | FK aynı zamanda PK |
| `users.manager_id` | Self-referencing | Organizasyon hiyerarşisi |
| `customers` → `orders` | 1-N | Bileşik FK ile tenant izolasyonu |
| `categories.parent_id` | Self-referencing | Kategori ağacı |
| `products` ↔ `tags` | N-N | Pivot tablo |
| `orders` → `order_items` | 1-N | `RESTRICT`, fiyat anlık görüntüsü |
| `comments` | Polymorphic | Hedef başına FK + `num_nonnulls` |

```sql
-- Tenant
CREATE TABLE tenants (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  name          text        NOT NULL,
  currency_code char(3)     NOT NULL DEFAULT 'TRY',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_tenants PRIMARY KEY (id)
);

-- Kullanıcılar (self-referencing: manager_id)
CREATE TABLE users (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  manager_id  bigint,
  email       text        NOT NULL,
  full_name   text        NOT NULL,
  role        text        NOT NULL DEFAULT 'MEMBER',
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_users__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  -- ON DELETE SET NULL (kolon listesi) PostgreSQL 15+ ister
  CONSTRAINT fk_users__manager_id FOREIGN KEY (tenant_id, manager_id)
    REFERENCES users (tenant_id, id) ON DELETE SET NULL (manager_id),
  CONSTRAINT ck_users__role CHECK (role IN ('OWNER', 'ADMIN', 'MANAGER', 'MEMBER')),
  CONSTRAINT ck_users__not_own_manager CHECK (manager_id <> id)
);
CREATE UNIQUE INDEX uq_users__email ON users (lower(email)) WHERE deleted_at IS NULL;
CREATE INDEX ix_users__tenant_id_manager_id ON users (tenant_id, manager_id);

-- 1-1: kullanıcı ayarları
CREATE TABLE user_settings (
  user_id         bigint      NOT NULL,
  tenant_id       bigint      NOT NULL,
  locale          text        NOT NULL DEFAULT 'tr',
  timezone        text        NOT NULL DEFAULT 'Europe/Istanbul',
  is_email_opt_in boolean     NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_user_settings PRIMARY KEY (user_id),
  CONSTRAINT fk_user_settings__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_user_settings__user_id FOREIGN KEY (tenant_id, user_id)
    REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_user_settings__tenant_id_user_id ON user_settings (tenant_id, user_id);

-- Müşteriler
CREATE TABLE customers (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  name        text        NOT NULL,
  email       text,
  phone       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT pk_customers PRIMARY KEY (id),
  CONSTRAINT uq_customers__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_customers__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id)
);
CREATE INDEX ix_customers__tenant_id_name ON customers (tenant_id, name) WHERE deleted_at IS NULL;

-- Kategori ağacı (self-referencing)
CREATE TABLE categories (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  parent_id   bigint,
  name        text        NOT NULL,
  is_archived boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_categories PRIMARY KEY (id),
  CONSTRAINT uq_categories__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_categories__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_categories__parent_id FOREIGN KEY (tenant_id, parent_id)
    REFERENCES categories (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT ck_categories__not_own_parent CHECK (parent_id <> id)
);
CREATE UNIQUE INDEX uq_categories__tenant_id_parent_id_name
  ON categories (tenant_id, coalesce(parent_id, 0), lower(name));
CREATE INDEX ix_categories__tenant_id_parent_id ON categories (tenant_id, parent_id);

-- Ürünler
CREATE TABLE products (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id     bigint        NOT NULL,
  category_id   bigint        NOT NULL,
  sku           text          NOT NULL,
  name          text          NOT NULL,
  price_amount  numeric(15,2) NOT NULL,
  currency_code char(3)       NOT NULL,
  stock_quantity integer      NOT NULL DEFAULT 0,
  is_active     boolean       NOT NULL DEFAULT true,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_products PRIMARY KEY (id),
  CONSTRAINT uq_products__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_products__tenant_id_sku UNIQUE (tenant_id, sku),
  CONSTRAINT fk_products__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_products__category_id FOREIGN KEY (tenant_id, category_id)
    REFERENCES categories (tenant_id, id),
  CONSTRAINT ck_products__price_non_negative CHECK (price_amount >= 0),
  CONSTRAINT ck_products__stock_non_negative CHECK (stock_quantity >= 0)
);
CREATE INDEX ix_products__tenant_id_category_id ON products (tenant_id, category_id);

-- N-N: ürün etiketleri
CREATE TABLE tags (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  name        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_tags PRIMARY KEY (id),
  CONSTRAINT uq_tags__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_tags__tenant_id_name UNIQUE (tenant_id, name),
  CONSTRAINT fk_tags__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id)
);

CREATE TABLE product_tags (
  tenant_id   bigint      NOT NULL,
  product_id  bigint      NOT NULL,
  tag_id      bigint      NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_product_tags PRIMARY KEY (tenant_id, product_id, tag_id),
  CONSTRAINT fk_product_tags__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_product_tags__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_product_tags__tag_id FOREIGN KEY (tenant_id, tag_id)
    REFERENCES tags (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_product_tags__tenant_id_tag_id ON product_tags (tenant_id, tag_id);

-- Siparişler (1-N, bileşik FK ile tenant izolasyonu, optimistic locking)
CREATE TABLE orders (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id     bigint        NOT NULL,
  customer_id   bigint        NOT NULL,
  created_by_user_id bigint,
  status        text          NOT NULL DEFAULT 'DRAFT',
  total_amount  numeric(15,2) NOT NULL DEFAULT 0,
  currency_code char(3)       NOT NULL,
  delivery_date date,
  note          text,
  version       integer       NOT NULL DEFAULT 1,
  confirmed_at  timestamptz,
  shipped_at    timestamptz,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CONSTRAINT pk_orders PRIMARY KEY (id),
  CONSTRAINT uq_orders__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_orders__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_orders__customer_id FOREIGN KEY (tenant_id, customer_id)
    REFERENCES customers (tenant_id, id),
  -- ON DELETE SET NULL (kolon listesi) PostgreSQL 15+ ister
  CONSTRAINT fk_orders__created_by_user_id FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES users (tenant_id, id) ON DELETE SET NULL (created_by_user_id),
  CONSTRAINT ck_orders__status CHECK (status IN ('DRAFT', 'CONFIRMED', 'SHIPPED', 'CANCELLED')),
  CONSTRAINT ck_orders__total_non_negative CHECK (total_amount >= 0),
  CONSTRAINT ck_orders__shipped_after_confirmed
    CHECK (shipped_at IS NULL OR (confirmed_at IS NOT NULL AND shipped_at >= confirmed_at))
);
CREATE INDEX ix_orders__tenant_id_status_created_at
  ON orders (tenant_id, status, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX ix_orders__tenant_id_customer_id ON orders (tenant_id, customer_id);
CREATE INDEX ix_orders__tenant_id_created_by_user_id ON orders (tenant_id, created_by_user_id);

-- Sipariş kalemleri (fiyat ve ad anlık görüntüsü)
CREATE TABLE order_items (
  id                bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id         bigint        NOT NULL,
  order_id          bigint        NOT NULL,
  product_id        bigint        NOT NULL,
  product_name      text          NOT NULL,      -- sipariş anındaki ad
  unit_price_amount numeric(15,2) NOT NULL,      -- sipariş anındaki fiyat
  quantity          integer       NOT NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_order_items PRIMARY KEY (id),
  CONSTRAINT fk_order_items__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  -- RESTRICT: sipariş finansal kayıttır; soft delete edilir, hiçbir zaman hard delete edilmez
  CONSTRAINT fk_order_items__order_id FOREIGN KEY (tenant_id, order_id)
    REFERENCES orders (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_order_items__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id),
  CONSTRAINT uq_order_items__tenant_id_order_id_product_id UNIQUE (tenant_id, order_id, product_id),
  CONSTRAINT ck_order_items__quantity_positive CHECK (quantity > 0),
  CONSTRAINT ck_order_items__price_non_negative CHECK (unit_price_amount >= 0)
);
CREATE INDEX ix_order_items__tenant_id_product_id ON order_items (tenant_id, product_id);

-- Polymorphic: siparişe veya ürüne yorum
CREATE TABLE comments (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  author_user_id bigint   NOT NULL,
  order_id    bigint,
  product_id  bigint,
  body        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_comments PRIMARY KEY (id),
  CONSTRAINT fk_comments__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_comments__author_user_id FOREIGN KEY (tenant_id, author_user_id)
    REFERENCES users (tenant_id, id),
  CONSTRAINT fk_comments__order_id FOREIGN KEY (tenant_id, order_id)
    REFERENCES orders (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_comments__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_comments__exactly_one_target CHECK (num_nonnulls(order_id, product_id) = 1),
  CONSTRAINT ck_comments__body_length CHECK (char_length(body) BETWEEN 1 AND 2000)
);
CREATE INDEX ix_comments__tenant_id_author_user_id ON comments (tenant_id, author_user_id);
CREATE INDEX ix_comments__tenant_id_order_id ON comments (tenant_id, order_id) WHERE order_id IS NOT NULL;
CREATE INDEX ix_comments__tenant_id_product_id ON comments (tenant_id, product_id) WHERE product_id IS NOT NULL;
```

## 13. Yapılmaması gerekenler ve kontrol listesi

### Yapılmaması gerekenler

| Yanlış | Neden zararlı | Doğrusu |
| --- | --- | --- |
| Para için `float` / `double` | Yuvarlama hatası | `numeric(15,2)` + para birimi |
| `timestamp` (saat dilimsiz) | Aynı değer farklı anı gösterebilir | `timestamptz`, UTC |
| Durum için sayı kodu (`status = 3`) | Veriyi okuyan anlamaz | `text` + `CHECK` |
| Constraint'siz "uygulama kontrol ediyor" | Başka yoldan gelen veri kontrolsüz girer | `NOT NULL`, `UNIQUE`, `CHECK`, FK |
| FK kolonuna index koymamak | Join ve silme tüm tabloyu tarar | Her FK kolonuna index |
| Otomatik constraint adları | Migration'da ad tahmin etmek gerekir | `fk_`, `uq_`, `ck_`, `ix_`, `ex_` önekli adlar |
| Virgülle ayrılmış liste kolonu (`tag_ids = '3,7,9'`) | Sorgulanamaz, FK kurulamaz | Pivot tablo |
| `col1`, `col2`, `col3` tekrar eden kolonlar | Yeni değer yeni kolon ister | Ayrı satırlar, ayrı tablo |
| Her şeyi `jsonb`'ye koymak | Kısıt yok, index zor, şema belirsiz | Sorgulanan alanlar kolon |
| Entity-Attribute-Value tablosu (`key`, `value`) | Tip ve kısıt kaybolur, sorgular karmaşıklaşır | Gerçek kolonlar veya `jsonb` |
| Soft delete'te normal `UNIQUE` | Silinen kaydın değeri tekrar kullanılamaz | Partial unique index |
| Finansal kayıtlarda `ON DELETE CASCADE` | Geçmiş kaybolur | `RESTRICT` + soft delete |
| Siparişte ürün fiyatına referans | Fiyat değişince eski sipariş değişir | Fiyatı sipariş anında kopyala |
| Çalışmış migration'ı düzenlemek | Ortamlar tutarsız hale gelir | Yeni migration |
| Production'da ORM otomatik şema | Kontrolsüz ve geri alınamaz değişiklik | Versiyonlu migration |
| Kolonu tek adımda yeniden adlandırmak | Çalışan kod kırılır | Expand-contract |
| Production'da lock alan `CREATE INDEX` | Yazmalar durur | `CREATE INDEX CONCURRENTLY` |
| Transaction içinde HTTP çağrısı | Lock'lar uzun süre tutulur | Önce çağrı, sonra kısa transaction; ya da outbox |
| Multi-tenant tabloda `tenant_id` filtresini elle yazmak | Bir gün unutulur | ORM filtresi veya RLS |

### Yeni tablo kontrol listesi

**İsimlendirme**

- [ ] Tablo adı çoğul ve snake_case.
- [ ] Kolon adları tekil, snake_case ve projedeki diğer tablolarla tutarlı.
- [ ] FK kolonları `<tekil_tablo>_id`; aynı tabloya birden fazla referans rolü anlatıyor.
- [ ] Tüm constraint ve index'ler açıkça adlandırılmış.

**Tipler ve standart kolonlar**

- [ ] PK stratejisi projeyle aynı.
- [ ] Para `numeric` + para birimi; zaman `timestamptz`; takvim tarihi `date`.
- [ ] `created_at` ve `updated_at` var.
- [ ] Gerekiyorsa `version`, `deleted_at`, `created_by_user_id`, `tenant_id` eklendi.
- [ ] Nullable olan her kolon için "değer yok" durumunun anlamı belli.

**İlişkiler ve bütünlük**

- [ ] İlişki türü doğru kalıpla kuruldu (1-1'de `UNIQUE`, N-N'de pivot).
- [ ] Her FK'nin `ON DELETE` davranışı bilinçli seçildi.
- [ ] İş kuralları `CHECK` ile korunuyor (pozitif tutar, geçerli durum, tarih sırası).
- [ ] Benzersizlik kuralları `UNIQUE` veya partial unique index ile korunuyor.
- [ ] Multi-tenant ise bileşik FK veya RLS ile tenant'lar arası bağlantı engellendi.

**Index ve performans**

- [ ] Her FK kolonunda index var.
- [ ] Bu tablonun en sık çalışacak 2–3 sorgusu yazıldı ve index'ler bunlara göre eklendi.
- [ ] Tablonun nasıl büyüyeceği düşünüldü (arşivleme, partition, temizlik job'ı).

**Migration**

- [ ] Değişiklik versiyonlu bir migration dosyasında.
- [ ] Production'da lock riski değerlendirildi (`CONCURRENTLY`, `NOT VALID`, `lock_timeout`).
- [ ] Geri alma yolu yazılı.
- [ ] Seed veya test verisi güncellendi.

### Kaynaklar

- [PostgreSQL Documentation](https://www.postgresql.org/docs/current/) — veri tipleri, constraint'ler, index türleri, RLS
- [Use The Index, Luke!](https://use-the-index-luke.com/) — index'lerin nasıl çalıştığı, dilden bağımsız
- [PostgreSQL Wiki: Don't Do This](https://wiki.postgresql.org/wiki/Don't_Do_This) — PostgreSQL'e özgü yaygın hatalar
- [Refactoring Databases (Ambler & Sadalage)](https://martinfowler.com/books/refactoringDatabases.html) — expand-contract ve güvenli şema değişiklikleri

## İlgili dokümanlar

- [Persistence ve Sorgu Performansı](../../backend/persistence-and-queries.tr.md): N+1, pagination ve bulk güncellemelerin uygulama tarafı
- [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md): constraint hatalarının döndüğü hata formatı
- [API Zafiyetleri](../../security/api-vulnerabilities.tr.md): eksik tenant filtresi
- [Asenkron İşler, Scheduler ve Mesajlaşma](../../backend/async-jobs-and-messaging.tr.md): outbox, inbox ve job'ların uygulama tarafı
- [Konfigürasyon ve Deployment](../../backend/configuration-and-deployment.tr.md): geriye uyumlu migration'lar ve deploy
