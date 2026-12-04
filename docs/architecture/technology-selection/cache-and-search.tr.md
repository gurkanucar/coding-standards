# Cache ve Arama

[🇬🇧 English](cache-and-search.md) | 🇹🇷 Türkçe

Bu doküman, bir cache katmanının ve ayrı bir arama motorunun ne zaman ekleneceğini anlatır. Kural her ölçekte aynıdır: **sadece ihtiyaç olduğunda ekle.** PostgreSQL ile başlanır (index'ler, full-text search, materialized view'lar). Ölçümler ihtiyacı gösterdiğinde **Redis** eklenir. Arama PostgreSQL'e sığmaz hale geldiğinde **OpenSearch/Elasticsearch**'e taşınır. Veritabanı seçiminin kendisi için [database.tr.md](database.tr.md) dokümanına bakın.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük | Sadece PostgreSQL (index'ler, full-text search, materialized view'lar) | Çalıştırılacak, yedeklenecek ve tutarlı tutulacak ek bir süreç yok. |
| Orta | PostgreSQL; ölçümler ihtiyacı gösterdiğinde Redis | Cache alışkanlıkla değil, ölçülmüş bir sıcak yol için eklenir. |
| Büyük | PostgreSQL + Redis; arama PostgreSQL'e sığmadığında OpenSearch/Elasticsearch | Her bileşen, ölçülmüş bir gereksinim istediği için vardır. |

## Varsayılan seçim ve nedeni

Varsayılan, **ayrı bir cache ve ayrı bir arama motoru olmamasıdır**. Eklenen her store, veritabanıyla çelişebilecek ikinci bir doğruluk kaynağıdır. İzlenmesi, güvenliğinin sağlanması, güncellenmesi ve yedeklenmesi gereken bir parça daha ve yeni bir hata türü (bayat veri, cache stampede, index sapması) demektir.

PostgreSQL, genellikle bu eklemeleri tetikleyen ihtiyaçların büyük kısmını zaten karşılar:

- **Index'ler** (B-tree, partial, composite, `jsonb` ve dizilerde GIN) "yavaş sorgu" problemlerinin çoğunu çözer. Cache'e uzanmadan önce `EXPLAIN ANALYZE` kontrol edilir.
- **Full-text search** (`tsvector`, `tsquery`, GIN index, sıralama) çoğu üründe başlık, açıklama ve doküman aramasını karşılar. `pg_trgm` eklentisi bulanık eşleşme ve hızlı `ILIKE '%...%'` ekler.
- **Materialized view'lar** pahalı toplamları (dashboard, rapor) önceden hesaplar ve bir scheduled job ile yenilenir. `REFRESH MATERIALIZED VIEW CONCURRENTLY` (view üzerinde unique index gerektirir) yenileme sırasında okumayı açık tutar.
- **HTTP cache** (`ETag`, `Cache-Control`) sunucu tarafı bir cache'ten önce işi kenarda keser; bkz. [../../api/rest/rest-api-design.tr.md](../../api/rest/rest-api-design.tr.md).

Yeni bir bileşen ancak bir ölçüm (gecikme yüzdeliği, veritabanı CPU'su, sorgu oranı) bunların yetmediğini gösterdiğinde eklenir.

## Seçenekler

### PostgreSQL özellikleri (index'ler, full-text search, materialized view'lar)

- **Ne zaman seçilir:** her ölçekte, her zaman ilk olarak.
- **Yettiğini gösteren sinyaller:** index'ten sonra sorgular gecikme hedefini tutuyor; arama sonuçlarının alaka düzeyi kullanıcı için kabul edilebilir; toplamların birkaç dakika bayat olması sorun değil.
- **Trade-off'lar:** full-text search'te alaka ayarı sınırlıdır, yazım hatası toleransı zayıftır (`pg_trgm` ile iyileşir), hazır bir facet motoru yoktur. Materialized view artımlı değil, bütün olarak yenilenir.
- **Çalıştırma maliyeti:** zaten çalışan veritabanının ötesinde yok; index'ler disk alanı ve yazmada bir miktar ek yük getirir.

### Redis

- **Ne zaman seçilir:** index'e rağmen veritabanının hedef sürede karşılayamadığı, ölçülmüş bir sıcak okuma yolu; birden çok uygulama instance'ı arasında paylaşılan durum (rate limit sayaçları, kısa ömürlü lock'lar, sunucu tarafı session verisi); birçok isteğin tekrar kullandığı pahalı hesaplanmış sonuçlar.
- **Sinyaller:** veritabanı yükünü aynı sorgu domine ediyor; sorgu iyileştirmesinden sonra da kritik bir endpoint'in p95/p99 gecikmesi hedefin üstünde; rate limit birden çok instance'ta çalışmak zorunda.
- **Trade-off'lar:** cache invalidation sizin probleminiz olur; cache'lenen veri için bayat okuma kabul edilebilir olmalıdır; boş veya çökmüş bir cache tüm yükü veritabanına geri itebilir (cache stampede). Sistem Redis olmadan da, daha yavaş da olsa, çalışacak şekilde tasarlanır.
- **Çalıştırma maliyeti:** çalıştırılacak, izlenecek ve korunacak bir container daha (asla internete açılmaz, parola/ACL kullanılır). Bellek boyutu ve eviction policy (saf cache için örneğin `allkeys-lru`) bilinçli belirlenir.

### OpenSearch / Elasticsearch

- **Ne zaman seçilir:** arama ürünün temel özelliğidir ve PostgreSQL full-text search artık yetmez: gelişmiş alaka ayarı, yazım hatası toleransı, eş anlamlılar, çok dil ve analyzer, büyük kataloglarda facet'li gezinme, yüksek hacimde log veya event araması.
- **Sinyaller:** arama sorguları veritabanı yükünün belirgin bir kısmını oluşturuyor; kullanıcılar alaka düzeyinden şikâyet ediyor ve `tsvector` ağırlıklarını ayarlamak çözmüyor; ürün SQL'de yavaş kalan facet/aggregation istiyor.
- **Trade-off'lar:** arama index'i veritabanıyla eventually consistent bir **kopyadır**. Bir indexleme hattı (outbox event'leri veya CDC; bkz. [messaging.tr.md](messaging.tr.md) ve [polling-vs-events.tr.md](polling-vs-events.tr.md)) ve tam yeniden indexleme prosedürü gerekir. OpenSearch Apache-2.0 lisanslı fork'tur; Elasticsearch'ün lisans modeli farklıdır, kullanımınız için kontrol edilir.
- **Çalıştırma maliyeti:** stack'in geri kalanına göre yüksek. Belleği bol isteyen, JVM tabanlı, kendi upgrade'i, snapshot'ı ve izlemesi olan bir cluster. Kritik olmayan arama için tek node kabul edilebilir; production cluster'ları genelde üç node ile çalışır.

## Örnek senaryolar

Bunlar örnek senaryolardır, gerçek projeler değildir.

- **Senaryo:** dahili stok takip aracı. **Ölçek:** Küçük. **Kısıtlar:** birkaç kullanıcı, tek VPS. **Seçim:** doğru index'lerle PostgreSQL (veya [database.tr.md](database.tr.md)'ye göre SQLite). **Neden:** cache'in hafifleteceği bir yük yok.
- **Senaryo:** aylık gelir raporları yavaş olan bir SaaS dashboard'u. **Ölçek:** Orta. **Kısıtlar:** raporlar milyonlarca satırı topluyor; birkaç dakikalık bayatlık sorun değil. **Seçim:** bir scheduled job ile yenilenen materialized view. **Neden:** problemi yeni bir bileşen eklemeden PostgreSQL içinde çözer.
- **Senaryo:** birden çok instance'ta çalışan, rate limit'li public API. **Ölçek:** Orta. **Kısıtlar:** sayaçlar instance'lar arasında paylaşılmalı. **Seçim:** Redis. **Neden:** paylaşılan, hızlı ve süresi dolan sayaçlar tam olarak Redis'in işidir.
- **Senaryo:** büyük ürün kataloğu olan bir pazaryeri. **Ölçek:** Büyük. **Kısıtlar:** facet'ler, yazım hatası toleransı, eş anlamlılar, birkaç dil. **Seçim:** outbox event'leriyle beslenen OpenSearch; doğruluk kaynağı PostgreSQL olarak kalır. **Neden:** alaka ve facet ihtiyaçları PostgreSQL full-text search'ü aşar.

## Bir sonraki seviyeye ne zaman geçilir

**Sadece PostgreSQL → Redis eklemek:**

- Belirli bir endpoint, `EXPLAIN ANALYZE`, index ve sorgu yeniden yazımından sonra da gecikme hedefini tutturamıyor.
- Veritabanı CPU'su veya bağlantı kullanımı sürekli yüksek ve bunun çoğu tekrarlanan aynı okumalardan geliyor.
- Birden çok uygulama instance'ı paylaşılan geçici duruma ihtiyaç duyuyor (rate limit, lock, deduplication key'i).

Geçiş yolu: önce tek bir sıcak yol cache'lenir (cache-aside: Redis'ten oku, yoksa veritabanından oku ve TTL ile yaz). Hit oranı ve etkisi ölçülür. Ancak fayda varsa genişletilir.

**PostgreSQL full-text search → OpenSearch/Elasticsearch:**

- Alaka gereksinimleri (yazım hatası toleransı, eş anlamlılar, alan bazlı ağırlık, dil analyzer'ları) `tsvector` ve `pg_trgm` ile karşılanamıyor.
- Büyük sonuç kümelerinde facet'li arama veya aggregation SQL'de çok yavaş.
- Arama yükü transactional sorguları gözle görülür şekilde etkiliyor.

Geçiş yolu: doğruluk kaynağı PostgreSQL olarak kalır. Değişiklik event'leri outbox üzerinden publish edilir ([../../api/rest/rest-api-design.tr.md](../../api/rest/rest-api-design.tr.md), bölüm 11) ve index bunlardan kurulur. İki arama yolu paralel çalıştırılır, sonuçlar karşılaştırılır, sonra geçilir. Tüm index'i veritabanından yeniden kuran bir script hazır tutulur.

## Anti-pattern'ler

- Problemi gösteren bir ölçüm olmadan "performans için" Redis eklemek.
- Index'ten önce cache: eksik bir index'i cache'in arkasına saklamak.
- Redis'i veya arama index'ini doğruluk kaynağı saymak; sadece orada duran veri, kaybolmayı bekleyen veridir.
- Cache kayıtları için TTL ve invalidation planı olmaması.
- Cache çöktüğünde tamamen duran bir sistem.
- Birkaç bin satırlık bir arama kutusu için Elasticsearch çalıştırmak.
- Outbox olmadan aynı istekte hem veritabanına hem arama index'ine yazmak (dual write); biri er geç bir güncellemeyi kaçırır.
- Redis veya OpenSearch port'larını internete açmak.
