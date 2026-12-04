# Polling mi Event mi

[🇬🇧 English](polling-vs-events.md) | 🇹🇷 Türkçe

Bu doküman, sistemin bir parçasının başka bir parçada olan değişikliği nasıl öğreneceğini tanımlar: belirli aralıklarla kontrol ederek (polling) ya da publish edilen bir event'e tepki vererek. Cevap projenin ölçeğine bağlıdır. Küçük projelerde scheduler ve veritabanı polling'i kullanılır; orta projelerde transactional outbox ve queue kullanılır; büyük projeler Kafka ve CDC (örneğin Debezium) ile event-driven çalışır. Event veya webhook sunmayan harici bir sistem her ölçekte poll edilir. Broker seçimi [Mesajlaşma: Kafka mı RabbitMQ mu](messaging.tr.md) dokümanında anlatılır; outbox ve inbox desenleri [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md) bölüm 11'de tanımlıdır.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük | Scheduler + veritabanı polling'i | Basit, görünür ve debug etmesi kolay; saniyeler veya dakikalar süren gecikme kabul edilebilir. |
| Orta | Transactional outbox + queue (RabbitMQ) | Dual write olmadan, retry'lı ve güvenilir modüller arası aktarım. |
| Büyük | Event-driven: Kafka, CDC (örn. Debezium) | Çok sayıda consumer değişikliklere bağımsız tepki verir; replay ve yüksek hacim. |
| Her ölçek | Event veya webhook sunmayan harici sistemler için polling | Değişikliklerini öğrenmenin başka yolu yoktur. |

## Varsayılan seçim ve nedeni

**Polling ile başlanır.** Her dakika çalışan ve "ödenmiş ama henüz faturalanmamış siparişler" gibi bir sorgu çalıştıran bir scheduled job, çalışan en basit tasarımdır. Ek servis gerektirmez, durumu veritabanında görünür ve kaçırılan bir çalışma bir sonrakinde telafi edilir. Küçük projelerin çoğu bundan fazlasına hiç ihtiyaç duymaz.

Scheduler, stack'in zaten sunduğu şeydir: Spring Boot'ta scheduled task, Go'da ticker goroutine'i, TypeScript servisinde bir cron kütüphanesi veya container içinde bir cron job. Bir job'ı aynı anda sadece bir instance çalıştırmalıdır (birden fazla instance varsa bir veritabanı lock'ı kullanılır, örneğin PostgreSQL advisory lock).

```sql
-- Polling sorgusu: işi "son seferden beri ne değişti" ile değil, duruma göre bul
SELECT id FROM orders
WHERE status = 'PAID' AND invoiced_at IS NULL
ORDER BY id
LIMIT 100;
```

Modüller birbirinin değişikliklerine bağımlı hale gelmeye başladığında ve polling job'larının sayısı arttığında, orta ölçekte **outbox + queue** modeline geçilir. Büyük ölçekte, çok sayıda ekip ve yüksek event hacmiyle, Kafka ve CDC ile **event-driven** tasarıma geçilir.

```mermaid
flowchart LR
  S["Küçük: scheduler + veritabanı polling"] -->|"modüller birbirinin değişikliklerine bağımlı,<br/>polling job'ları artıyor"| M["Orta: outbox + queue"]
  M -->|"çok sayıda ekip,<br/>yüksek event hacmi"| L["Büyük: Kafka + CDC (event-driven)"]
```

## Seçenekler

### Scheduler + veritabanı polling'i

- **Ne zaman seçilir:** Küçük projeler, tek uygulama, saniyeler ile dakikalar arası gecikmenin kabul edilebildiği background job'lar.
- **Uygun olduğunu gösteren sinyaller:** Bir avuç job vardır; kontrol edilecek veri kendi veritabanınızdadır; gecikme gereksinimleri esnektir.
- **Trade-off'lar:** Gecikme, polling aralığına eşittir. Hiçbir şey değişmese bile her çalışma bir sorgu maliyeti getirir. Sorgular index'li ve limitli olmalıdır; yoksa tablolar büyüdükçe yavaşlar.
- **İşletme maliyeti:** Neredeyse sıfır. Job'ların çalıştığı ve ne kadar sürdüğü izlenir.

### Outbox + queue

- **Ne zaman seçilir:** Orta projeler; bir modül veya servisin başka birinin değişikliklerine güvenilir şekilde tepki vermesi gerekir; aynı değişikliğe birden fazla tepki vardır.
- **Uygun olduğunu gösteren sinyaller:** Polling job'ları başka modüllerin tablolarını taramaya başlar; aynı değişiklik birden fazla bağımsız tepki gerektirir; her tepki için retry ve dead-letter gerekir.
- **Trade-off'lar:** Outbox'ın kendisi poll eden bir relay (veya CDC) tarafından okunur; yani polling ortadan kalkmaz, iyi bilinen tek bir yere taşınır. Consumer'lar idempotent olmalıdır (inbox tablosu). İş tarafı eventual consistency'yi kabul edebilmelidir.
- **İşletme maliyeti:** RabbitMQ gibi bir broker ([Mesajlaşma](messaging.tr.md)), bir outbox relay ve queue derinliğinin izlenmesi.

### Event-driven: Kafka ve CDC

- **Ne zaman seçilir:** Büyük projeler; birden fazla ekip; yüksek event hacmi; çok sayıda consumer; replay gereksinimi.
- **Uygun olduğunu gösteren sinyaller:** Yeni servislerin state'i geçmişten yeniden kurması gerekir; bir servisin verisi aramayı, analitiği ve diğer servisleri besler; ekipler, producer ekipten yeni endpoint istemeden değişiklikleri consume etmek ister.
- **Trade-off'lar:** Event şemaları versiyonlanması gereken açık bir sözleşme haline gelir. Bir akışı debug etmek, event'leri servisler arasında takip etmek demektir. Event'ler şekillendirilmezse CDC tablo yapısını dışarı açar (örneğin ham iş tabloları yerine outbox tablosu Debezium ile stream edilir).
- **İşletme maliyeti:** Bir Kafka cluster'ı, CDC için Debezium ile Kafka Connect, şema yönetimi ve consumer lag izleme.

### Harici sistemleri poll etmek

- **Ne zaman seçilir:** Her ölçekte, üçüncü parti bir sistem (banka, tedarikçi, eski ERP, public API) webhook veya event akışı sunmadığında.
- **Uygun olduğunu gösteren sinyaller:** Sağlayıcının sadece "listele" veya "durum sorgula" endpoint'leri vardır ya da belirli aralıklarla dosya bırakılır.
- **Trade-off'lar:** Sağlayıcının rate limit'lerine uyulur; varsa artımlı sorgular (`updatedSince`, cursor, ETag) kullanılır; yeniden başlatmada kalınan yerden devam etmek için bir checkpoint saklanır. Poll edilen sonuçlar gelen event gibi ele alınır: inbox tablosuna yazılır ve idempotent işlenir.
- **İşletme maliyeti:** Bir scheduled job ve bir checkpoint tablosu. Webhook olsa bile, yavaş çalışan bir mutabakat (reconciliation) polling'i kaçan teslimatları yakalar.

## Örnek senaryolar

Bunlar yukarıdaki kararlardan türetilmiş örnek senaryolardır, gerçek projeler değildir.

| Senaryo | Ölçek | Kısıtlar | Seçim | Neden |
| --- | --- | --- | --- | --- |
| Yan proje, yarın süresi dolacak abonelikler için hatırlatma maili gönderir | Küçük | Tek VPS, SQLite, tek geliştirici | Günlük scheduled job + veritabanı sorgusu | Basit ve yeterli; dakikalarca gecikme önemli değil. |
| SaaS uygulaması: müşteri oluşunca faturalama ve CRM modülleri tepki vermeli | Orta | Tek ekip, modüler monolit, retry gerekli | Outbox + RabbitMQ, consume eden her modüle bir queue | Modüller birbirinin tablolarını poll etmeden güvenilir aktarım. |
| Pazaryeri: ürün değişiklikleri arama, fiyatlama ve öneri servislerine ulaşmalı | Büyük | Birden fazla ekip, yüksek değişiklik hacmi, zamanla yeni consumer'lar | Outbox tablosu üzerinde Debezium CDC → Kafka | Çok sayıda bağımsız consumer, replay, producer'a doğrudan bağımlılık yok. |
| Sadece durum sorgulama endpoint'i sunan bir bankadan ödeme durumu | Her ölçek | Rate limit'li API, webhook yok | Checkpoint + inbox tablosu ile scheduled polling | Harici sistem event sunmuyor. |

## Bir sonraki seviyeye ne zaman geçilir

**Küçük → Orta (polling → outbox + queue):**

- Polling job'ları başka modüllere ait tabloları okur ve gizli bir bağımlılık oluşturur.
- İstenen gecikme, makul bir polling aralığından daha kısa hale gelir.
- Polling job'larının sayısı artar ve sorguları veritabanı yükünde görünür.
- Tek bir değişiklik, her biri kendi retry'ına sahip birden fazla bağımsız tepki gerektirir.

Geçiş yolu: bir outbox tablosu eklenir ve event'ler iş değişikliğiyle aynı transaction içinde yazılır. Polling job'ları birer birer queue consumer'larıyla değiştirilir. Geçiş süresince güvenlik ağı olarak yavaş çalışan bir mutabakat (reconciliation) job'ı tutulur.

**Orta → Büyük (outbox + queue → event-driven):**

- Birden fazla ekip aynı değişikliklere ihtiyaç duyar ve düzenli olarak yeni consumer'lar eklenir.
- Consumer'ların state'i yeniden kurmak için replay'e veya geçmişe ihtiyacı vardır.
- Event hacmi, ölçümlerinize göre queue kurulumunun rahatça taşıyabileceğini aşar.

Geçiş yolu: Kafka eklenir; mevcut outbox tablosu Debezium (veya bir outbox relay) ile stream edilir, böylece event sözleşmeleri açık kalır. Consumer'lar birer birer Kafka topic'lerine taşınır; hâlâ uygun olan task tipi işler için queue'lar kalır.

## Anti-pattern'ler

- Tek geliştiricili küçük bir proje için Kafka ve CDC ile event-driven mimari kurmak.
- Sadece saat bilgisine dayanan "son çalışmadan beri değişenler" polling'i; saat kayması ve uzun transaction'lar satırların kaçmasına yol açar. Duruma dayalı sorgular veya monoton artan ID'ler ve checkpoint'ler tercih edilir.
- Index'i veya `LIMIT`'i olmayan polling sorguları.
- Aynı scheduled job'ı lock olmadan her instance'ta çalıştırmak; iş iki kez yapılır.
- Outbox yerine iş transaction'ı içinden doğrudan başka bir servisi veya broker'ı çağırmak.
- Ham iş tablolarını CDC ile diğer ekiplere stream etmek; iç şema açık bir sözleşmeye dönüşür.
- Webhook'ların her zaman geleceğini varsaymak; harici sistemler için mutabakat polling'i olmaması.
- Harici bir API'yi rate limit'inin izin verdiğinden hızlı veya checkpoint olmadan poll etmek.
