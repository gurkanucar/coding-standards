# Güvenlik Kontrol Listesi

[🇬🇧 English](checklist.md) | 🇹🇷 Türkçe

Bir pull request'i merge etmeden ve release'ten önce gözden geçirilecek tek sayfa. Her madde onu anlatan dokümana link verir; ayrıntılar, açık ve düzeltilmiş örnekler oradadır.

## Pull request

### Yetkilendirme ve veri erişimi

- [ ] ID alan her endpoint, sadece kullanıcının giriş yaptığını değil, kaydın ona (veya kiracısına) ait olduğunu da kontrol ediyor. → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] Çok kiracılı sistemde her sorgu kiracıya göre filtreleniyor; tercihen tek bir yerde zorunlu tutuluyor (repository katmanı veya row-level security). → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] İstek gövdeleri ayrı DTO'lara bağlanıyor; `role`, `tenantId`, `price` veya `status` gibi alanlar istemci tarafından set edilemiyor. → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] Cevaplar response DTO'larından geçiyor; hiçbir entity olduğu gibi serialize edilmiyor. → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] Admin ve role özel endpoint'ler varsayılan olarak reddediliyor, açıkça izin veriliyor. → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] Butonu gizlemek tek koruma değil: aynı kuralı sunucu da uyguluyor. → [Frontend Güvenliği](frontend-security.tr.md), [Mobil Güvenlik](mobile-security.tr.md)

### Girdi

- [ ] Gövde, query, path ve header'daki her alan sunucuda sınırlarıyla doğrulanıyor. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
- [ ] SQL parametre kullanıyor; dinamik `ORDER BY` ve kolon adları bir allow-list'ten geliyor. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
- [ ] Kullanıcıdan gelen dosya adları ve yolları dosya sistemine doğrudan ulaşmıyor; yüklemeler içeriğe göre kontrol ediliyor, boyutu sınırlı ve uygulamanın kendi origin'inden servis edilmiyor. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
- [ ] Kullanıcı girdisinden shell komutu kurulmuyor. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
- [ ] Kullanıcının verdiği URL'lere giden istekler kısıtlanıyor (SSRF). → [API Zafiyetleri](api-vulnerabilities.tr.md)
- [ ] Listelerin, yüklemelerin, toplu işlem boyutlarının ve pahalı işlemlerin üst sınırı ve rate limit'i var. → [API Zafiyetleri](api-vulnerabilities.tr.md)

### Kimlik doğrulama

- [ ] JWT'ler tam doğrulanıyor: sabitlenmiş algoritma, imza, `exp`, `aud`, `iss`. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
- [ ] Şifreler Argon2id veya bcrypt ile hash'leniyor. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
- [ ] Giriş, kayıt ve şifre sıfırlama, hesap olsa da olmasa da aynı cevabı veriyor; brute-force sınırlı. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
- [ ] Sıfırlama ve davet token'ları rastgele, tek kullanımlık ve süreli. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
- [ ] JWT payload'ında gizli veya kişisel veri yok: token imzalı ama şifreli değil. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)

### Frontend ve mobil

- [ ] Güvenilmeyen HTML sanitize edilmeden `dangerouslySetInnerHTML`'e verilmiyor; kullanıcıdan gelen URL'ler `href`'e konmadan önce kontrol ediliyor. → [Frontend Güvenliği](frontend-security.tr.md)
- [ ] Yönlendirme hedefleri (`returnUrl`) uygulamanın kendi yollarıyla sınırlı. → [Frontend Güvenliği](frontend-security.tr.md)
- [ ] `VITE_*`, `NEXT_PUBLIC_*`, `--dart-define` veya uygulama asset'lerinde secret yok. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md), [Mobil Güvenlik](mobile-security.tr.md)
- [ ] Mobilde token'lar SharedPreferences'ta değil secure storage'da; deep link parametreleri doğrulanıyor. → [Mobil Güvenlik](mobile-security.tr.md)

### Secret'lar, bağımlılıklar ve loglar

- [ ] Diff'te secret, `.env` dosyası veya kimlik bilgisi yok. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)
- [ ] Yeni bağımlılıklar bilinen ve bakımı yapılan paketler; lockfile commit edilmiş; install script'leri bilinçli olarak onaylanmış. → [Bağımlılıklar ve Tedarik Zinciri](dependencies-and-supply-chain.tr.md)
- [ ] Loglarda şifre, token, tam istek gövdesi veya gereksiz kişisel veri yok; güvenlikle ilgili işlemler audit log'a yazılıyor. → [Loglama ve İzleme](logging-and-monitoring.tr.md)

## Release

### Production yapılandırması

- [ ] Hata cevaplarında stack trace, SQL veya iç sınıf adları yok. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)
- [ ] Sadece `health` (ve zararsız bir `info`) dışarıya açık; Actuator, pprof ve diğer yönetim endpoint'leri iç bir port'ta veya kimlik doğrulama arkasında. → [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
- [ ] Swagger UI ve OpenAPI spec'i production'da kapalı, kimlik doğrulama arkasında ya da sadece public API'yi içeriyor. → [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
- [ ] Dışarıdan endpoint kontrolü geçiyor: bilinen debug, doküman ve dosya yolları (`/actuator/env`, `/debug/pprof`, `/swagger-ui`, `/.git/config`, `/.env`) 401, 403 veya 404 dönüyor. → [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
- [ ] CORS sadece listelenen origin'lere izin veriyor; güvenlik header'ları (HSTS, `X-Content-Type-Options`, CSP, `frame-ancestors`) ayarlı. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md), [Frontend Güvenliği](frontend-security.tr.md)
- [ ] Source map'ler herkese açık servis edilmiyor; production'da dev server çalışmıyor. → [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
- [ ] Hiçbir yerde varsayılan kimlik bilgisi yok (veritabanı, broker, yönetim panelleri). → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)
- [ ] Uygulamanın secret'ları veritabanından değil vault'tan veya environment'tan geliyor; kiracı başına saklanan secret'lar şifreli. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)

### Sunucu ve container'lar

- [ ] Veritabanı, Redis ve broker portları internete açılmamış (sadece `127.0.0.1`'e veya iç Docker network'lerine bağlı). → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] Yönetim panelleri (Dokploy, RabbitMQ management, pgAdmin, Grafana) IP, VPN veya güçlü kimlik doğrulama ile kısıtlı. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] SSH sadece key kabul ediyor; root girişi kapalı; işletim sistemi güvenlik güncellemeleri otomatik. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] Container'lar root olmayan bir kullanıcıyla çalışıyor, privileged değil, Docker socket'ini mount etmiyor ve kaynak sınırları var. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] TLS geçerli ve HTTP, HTTPS'e yönleniyor. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] Uygulama veritabanına en az yetkiye sahip bir kullanıcıyla bağlanıyor; migration'lar ayrı bir rol kullanıyor. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] CDN veya proxy arkasında origin sunucu sadece proxy'den gelen trafiği kabul ediyor. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
- [ ] Backup'lar şifreli, sunucunun dışında saklanıyor ve geri yükleme test edilmiş. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)

### Tedarik zinciri ve izleme

- [ ] CI lockfile'dan kuruyor; GitHub Actions sabitlenmiş ve token en az yetkiye sahip. → [Bağımlılıklar ve Tedarik Zinciri](dependencies-and-supply-chain.tr.md)
- [ ] Bağımlılıklardaki ve base image'lardaki bilinen açıklar gözden geçirilmiş. → [Bağımlılıklar ve Tedarik Zinciri](dependencies-and-supply-chain.tr.md)
- [ ] Başarısız giriş artışları, rate limit aşımları ve 5xx artışları için alarm var; hata izleme aracı hassas veriyi temizliyor. → [Loglama ve İzleme](logging-and-monitoring.tr.md)
