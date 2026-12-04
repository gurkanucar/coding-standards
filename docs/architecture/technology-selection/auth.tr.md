# Kimlik Doğrulama

[🇬🇧 English](auth.md) | 🇹🇷 Türkçe

Bu doküman, kullanıcı kimlik doğrulamasının nerede yaşadığını anlatır: uygulamanın içinde mi, ayrı bir identity provider'da mı. Küçük projeler JWT access token ve refresh token rotation ile **framework'ün kendi auth'unu** kullanır. SSO, sosyal giriş veya aynı girişi paylaşan birden çok uygulama gerektiren orta ve büyük projeler bir identity provider kullanır: **Logto, Keycloak veya authentik**. Yetkilendirme (kim neyi yapabilir) her iki durumda da uygulamada kalır.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük | Framework'ün kendi auth'u: JWT access token + refresh token rotation | Tek uygulama, tek kullanıcı tablosu; ek bir servis kazandırdığından fazlasını getirir. |
| Orta | Framework'ün kendi auth'u; SSO, sosyal giriş veya çok uygulama gerektiğinde identity provider (Logto, Keycloak veya authentik) | Giriş, ancak birden çok istemci veya giriş yöntemi gerektirdiğinde uygulamadan çıkar. |
| Büyük | Identity provider (Logto, Keycloak veya authentik) | Çok sayıda uygulama ve ekip tek bir merkezi girişe, SSO'ya ve federasyona ihtiyaç duyar. |

## Varsayılan seçim ve nedeni

Tek bir uygulama için framework'ün kendi auth'u daha basittir: kullanıcılar uygulamanın veritabanında durur, çalıştırılacak ikinci bir servis yoktur ve giriş akışı tamamen sizin kontrolünüzdedir. Yapı taşları:

- **Spring Boot:** Spring Security (JWT için resource server desteği).
- **Hono:** hazır JWT middleware'i ve yardımcıları.
- **chi:** `go-chi/jwtauth` gibi bir JWT middleware'i.

Token modeli:

- **Access token:** kısa ömürlü (dakikalar) bir JWT; `Authorization: Bearer ...` ile gönderilir, veritabanına gitmeden doğrulanır.
- **Refresh token:** uzun ömürlü, opak, veritabanında **hash'lenmiş** olarak saklanır. Her kullanımda yeni bir refresh token verilir ve eskisi geçersiz olur (**rotation**). Daha önce kullanılmış bir refresh token tekrar gelirse token ailesinin tamamı iptal edilir (reuse detection), çünkü bu token'ın çalındığı anlamına gelir.
- **Web istemcileri:** refresh token `HttpOnly`, `Secure`, `SameSite` bir cookie'de tutulur, asla `localStorage`'da değil. Mobil istemciler onu platformun güvenli depolamasında tutar.
- **Parolalar:** yavaş ve salt'lı bir algoritmayla (Argon2id veya bcrypt) hash'lenir. Asla şifrelenmez, asla loglanmaz.

SSO, sosyal giriş veya birden çok uygulama ihtiyacı ortaya çıktığında giriş bir identity provider'a taşınır. Uygulamalar bundan sonra kendi token'larını üretmek yerine provider'ın token'larını (OIDC) doğrular.

## Seçenekler

### Framework'ün kendi auth'u (JWT + refresh token rotation)

- **Ne zaman seçilir:** tek uygulama (web ve mobil istemcisi olabilir), e-posta/parola girişi, SSO gereksinimi yok.
- **Yettiğini gösteren sinyaller:** tek bir kullanıcı tabanı var; başka bir uygulama aynı girişe ihtiyaç duymuyor; hiçbir müşteri SAML/OIDC SSO istemiyor.
- **Trade-off'lar:** parola sıfırlama, e-posta doğrulama, hesap kilitleme, girişte rate limit ve ileride 2FA sizin sorumluluğunuzdadır. Her biri küçüktür ama toplamı büyür. Sosyal giriş mümkündür ama her provider ek koddur.
- **Çalıştırma maliyeti:** uygulama ve veritabanının ötesinde yok.

### Logto

- **Ne zaman seçilir:** az kurulumla modern, hazır bir giriş deneyimi, sosyal giriş ve organizasyonlar (multi-tenancy) isteyen müşteriye dönük ürünler (B2C veya B2B SaaS).
- **Sinyaller:** sosyal giriş ve passwordless hızla gerekiyor; SPA, mobil ve backend framework'leri için iyi SDK'lar isteniyor; TypeScript/Node.js tabanlı bir servis tercih ediliyor.
- **Trade-off'lar:** Keycloak'tan daha genç; kurumsal federasyon özellikleri daha az. Hem açık kaynak (self-hosted) hem de hosted cloud servis olarak sunulur.
- **Çalıştırma maliyeti:** hafif. Bir Node.js servisi ve bir PostgreSQL veritabanı; Docker Compose ile kolay çalışır.

### Keycloak

- **Ne zaman seçilir:** kurumsal ortamlar: SAML ve OIDC, LDAP/Active Directory federasyonu, başka provider'lara identity brokering, ince taneli policy'ler, çok sayıda realm ve client.
- **Sinyaller:** müşteriler veya kurum IT'si SAML ya da AD entegrasyonu istiyor; çok sayıda dahili uygulama tek girişi paylaşmalı; proje zaten Java/Spring stack'inde.
- **Trade-off'lar:** üçünün en olgunu ve en kapsamlısıdır, ama aynı zamanda en ağırı ve yapılandırması en karmaşık olanıdır. Giriş sayfalarını özelleştirmek kendi tema sistemini gerektirir. Upgrade'ler planlanmalıdır.
- **Çalıştırma maliyeti:** daha yüksek. Belirgin şekilde daha çok bellek isteyen Java (Quarkus tabanlı) bir servis ve bir veritabanı (PostgreSQL).

### authentik

- **Ne zaman seçilir:** birçok aracın tek girişe ihtiyaç duyduğu self-hosted ortamlar; buna **kendi auth'u olmayan** uygulamalar da dahildir, authentik bunları proxy (forward auth) provider'ı ile korur.
- **Sinyaller:** dahili uygulamalar ve üçüncü parti araçlar (dashboard'lar, admin panelleri) tek SSO arkasında olmalı; eski araçlar için LDAP uyumlu erişim gerekiyor; esnek, görsel olarak tasarlanan giriş akışları işe yarıyor.
- **Trade-off'lar:** çok esnektir ama flow/stage modelini öğrenmek zaman alır. Müşteriye dönük uygulamalara giriş gömmek için Logto'dan daha az hazır SDK vardır; standart OIDC kütüphaneleri çalışır.
- **Çalıştırma maliyeti:** orta. Python tabanlı bir server ve worker ile PostgreSQL; outpost'lar (proxy, LDAP) ek container'lardır.

**Kısaca:** müşteriye dönük ürünler için Logto, kurumsal ve SAML/AD ağırlıklı ortamlar için Keycloak, birçok araç ve kendi auth'u olmayan uygulamalar için self-hosted SSO'da authentik.

## Örnek senaryolar

Bunlar örnek senaryolardır, gerçek projeler değildir.

- **Senaryo:** küçük bir işletme için dahili admin paneli. **Ölçek:** Küçük. **Kısıtlar:** tek uygulama, birkaç kullanıcı, tek sunucu. **Seçim:** JWT + refresh token rotation ile framework'ün kendi auth'u. **Neden:** SSO ihtiyacı yok; bir identity provider sistemin en karmaşık parçası olurdu.
- **Senaryo:** web uygulaması ve Flutter uygulaması olan, müşterilerin "Google ile giriş" istediği bir B2B SaaS. **Ölçek:** Orta. **Kısıtlar:** küçük ekip, müşteri başına organizasyon. **Seçim:** Logto. **Neden:** sosyal giriş, organizasyonlar ve SDK'lar hazır gelir; çalıştırması hafiftir.
- **Senaryo:** kendi Active Directory'si ve SAML ile giriş isteyen şirketlere satılan kurumsal ürün. **Ölçek:** Büyük. **Kısıtlar:** Spring Boot stack'i, çok sayıda client uygulama. **Seçim:** Keycloak. **Neden:** SAML, LDAP/AD federasyonu ve identity brokering temel güçlü yanlarıdır.
- **Senaryo:** birkaç dahili uygulama ve üçüncü parti araçlar (izleme, wiki, admin arayüzleri) çalıştıran bir şirket. **Ölçek:** Orta. **Kısıtlar:** bazı araçların kendi girişi yok. **Seçim:** authentik. **Neden:** her şey için tek SSO; OIDC yapamayan araçları forward auth korur.

## Bir sonraki seviyeye ne zaman geçilir

Şunlardan biri ortaya çıktığında framework'ün kendi auth'undan bir identity provider'a geçilir:

- İkinci bir uygulama (başka bir ürün, admin aracı, partner portalı) aynı hesapları kullanmak zorunda.
- Müşteriler kendi kimlik sistemleriyle SSO (OIDC veya SAML) istiyor.
- Sosyal giriş, passwordless veya 2FA gereksinimleri bir iki provider'ın ötesine geçiyor.
- Güvenlik veya uyumluluk incelemeleri merkezi oturum yönetimi, giriş denetimi ve hesap kilitleme politikaları istiyor.

Geçiş yolu:

1. Provider seçilir ve uygulamanın yanında çalıştırılır (Docker Compose, bkz. [deployment.tr.md](deployment.tr.md)).
2. Kullanıcılar aktarılır. Çoğu provider parola hash'lerini içe alabilir; alamıyorsa bir sonraki girişte taşınır veya parola sıfırlama istenir.
3. Uygulama, provider'ın OIDC token'larını doğrulayacak şekilde değiştirilir (issuer, audience, JWKS ile imza).
4. Uygulamada sabit bir iç kullanıcı ID'si tutulur ve provider'ın subject'ine (`sub`) eşlenir; böylece domain verisi provider'a bağımlı olmaz.
5. Bütün istemciler yeni akışı kullandığında eski giriş endpoint'leri kaldırılır.

## Anti-pattern'ler

- Refresh token olmadan uzun ömürlü (günler, haftalar) access token'lar.
- Düz metin saklanan ya da rotation olmadan tekrar kullanılan refresh token'lar.
- Web uygulamalarında token'ları `localStorage`'da tutmak.
- Framework'ünkini kullanmak yerine kendi parola hash'leme veya JWT imzalama kodunu yazmak.
- Yetkilendirme kurallarını (roller, kiracı bazlı izinler) sadece identity provider'a koyup uygulamada kontrol etmemek.
- E-posta/parola girişli tek bir uygulama için Keycloak çalıştırmak.
- Identity provider'ın kullanıcı ID'sini domain tablolarının primary key'i yapmak.
- Bir identity provider kullanmak yerine kendi SSO veya SAML çözümünü yazmak.
