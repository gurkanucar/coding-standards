# Backend

[🇬🇧 English](README.md) | 🇹🇷 Türkçe

Gerçek projelerden çıkarılan derslere dayanan backend standartları. Örnekler çoğunlukla Spring Boot'tandır, çünkü bu derslerin çoğu orada öğrenildi; ama kurallar Go + chi ve TypeScript + Hono için de geçerlidir. API tasarımı [REST API tasarım rehberinde](../api/rest/rest-api-design.tr.md), şema tasarımı [Veritabanı Tasarım Rehberi](../database/design/database-design.tr.md) dokümanında, teknoloji seçimleri [Teknoloji Seçimi](../architecture/technology-selection/README.tr.md) bölümünde, güvenlik hataları [Güvenlik](../security/README.tr.md) bölümündedir.

## Gün 1: her yeni projede kurulanlar

- [ ] Katmanlar: `controller → service → repository`; iş mantığı service'te durur. → [Kod Yapısı ve Katmanlar](code-structure.tr.md)
- [ ] İstek ve cevaplar için DTO'lar; entity'ler service'in dışına çıkmaz. → [Kod Yapısı ve Katmanlar](code-structure.tr.md)
- [ ] Standart hata formatını dönen global bir exception handler. → [REST rehberi](../api/rest/rest-api-design.tr.md)
- [ ] İstekteki her alan için doğrulama. → [REST rehberi](../api/rest/rest-api-design.tr.md)
- [ ] Refresh token'lı authentication iskeleti (JWT veya OAuth2). → [Authentication](../architecture/technology-selection/auth.tr.md)
- [ ] Her istekte trace id taşıyan structured logging. → [Observability](observability.tr.md)
- [ ] Bir veritabanı migration aracı (Flyway, Liquibase, goose) ve boyutu ayarlanmış bir connection pool. → [Persistence ve Sorgu Performansı](persistence-and-queries.tr.md)
- [ ] Ortamlar: `dev / test / uat / prod`. → [Konfigürasyon ve Deployment](configuration-and-deployment.tr.md)
- [ ] Health (liveness ve readiness) ve metrikler. → [Observability](observability.tr.md)
- [ ] CI'da `.editorconfig`, formatter ve linter (varsa SonarQube). → [Backend Testleri](../testing/backend-testing.tr.md)
- [ ] Dışarıya yapılan her çağrıda timeout. → [Dış Servisler ve Dosyalar](external-services-and-files.tr.md)
- [ ] En azından kötüye kullanıma karşı rate limit. → [REST rehberi](../api/rest/rest-api-design.tr.md)
- [ ] Semantic versioning ve Conventional Commits. → [Versiyonlama ve Commit Mesajları](../git/versioning-and-commits.tr.md)

## Dokümanlar

İşe her projenin izlediği şekli anlatan [Proje Yapısı](../architecture/project-structure.tr.md) ile başlayın; stack'e özel yapılar [Spring Boot](java/project-layout.tr.md), [Go](go/project-layout.tr.md) ve [TypeScript](typescript/project-layout.tr.md) dokümanlarında. PocketBase projeleri [PocketBase Backend Standartları](pocketbase/pocketbase.tr.md) dokümanına uyar.

1. [Kod Yapısı ve Katmanlar](code-structure.tr.md)
2. [Persistence ve Sorgu Performansı](persistence-and-queries.tr.md)
3. [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md)
4. [Cache ve Kısa Ömürlü Veri](caching-and-otp.tr.md)
5. [Dış Servisler ve Dosyalar](external-services-and-files.tr.md)
6. [Observability](observability.tr.md)
7. [Konfigürasyon ve Deployment](configuration-and-deployment.tr.md)
8. [Pattern Sözlüğü](patterns.tr.md)
9. [Adapter ve Strategy: Dış Servisleri Domain'in Dışında Tutmak](adapter-and-strategy.tr.md)

## En sık unutulanlar

| Alan | En sık unutulan |
| --- | --- |
| ORM | N+1, projection, bulk işlemler, optimistic locking |
| API | Cursor pagination, bulk endpoint'ler, `Idempotency-Key` |
| Async | Outbox + idempotent consumer, ShedLock, manuel ack |
| Log | Trace id + MDC'nin temizlenmesi, kontrolden çıkan log hacmi |
| Güvenlik | İçeriğe göre dosya tipi, girdi doğrulama, secret'lar için vault, timeout, en az yetki |
| Zaman | Her yerde UTC; uygulama, sunucu, Docker ve DB bağlantısında aynı saat dilimi |
| Deploy | Graceful shutdown, geriye uyumlu migration, semver + Conventional Commits |
