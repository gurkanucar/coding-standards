---
layout: home
hero:
  name: Engineering Handbook
  text: Yazılımı nasıl tasarlıyor, geliştiriyor, test ediyor ve yayına alıyorum
  tagline: Gerçek projelerden derlenen mimari, backend, API ve veritabanı tasarımı, güvenlik, test, frontend ve mobil standartları. Her sayfa Türkçe ve İngilizce okunabilir.
  actions:
    - theme: brand
      text: Proje Yapısı
      link: /tr/architecture/project-structure
    - theme: alt
      text: REST API Tasarımı
      link: /tr/api/rest/rest-api-design
    - theme: alt
      text: Backend
      link: /tr/backend/
    - theme: alt
      text: GitHub
      link: https://github.com/gurkanucar/engineering-handbook
features:
  - title: Mimari ve Proje Yapısı
    details: Her stack'te ortak olan feature öncelikli modüler monolit, tek yönlü dependency'ler, feature'lar arası public yüzeyler ve CI'da kontrol edilen sınırlar.
    link: /tr/architecture/
  - title: Teknoloji Seçimi
    details: Proje ölçeğine göre hangi backend, veritabanı, broker, frontend, mobil, auth ve deployment stack'i seçilir.
    link: /tr/architecture/technology-selection/
  - title: Backend
    details: Katmanlar, sorgular, asenkron işler ve outbox, cache, observability ve deployment; ayrıca Spring Boot, Go, TypeScript ve PocketBase proje yapıları.
    link: /tr/backend/
  - title: REST API Tasarımı
    details: URL'ler, metotlar, status kodları, hata formatı, pagination, doğrulama, idempotency, asenkron işler, i18n, versiyonlama.
    link: /tr/api/rest/rest-api-design
  - title: Veritabanı Tasarımı
    details: İsimlendirme, veri tipleri, ilişkiler, kısıtlar, index'ler, soft delete ve audit, multi-tenancy, migration'lar.
    link: /tr/database/design/database-design
  - title: Güvenlik
    details: BOLA ve JWT hatalarından dışarı açık actuator'lara ve veritabanı portlarına kadar projelerin en sık taşıdığı açıklar; açık ve düzeltilmiş örneklerle.
    link: /tr/security/
  - title: Test
    details: Testcontainers ile entegrasyon testleri, Postman ile API testleri, Playwright ile E2E ve k6 ile yük testleri; çalıştırılabilir örneklerle.
    link: /tr/testing/
  - title: React + Vite
    details: Proje kurulumu, feature mimarisi, shadcn/ui bileşenleri ve admin layout'u, TanStack Query, Zustand, routing, hata yönetimi, deployment.
    link: /tr/frontend/react/
  - title: Flutter
    details: Proje kurulumu ve build, go_router, localization, storage, izinler, bildirimler, medya ve 40'tan fazla paket tarifi.
    link: /tr/mobile/flutter/
  - title: Git
    details: Semantic versioning, Conventional Commits ve commit geçmişinden otomatik artan versiyonlar.
    link: /tr/git/
  - title: Genel İlkeler
    details: Guard clause ve early return, ve handbook'un geri kalanının arkasındaki mühendislik ilkeleri.
    link: /tr/general/
---

## LLM ile kullanmak

Her sayfada **Sayfayı kopyala** ve **Markdown olarak indir** butonları var; bir sayfanın adresine `.md` eklemek onu düz Markdown olarak döndürür. [`llms.txt`](/llms.txt) bütün İngilizce dokümanları listeler, [`llms-full.txt`](/llms-full.txt) ise hepsini tek bir dosyada tutar; bir sohbete veya projeye eklemeye hazırdır.
