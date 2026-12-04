# Güvenlik

[🇬🇧 English](README.md) | 🇹🇷 Türkçe

Gerçek projelerin en sık içinde taşıdığı güvenlik açıkları ve kendi stack'imizde (Hono, chi, Spring Boot, React, Flutter, Docker Compose) bunlardan nasıl kaçınılacağı. Her doküman her hatayı açık ve düzeltilmiş bir örnekle gösterir; neden tehlikeli olduğunu ve code review'da ya da testte nasıl yakalanacağını anlatır.

## En çok gözden kaçan 15 hata

1. **Kullanıcının giriş yaptığını kontrol edip kaydın ona ait olduğunu kontrol etmemek** (BOLA/IDOR): `GET /orders/42` başka bir müşterinin siparişini döner. → [API Zafiyetleri](api-vulnerabilities.tr.md)
2. **Çok kiracılı bir sistemde tek bir sorguda unutulan kiracı filtresi.** → [API Zafiyetleri](api-vulnerabilities.tr.md)
3. **İstek gövdesini doğrudan entity'ye bağlamak** (mass assignment): `{"role": "ADMIN"}` kabul edilir. → [API Zafiyetleri](api-vulnerabilities.tr.md)
4. **Tam doğrulanmayan JWT'ler**: algoritma sabitlenmemiş, `exp`/`aud`/`iss` kontrol edilmiyor, secret zayıf ya da koda gömülü. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
5. **Hesabın var olup olmadığını belli eden giriş, kayıt ve şifre sıfırlama akışları**, ve brute-force sınırının olmaması. → [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
6. **SQL'i string birleştirerek kurmak**, özellikle dinamik `ORDER BY` ve kolon adlarında. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
7. **Kullanıcıdan gelen dosya yolları ve yüklemeler**: path traversal, uzantıya göre tip kontrolü, yüklenen dosyaların uygulamadan servis edilmesi. → [Injection ve Girdi İşleme](injection-and-input.tr.md)
8. **Git'e giren secret'lar**, ve secret'ı yenilemek yerine sadece dosyayı silmek. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)
9. **`VITE_*`, `NEXT_PUBLIC_*` veya `--dart-define` değerlerini gizli sanmak**: frontend bundle'ındaki ve uygulama binary'sindeki her şey herkese açıktır. → [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md), [Mobil Güvenlik](mobile-security.tr.md)
10. **İnternete açık debug, yönetim ve API dokümantasyon endpoint'leri**: Actuator `/env` ve `/heapdump` yapılandırmayı ve belleği sızdırır, pprof goroutine ve heap dump'ı verir, Swagger UI bütün endpoint'lerin haritasını çıkarır. → [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
11. **React'te güvenilmeyen HTML veya URL'leri render etmek** (`dangerouslySetInnerHTML`, `javascript:` linkleri), üstelik Content-Security-Policy olmadan. → [Frontend Güvenliği](frontend-security.tr.md)
12. **Sadece arayüzde ya da uygulamada var olan güvenlik**: gizlenen butonlar, istemci tarafında yapılan fiyat veya rol kontrolleri. → [Frontend Güvenliği](frontend-security.tr.md), [Mobil Güvenlik](mobile-security.tr.md)
13. **İnternete açılmış veritabanı, Redis veya RabbitMQ portları**; Docker'ın publish edilen portları `ufw`'yi atlar. → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
14. **Şifrelenmemiş, aynı sunucuda duran ya da hiç geri yükleme testi yapılmamış backup'lar.** → [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
15. **Şifreleri, token'ları ve tam istek gövdelerini loglamak**; güvenlik olayları için audit log ve alarm olmaması. → [Loglama ve İzleme](logging-and-monitoring.tr.md)

## Dokümanlar

1. [API Zafiyetleri](api-vulnerabilities.tr.md)
2. [Kimlik Doğrulama ve Oturum](authentication-and-sessions.tr.md)
3. [Injection ve Girdi İşleme](injection-and-input.tr.md)
4. [Secret'lar ve Yapılandırma](secrets-and-configuration.tr.md)
5. [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md)
6. [Frontend Güvenliği](frontend-security.tr.md)
7. [Mobil Güvenlik](mobile-security.tr.md)
8. [Altyapı ve Deployment](infrastructure-and-deployment.tr.md)
9. [Bağımlılıklar ve Tedarik Zinciri](dependencies-and-supply-chain.tr.md)
10. [Loglama ve İzleme](logging-and-monitoring.tr.md)
11. [Güvenlik Kontrol Listesi](checklist.tr.md): pull request ve release öncesinde tek sayfada gözden geçirilecek liste
