# Mesajlaşma: Kafka mı RabbitMQ mu

[🇬🇧 English](messaging.md) | 🇹🇷 Türkçe

Bu doküman, sistemin parçaları arasında işlerin ve event'lerin asenkron olarak nasıl taşınacağını tanımlar: bir message broker'a gerek olup olmadığını ve gerekiyorsa bunun RabbitMQ mu Kafka mı olacağını. Seçim projenin ölçeğine bağlıdır. Küçük projelerde broker kullanılmaz; orta projelerde RabbitMQ kullanılır; yüksek hacimli event streaming gerektiren büyük projelerde Kafka kullanılır. Transactional outbox her ölçekte kullanılır ([REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md), bölüm 11). Ne zaman polling, ne zaman event kullanılacağı için [Polling mi Event mi](polling-vs-events.tr.md) dokümanına bakın.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük | Broker yok: transactional outbox + veritabanı tabanlı queue | Veritabanı zaten var; çalıştırılacak, yedeklenecek ve izlenecek bir servis eksilir. |
| Orta | RabbitMQ | Esnek routing, mesaj bazında onay, retry ve dead-letter; işletme maliyeti makul. |
| Büyük | Kafka | Yüksek hacimli event stream'leri, replay ve aynı veriyi okuyan çok sayıda bağımsız consumer. |

## Varsayılan seçim ve nedeni

**Broker'sız başlanır.** Küçük projelerin çoğu sadece birkaç background job'a ihtiyaç duyar: mail göndermek, PDF üretmek, webhook çağırmak. Ana veritabanındaki bir tablo ([PostgreSQL veya SQLite](database.tr.md)) bunu karşılar. Job, iş verisiyle aynı transaction içinde yazılır; böylece hiçbir şey kaybolmaz ve geri alınan bir işlem için hiçbir şey gönderilmez. Worker'lar job'ları `SELECT ... FOR UPDATE SKIP LOCKED` ile alır; böylece birden fazla worker aynı satırı almadan paralel çalışabilir.

```sql
-- Worker bekleyen işlerden bir grup alır
SELECT id, type, payload
FROM outbox_messages
WHERE status = 'PENDING' AND available_at <= now()
ORDER BY id
LIMIT 50
FOR UPDATE SKIP LOCKED;
```

Proje tek ekibi, birkaç modülü ve artan sayıda asenkron akışı olan bir ürüne dönüştüğünde **RabbitMQ** eklenir. Outbox kalır: outbox worker'ı artık işi kendisi çalıştırmak yerine RabbitMQ'ya publish eder.

**Kafka** sadece büyük ölçekte seçilir: event'ler birçok ekibin okuduğu, tekrar oynattığı ve yüksek hacimde işlediği ortak ve kalıcı bir stream haline geldiğinde.

## Seçenekler

### Broker yok: outbox + veritabanı tabanlı queue

- **Ne zaman seçilir:** Küçük projeler, tek sunucu, birkaç tür background job, düşük mesaj hacmi.
- **Uygun olduğunu gösteren sinyaller:** Job'lar saniyede değil, saatte binlerle ölçülür. Producer ve consumer aynı uygulamadadır.
- **Trade-off'lar:** Hazır routing veya fan-out yoktur; retry, backoff ve dead-letter birkaç kolon (`attempts`, `available_at`, `last_error`) ve biraz koddur. Polling küçük bir gecikme (genelde bir iki saniye) ve veritabanına bir miktar yük ekler.
- **SQLite notu:** SQLite'ta `SKIP LOCKED` yoktur. Tek worker process'iyle job'lar kısa bir yazma transaction'ı ile alınır (`UPDATE ... SET status = 'PROCESSING' ... RETURNING`); küçük hacimler için bu yeterlidir.
- **İşletme maliyeti:** İşletilecek yeni bir şey yoktur. Veritabanı yedeği queue'yu da kapsar.

### RabbitMQ

- **Ne zaman seçilir:** Orta projeler; birkaç modül veya servis birbirine komut ve event gönderir; job'ların birbiriyle yarışan consumer'lara dağıtılması gerekir.
- **Uygun olduğunu gösteren sinyaller:** Tipe veya key'e göre routing (exchange), mesaj bazında onay (ack), gecikmeli retry, dead-letter queue, öncelik veya aynı event'in birden fazla consumer'ı (her consumer'a bir queue) gerekir.
- **Trade-off'lar:** Onaylanan mesaj silinir; geçmişin replay'i yoktur. Sıralama sadece tek consumer'lı tek bir queue içinde garantidir. Uzun queue'lar bir storage stratejisi değil, sorun işaretidir.
- **İşletme maliyeti:** Docker Compose'ta bir servis daha; durability için quorum queue kullanılır, queue derinliği ve onaylanmamış mesajlar management UI'dan izlenir, tanımlar yedeklenir.

### Kafka

- **Ne zaman seçilir:** Büyük projeler; birden fazla ekip; yüksek hacimli event streaming; event'lerin saklanması ve replay edilmesi gerekir; çok sayıda consumer aynı stream'i kendi hızında okur.
- **Uygun olduğunu gösteren sinyaller:** Yeni consumer'ların state'i geçmiş event'lerden yeniden kurması gerekir; event'ler aynı anda analitiği, arama index'lerini ve diğer servisleri besler; CDC (örneğin Debezium) veritabanı değişikliklerini stream eder; throughput, veritabanı tabanlı queue'nun veya RabbitMQ'nun rahatça taşıyabileceğini aşar.
- **Trade-off'lar:** Sıralama partition bazındadır; partition key dikkatle seçilmelidir. Mesaj bazında retry ve gecikme hazır gelmez; retry topic'leri ve dead-letter topic'leri uygulama tarafında kurulan desenlerdir. Şema yönetimi (örneğin schema registry) ve consumer lag izleme zorunlu hale gelir.
- **İşletme maliyeti:** Üçü arasında en yükseği. Birden fazla broker'lı bir cluster, partition ve retention planlaması, sürüm yükseltmeleri ve bunu bilen biri gerekir. Managed servis işletme yükünü azaltır, tasarım yükünü azaltmaz.

## Örnek senaryolar

Bunlar yukarıdaki kararlardan türetilmiş örnek senaryolardır, gerçek projeler değildir.

| Senaryo | Ölçek | Kısıtlar | Seçim | Neden |
| --- | --- | --- | --- | --- |
| Şirket içi izin talep aracı onay mailleri gönderir | Küçük | Tek VPS, 2 geliştirici, günde birkaç yüz mail | Outbox tablosu + `SKIP LOCKED` ile worker | Hacim düşük; broker fayda getirmeden işletme yükü ekler. |
| SaaS faturalama uygulaması: fatura oluşunca PDF, mail ve muhasebe senkronu tetiklenir | Orta | Tek ekip, aynı event'in üç consumer'ı, retry gerekli | Outbox → RabbitMQ topic exchange, her consumer'a bir queue | Fan-out, consumer başına bağımsız retry ve dead-letter. |
| Birden fazla worker'a dağıtılması gereken görsel işleme job'ları | Orta | Job süreleri değişken, worker sayısı artıp azalır | Prefetch limitli RabbitMQ work queue | Adil dağıtım ve ack ile yarışan consumer'lar. |
| E-ticaret platformu: sipariş event'leri arama, öneri, analitik ve fraud ekiplerini besler | Büyük | Birden fazla ekip, yüksek event hacmi, zamanla yeni consumer'lar eklenir | Kafka (producer olarak outbox veya Debezium CDC) | Çok sayıda consumer, yeni consumer'lar için replay, kalıcı event geçmişi. |

## Bir sonraki seviyeye ne zaman geçilir

**Küçük → Orta (veritabanı queue'su → RabbitMQ):**

- Outbox tablosu o kadar sık poll edilir veya o kadar hızlı büyür ki veritabanı yükünde veya lock beklemelerinde görünür hale gelir.
- Aynı event'in her biri kendi retry'ına sahip birden fazla bağımsız consumer'ı gerekir.
- Mesajların sadece tek uygulama içinde değil, ayrı deploy edilen servisler arasında akması gerekir.
- Elle yazılmış retry, backoff ve dead-letter kodu sürekli büyür.

Geçiş yolu: outbox tablosu kalır. Outbox worker'ı RabbitMQ'ya publish edecek şekilde değiştirilir ve satır, broker onayladıktan sonra (publisher confirms) gönderildi olarak işaretlenir. Consumer'lar tek tek RabbitMQ queue'larına taşınır ve inbox tablosuyla idempotent hale getirilir.

**Orta → Büyük (RabbitMQ → Kafka):**

- Consumer'ların geçmişi replay etmesi veya yeni bir consumer'ın geçmiş event'lerden başlaması gerekir.
- Throughput veya consumer sayısı, ölçümlerinize göre RabbitMQ'nun rahatça taşıyabileceğini aşar.
- Event'ler birden fazla ekibin kullandığı ortak bir veri ürünü haline gelmiştir.
- Uygulamanın yazdığı event'ler yerine veritabanından CDC istenir.

Geçiş yolu: önce event stream'leri için Kafka eklenir; task queue'lar hâlâ uygunsa RabbitMQ'da kalır. Producer'lar topic topic Kafka'ya taşınır (outbox relay veya Debezium), bir süre iki yol paralel çalıştırılır, sonra eski queue'lar kaldırılır.

## Anti-pattern'ler

- Küçük bir projeye "ileride lazım olur" diye Kafka eklemek. Bugün hiçbir fayda sağlamadan en yüksek işletme maliyetini getirir.
- Veritabanı transaction'ı içinden doğrudan broker'a publish etmek (dual write). Her zaman outbox üzerinden gidilir.
- Idempotent olmayan consumer'lar. Her broker aynı mesajı birden fazla kez teslim edebilir; inbox tablosu veya doğal bir idempotency key'i kullanılır.
- RabbitMQ'yu veritabanı gibi kullanmak: milyonlarca mesajı günlerce queue'da tutmak.
- Mesaj bazında gecikme, öncelik ve retry gerektiren bir task queue için Kafka kullanmak.
- Kafka partition key'ini sıralamayı düşünmeden seçmek (örneğin sipariş ID'sine göre sıralı kalması gereken event'ler için rastgele key).
- Dead-letter yönetiminin olmaması: bozuk mesajlar sonsuza kadar retry edilir ve queue'yu tıkar.
- Queue derinliğinin veya consumer lag'in izlenmemesi.
