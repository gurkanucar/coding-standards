# Teknoloji Seçimi

[🇬🇧 English](README.md) | 🇹🇷 Türkçe

Yeni bir projede proje ölçeğine göre hangi teknolojinin seçileceği. Bunlar tecrübeye dayanan kendi tercihlerimdir. Her doküman varsayılan seçimi, ne zaman başka bir şeyin seçileceğini, örnek senaryoları ve bir sonraki seviyeye geçme zamanının geldiğini gösteren sinyalleri anlatır.

## Proje ölçeği

| Ölçek | Nasıl bir proje |
| --- | --- |
| **Küçük** | MVP, iç araç veya yan proje; 1–3 geliştirici; düşük trafik; çoğu zaman tek sunucu |
| **Orta** | Bir ürün veya SaaS; tek ekip; orta düzey trafik |
| **Büyük** | Birden fazla ekip, yüksek trafik, ayrı ölçeklenmesi veya ayrı deploy edilmesi gereken parçalar |

## Kararlar tek bakışta

| Alan | Küçük | Orta | Büyük |
| --- | --- | --- | --- |
| [Backend](backend.tr.md) | Kaynak kısıtlıysa Go (chi); değilse TypeScript (Hono) | TypeScript (Hono); kaynak veya performans önemliyse Go | Kurumsal ve uzun ömürlü projelerde Java (Spring Boot); Java son seçenektir |
| [Veritabanı](database.tr.md) | Basit projelerde WAL modunda SQLite; diğerlerinde PostgreSQL | PostgreSQL | PostgreSQL |
| [Mesajlaşma](messaging.tr.md) | Broker yok: outbox + veritabanı tabanlı kuyruk | RabbitMQ | Kafka |
| [Polling mi event mi](polling-vs-events.tr.md) | Scheduler + veritabanı polling | Outbox + kuyruk | Event-driven (Kafka, CDC) |
| [Frontend](frontend.tr.md) | React + Vite; SEO/SSR gereken public sitelerde Next.js; TanStack Query + Zustand | Aynı | Aynı |
| [Mobil](mobile.tr.md) | Store'a çıkılmayacaksa telefona yüklenebilen responsive web app (PWA); diğer durumlarda Flutter | Flutter | Flutter |
| [Mimari](architecture-style.tr.md) | Modüler monolith | Modüler monolith | Modüler monolith; servis ancak ihtiyaç kanıtlanınca ayrılır |
| [Cache ve arama](cache-and-search.tr.md) | Sadece PostgreSQL | Ölçüm gösterince Redis | Arama PostgreSQL'i aşınca OpenSearch/Elasticsearch |
| [Kimlik doğrulama](auth.tr.md) | Framework'ün kendi auth'u (JWT + refresh token rotation) | SSO gerekiyorsa Logto, Keycloak veya authentik | Logto, Keycloak veya authentik |
| [Deployment](deployment.tr.md) | Docker Compose (+ Dokploy) | Docker Compose (+ Dokploy) | Docker Compose (+ Dokploy) |

## Seçimlerin arkasındaki ilkeler

- **Basit başla, ölç, sonra ekle.** Her ek altyapı parçası (broker, cache, arama motoru, kimlik sağlayıcı, orkestrasyon) yerini gerçek bir ihtiyaçla hak etmelidir.
- **Kaynak bir gereksinimdir.** Küçük bir sunucuda bellek ve CPU, dili ve veritabanını en az özellikler kadar belirler.
- **Ekibin işletebileceğini seç.** Ekipte kimsenin gece 3'te ayakta tutamayacağı bir araç, ne kadar popüler olursa olsun yanlış araçtır.
- **Bir sonraki adımı açık tut.** Modüler sınırlar, outbox ve Docker image'ları bir sonraki seviyeye geçişi yeniden yazım değil, bir değişiklik haline getirir.
