# Secret'lar ve Konfigürasyon

[🇬🇧 English](secrets-and-configuration.md) | 🇹🇷 Türkçe

Bu doküman secret'ların nerede tutulduğunu ve uygulamanın production'da nasıl konfigüre edildiğini anlatır. Gerçek sızıntıların çoğu zekice saldırılardan gelmez. Git'e push edilmiş bir key'den, Docker image'ına kopyalanmış bir `.env`'den, içine private key konmuş "public" bir build değişkeninden ya da hâlâ geliştirme varsayılanlarıyla çalışan bir production sunucusundan gelir. Bu hataları yapmak kolaydır, otomatik tarayıcılarla bulmak da kolaydır ve saldırganlar bunları gerçekten arar.

## Hızlı kontrol listesi

- [ ] Hiçbir secret commit edilmez. Edildiyse silinmekle yetinilmez, **rotate edilir**.
- [ ] `.env` dosyaları `.gitignore` ve `.dockerignore` içindedir; sadece sahte değerli `.env.example` commit edilir.
- [ ] `VITE_*`, `NEXT_PUBLIC_*` veya Flutter `--dart-define` içine secret konmaz. Bu değerler her kullanıcıya gider.
- [ ] Docker image'larında secret yoktur: `ENV`/`ARG` ile secret yok, kopyalanmış `.env` yok. Build secret'ları `--mount=type=secret` ile verilir.
- [ ] Production hataları genel bir mesaj ve `traceId` döner; stack trace, SQL veya exception metni dönmez.
- [ ] Debug ve yönetim endpoint'leri (Actuator, pprof, Swagger UI) internetten auth olmadan erişilemez.
- [ ] CORS açık bir origin listesi kullanır; credential'a izin verilirken isteğin `Origin`'i asla geri yansıtılmaz.
- [ ] Hiçbir serviste varsayılan şifre (`postgres/postgres`, `guest/guest`, `admin/admin`) yoktur, "iç" servislerde bile.
- [ ] Güvenlik header'ları (HSTS, `X-Content-Type-Options`, `frame-ancestors`) set edilir ve kapatılmaz.
- [ ] Konfigürasyon açılışta doğrulanır; zorunlu bir secret eksikse uygulama başlamaz.
- [ ] Uygulamanın kendi secret'ları veritabanından değil vault'tan veya environment'tan gelir; veritabanındaki tenant'a özel secret'lar, veritabanı dışında tutulan bir key ile şifrelenir.

## Git'e commit edilmiş secret'lar

**Hata:** API key, veritabanı şifresi veya JWT signing key'i kaynak koda ya da bir config dosyasına yazılıp push edilir. Sonra biri fark eder ve yeni bir commit'le satırı siler.

**Neden tehlikeli:** Git her versiyonu saklar. Dosyayı silmek sadece son commit'i değiştirir; secret hâlâ geçmiştedir, her clone'da, fork'larda, CI cache'lerinde ve belki public bir mirror'da durur. Botlar public repository'leri push'tan dakikalar sonra key kalıpları için tarar. Sızmış bir JWT signing key'i, herkesin herhangi bir kullanıcı adına geçerli token üretmesini sağlar; sızmış bir cloud key'i ile maliyet çıkarılabilir veya veri okunabilir.

```ts
// ❌ secret in source code; "fixing" it later with another commit does not remove it from history
export const config = {
  jwtSecret: 'my-super-secret-key-2024',
  databaseUrl: 'postgres://app:Pa55w0rd@db.internal:5432/app',
};
```

```ts
// ✅ read from the environment and validate at startup; fail fast if missing
import { z } from 'zod';

const Env = z.object({
  JWT_SECRET: z.string().min(32),
  DATABASE_URL: z.string().url(),
});

export const config = Env.parse(process.env);
```

Bir secret commit edildiyse onu **sızmış** kabul edin: önce rotate edin (yeni key üretin, eskisini iptal edin), sonra isterseniz geçmişi temizleyin. Geçmişi yeniden yazmak (`git filter-repo`) isteğe bağlı bir temizliktir; asıl çözüm rotation'dır.

**Nasıl yakalanır:** `gitleaks` gibi bir secret tarayıcıyı pre-commit hook olarak ve CI'da çalıştırın; ilk kurulumda tüm geçmişi tarayın. Hosting platformunun secret scanning / push protection özelliğini açın. Review'da key, şifre veya credential içeren connection string'e benzeyen her metin merge'ü engeller.

## Commit edilmiş `.env` dosyaları

**Hata:** `.env` "sadece geliştirme kurulumu için" commit edilir ya da `.gitignore` `.env`'i kapsar ama `.env.production` veya `.env.local`'ı kapsamaz.

**Neden tehlikeli:** Geliştirme dosyasına kısa sürede "daha kolay" diye gerçek bir staging veya production değeri girer. Bundan sonra yukarıdaki sorun aynen geçerlidir: dosya geçmişte sonsuza kadar kalır ve repo erişimi olan herkes, dış ekipler ve CI araçları dahil, production credential'larına sahip olur.

```gitignore
# ❌ only the base file is ignored; .env.production and .env.local are committed
.env
```

```gitignore
# ✅ ignore all env files, keep only the example with placeholders
.env
.env.*
!.env.example
```

`.env.example` her değişkeni sahte bir değerle listeler (`JWT_SECRET=change-me`). Gerçek değerler deployment platformunda (Dokploy environment ayarları, CI secret'ları) veya bir secret manager'da durur. React kurulumu için [Environment Konfigürasyonu](../frontend/react/environment-configuration.tr.md) dokümanına bakın.

**Nasıl yakalanır:** `git ls-files | grep -E '(^|/)\.env'` sadece `.env.example` yazdırmalıdır. Önceki bölümdeki secret tarayıcı bunu da yakalar.

## Public build değişkenlerini secret sanmak

**Hata:** Private bir key "environment variable olduğu için gizli" diye `VITE_STRIPE_SECRET_KEY`, `NEXT_PUBLIC_API_SECRET` veya `--dart-define=API_SECRET=...` içine konur.

**Neden tehlikeli:** Bu değişkenler **istemci build'ine gömülür**. Vite, `import.meta.env.VITE_*` ifadesini JavaScript bundle'ında değerin kendisiyle değiştirir; Next.js `NEXT_PUBLIC_*` için aynısını yapar; Flutter `--dart-define` değerleri uygulama binary'sine derlenir. Herkes DevTools'u açıp bundle'ı okuyarak ya da APK/IPA'yı açarak değeri alabilir. Obfuscation bunu yavaşlatır ama engellemez.

```ts
// ❌ the secret key ends up in the JS bundle served to every visitor
const stripe = new Stripe(import.meta.env.VITE_STRIPE_SECRET_KEY);
```

```ts
// ✅ the client only knows public values; secret calls go through your backend
const res = await fetch('/api/payments/intent', {
  method: 'POST',
  body: JSON.stringify({ orderId }),
  headers: { 'Content-Type': 'application/json' },
});
```

Kural: istemci build'indeki (web veya mobil) her şey **public**'tir. Publishable key'ler (Stripe `pk_...`, public bir OAuth client ID, Sentry DSN) sorun değildir; sunucu tarafında yetki veren hiçbir şey ise buraya konmaz. Flutter build flag'leri için [Çalıştırma ve Build](../mobile/flutter/run-and-build.tr.md), mobile özel konular için [Mobil Güvenlik](mobile-security.tr.md) dokümanına bakın.

**Nasıl yakalanır:** Production build'inden sonra çıktıda key kalıplarını arayın: `grep -rE 'sk_live|secret|BEGIN PRIVATE KEY' dist/`. Review'da adında `SECRET`, `PRIVATE` veya `PASSWORD` geçen her `VITE_`/`NEXT_PUBLIC_` değişkeni bir uyarı işaretidir.

## Docker image'larına gömülmüş secret'lar

**Hata:** Secret `ARG`/`ENV` ile verilir, bir `RUN`'da dosyaya yazılıp sonraki `RUN`'da silinir ya da tüm proje (`.env` dahil) `COPY . .` ile kopyalanır.

**Neden tehlikeli:** Her komut bir layer oluşturur ve sonraki bir layer dosyayı silse bile önceki layer saklanır. `ENV` değerleri ve build arg'ları `docker history` ve `docker inspect` ile görünür. Image'ı çekebilen herkes (erişimi zayıf bir registry, sızmış bir image, bir ekip arkadaşının laptop'ı) secret'ı çıkarabilir.

```dockerfile
# ❌ the token is stored in image metadata and in the layer that wrote .npmrc
ARG NPM_TOKEN
ENV NPM_TOKEN=${NPM_TOKEN}
COPY . .
RUN echo "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" > .npmrc && npm ci && rm .npmrc
```

```dockerfile
# ✅ BuildKit secret mount: available only during this RUN, never written to a layer
# syntax=docker/dockerfile:1
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci
COPY src ./src
```

```text
# ✅ .dockerignore
.env
.env.*
.git
```

Build komutu: `docker build --secret id=npmrc,src=$HOME/.npmrc .`. Runtime secret'ları (veritabanı şifresi, JWT key'i) container'a başlatılırken platform tarafından environment değişkeni olarak verilir, image'a gömülmez. Detaylar [Altyapı ve Deployment](infrastructure-and-deployment.tr.md) dokümanında.

**Nasıl yakalanır:** `docker history --no-trunc <image>` çalıştırıp secret arayın. Her Dockerfile'ın yanında `.dockerignore` olduğunu kontrol edin. Image tarayıcıları (örn. Trivy) layer'lardaki secret'ları bulabilir.

## Production'da ayrıntılı hata ve stack trace

**Hata:** Global error handler istemciye `err.message` veya `err.stack` döner ya da framework'ün debug hata sayfası production'da açık kalır.

**Neden tehlikeli:** Stack trace kütüphane adlarını ve versiyonlarını, dosya yollarını, sınıf adlarını ve bazen tablo ve kolon adlarıyla SQL'i gösterir. Veritabanı hataları bir kaydın var olup olmadığını veya hangi constraint'in patladığını ele verebilir. Bu, saldırgana sistemin haritasını verir ve injection denemelerini şekillendirmesine yardım eder.

```ts
// ❌ Hono: internal details sent to the client
app.onError((err, c) => {
  return c.json({ error: err.message, stack: err.stack }, 500);
});
```

```ts
// ✅ log the details server-side, return a generic body with a trace id
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  const traceId = crypto.randomUUID();
  logger.error({ err, traceId, path: c.req.path }, 'unhandled error');
  return c.json({ code: 'INTERNAL_ERROR', message: 'Unexpected error', traceId }, 500);
});
```

Spring Boot'ta production profilinde `server.error.include-stacktrace=never`, `server.error.include-message=never` ve `server.error.include-exception=false` kalmalıdır (bunlar varsayılandır; hata, bunları ortak bir `application.yml`'da açmaktır). Hata body'sinin formatı [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nde tanımlıdır.

**Nasıl yakalanır:** Yakalanmamış bir hata üreten ve cevapta `stack`, `exception` veya SQL metni olmadığını doğrulayan bir test yazın. Review'da cevaba yazılan `err.stack`, `e.getMessage()` ve `err.Error()` ifadelerini arayın.

## Dışarıya açık debug ve yönetim endpoint'leri

**Hata:** Spring Boot Actuator `management.endpoints.web.exposure.include=*` ile açılır, Go `pprof` public router'a bağlanır ya da Swagger UI ve OpenAPI dokümanı production'da auth olmadan sunulur.

**Neden tehlikeli:** Bu endpoint'ler environment değişkenlerini, secret ve token içeren heap dump'ları, iç route'ları ve tüm API şemasını dönebilir; bazıları çalışma zamanı durumunu da değiştirebilir. Saldırgana ya secret'ları doğrudan ya da sistemin net bir haritasını verir.

```properties
# ❌ every Actuator endpoint over HTTP on the public port
management.endpoints.web.exposure.include=*
```

```properties
# ✅ only health/info, on a separate port that is not published
management.endpoints.web.exposure.include=health,info
management.server.port=8081
```

Actuator, pprof, Swagger UI/OpenAPI, heap ve thread dump detayları [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md) dokümanındadır.

**Nasıl yakalanır:** Ağın dışından production'a `/actuator/env`, `/debug/pprof/` ve `/swagger-ui.html` istekleri atın; hepsi 404 veya 401 dönmelidir.

## Gevşek CORS

**Hata:** Tarayıcı `Access-Control-Allow-Origin: *` ile credential'ı birlikte reddeder; geliştirici bunu, credential'a hâlâ izin verirken isteğin gönderdiği `Origin`'i aynen geri yansıtarak "düzeltir".

**Neden tehlikeli:** Credential'la birlikte origin'i yansıtmak, **herhangi bir** sitenin kullanıcının cookie'leriyle yetkili istek atıp cevapları okuyabilmesi demektir. Session'ı açıkken kötü niyetli bir sayfayı ziyaret eden kullanıcının profili, siparişleri veya token'ları sessizce okunabilir. Credential olmadan `*`, gerçekten public ve salt okunur veri için sorun değildir; same-origin policy'yi kıran şey credential'la birleşimidir.

```ts
// ❌ Hono: reflects any origin and allows cookies
app.use('/api/*', cors({ origin: (origin) => origin, credentials: true }));
```

```ts
// ✅ explicit allowlist from configuration
app.use('/api/*', cors({
  origin: ['https://app.example.com', 'https://admin.example.com'],
  credentials: true,
  allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
}));
```

Aynı tuzak Spring'de de var: `allowedOrigins("*")` ile `allowCredentials(true)` açılışta hata fırlatır; `allowedOriginPatterns("*")`'a geçmek hatayı susturur ama her origin'e izin verir. Birebir origin listesi kullanın. `origin.endsWith('example.com')` gibi saf kontrollerden de kaçının; `evil-example.com` bunu geçer.

**Nasıl yakalanır:** `Origin: https://attacker.test` ile bir istek atın ve cevapta bu origin için `Access-Control-Allow-Origin` olmadığını kontrol edin. Review'da isteğin origin'inden veya wildcard kalıbından üretilen her CORS ayarı gerekçe ister.

## Varsayılan credential'lar

**Hata:** Servisler hızlı başlangıç rehberindeki credential'larla çalışır: PostgreSQL `postgres/postgres`, RabbitMQ `guest/guest`, Keycloak veya Grafana `admin/admin` ya da şifresi bilinen, seed ile oluşturulmuş bir uygulama admin'i.

**Neden tehlikeli:** Varsayılan credential'lar herkesçe bilinir ve otomatik tarayıcıların ilk denediği şeydir. "Sadece iç ağda" ifadesi, `docker-compose.yml`'da bir port publish edildiği veya bir firewall kuralı değiştiği anda doğru olmaktan çıkar. Bir identity sunucusundaki bilinen tek bir admin şifresi, ona güvenen her uygulamanın kontrolünü verir.

```yaml
# ❌ default password, port published to the internet
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
```

```yaml
# ✅ password required from the environment, port not published
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}
    expose:
      - "5432"
```

`${VAR:?message}` biçimi, değişken set edilmemişse Compose'un hata vermesini sağlar; böylece unutulan bir değer varsayılana düşemez. Her ortam için uzun, rastgele şifreler üretin; seed ile oluşturulan admin hesaplarında şifre değişikliğini zorunlu kılın.

**Nasıl yakalanır:** Login'i olan her servisin (veritabanı, broker, IdP, dashboard'lar) listelendiği bir deploy kontrol listesi tutun ve her birinin benzersiz, üretilmiş bir şifresi olduğunu doğrulayın. VPS'i dışarıdan açık portlar için tarayın (`nmap`).

## Eksik güvenlik header'ları

**Hata:** API veya statik site hiç güvenlik header'ı göndermez ya da framework'ün varsayılanları "bir şey bozuldu" diye kapatılır.

**Neden tehlikeli:** HSTS yoksa, düşmanca bir ağdaki kullanıcı ilk ziyarette düz HTTP'ye düşürülebilir. `X-Content-Type-Options: nosniff` yoksa tarayıcı yüklenmiş bir dosyayı script olarak yorumlayabilir. `frame-ancestors` (veya `X-Frame-Options`) yoksa uygulama clickjacking için bir frame'e gömülebilir.

```java
// ❌ Spring Security: all default headers removed
http.headers(headers -> headers.disable());
```

```java
// ✅ keep the defaults (nosniff, frame options, HSTS on HTTPS) and add a CSP frame-ancestors rule
http.headers(headers -> headers
    .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000))
    .contentSecurityPolicy(csp -> csp.policyDirectives("frame-ancestors 'none'")));
```

Hono'da hazır `secureHeaders()` middleware'ini kullanın (`import { secureHeaders } from 'hono/secure-headers'`). Content-Security-Policy gibi tarayıcıya yönelik header'lar ve bunların bir React SPA için nginx'te nasıl set edileceği için [Frontend Güvenliği](frontend-security.tr.md) ve [Docker ve Nginx Deployment](../frontend/react/docker-nginx-deployment.tr.md) dokümanlarına bakın.

**Nasıl yakalanır:** Deploy sonrası kontrolde `curl -sI https://app.example.com` çalıştırıp beklenen header'ları doğrulayın. Online header tarayıcıları hızlı bir genel bakış verir.

## Veritabanında düz metin olarak saklanan secret'lar

**Hata:** API key'leri, SMTP şifreleri, webhook secret'ları veya tenant'a özel entegrasyon bilgileri, "veritabanı zaten korunuyor" diye bir ayarlar tablosunda düz metin olarak tutulur. Bazen uygulamanın kendi başlangıç secret'ları da oraya düşer.

**Neden tehlikeli:** Veritabanları sanıldığından çok daha fazla kopyalanır: backup'lar, debug için alınan dump'lar, read replica'lar, BI araçları, staging'e yapılan geri yüklemeler. Her kopya başka sistemlere ait çalışan kimlik bilgilerini taşır; tek bir SQL injection veya sızan bir backup, ödeme sağlayıcısının, mail hesabının ve entegre edilen her müşteri sisteminin ele geçirilmesine dönüşür.

```sql
-- ❌ third-party credentials as plain text in a settings table
CREATE TABLE integrations (
  tenant_id  uuid PRIMARY KEY,
  smtp_user  text,
  smtp_pass  text,       -- readable by anyone who can read a backup or run a query
  api_key    text
);
```

```java
// ✅ the app's own secrets come from a vault or the environment;
// per-tenant secrets that must live in the DB are encrypted with a key that is NOT in the DB
@Converter
public class EncryptedStringConverter implements AttributeConverter<String, String> {
    private final Aead aead; // key loaded from the vault/KMS at startup, never stored in the database

    public EncryptedStringConverter(Aead aead) { this.aead = aead; }

    @Override
    public String convertToDatabaseColumn(String plain) {
        if (plain == null) return null;
        return Base64.getEncoder().encodeToString(aead.encrypt(plain.getBytes(UTF_8), new byte[0]));
    }

    @Override
    public String convertToEntityAttribute(String stored) {
        if (stored == null) return null;
        return new String(aead.decrypt(Base64.getDecoder().decode(stored), new byte[0]), UTF_8);
    }
}
```

- Uygulamanın kendi secret'ları (veritabanı şifresi, JWT key'i, sağlayıcı key'leri) açılışta bir secret store'dan gelir (HashiCorp Vault, AWS Secrets Manager veya küçük projelerde Dokploy'un environment ayarları). Veritabanında da repository'de de durmazlar.
- Gizli olmayan runtime ayarları (feature flag'ler, eşikler, limitler) veritabanında durabilir ve deploy olmadan değiştirilebilir. Başlangıç konfigürasyonu (veritabanına nasıl ulaşılacağı) duramaz.
- Tenant başına saklanması gereken secret'lar, veritabanının dışında (vault veya KMS) tutulan bir key ile şifrelenir; böylece tek başına bir veritabanı kopyası işe yaramaz. Java örneği Google Tink'in `Aead`'ini kullanır; veritabanı dışından gelen bir key ile yapılan her authenticated encryption (AES-GCM) aynı şekilde çalışır.
- Kendi kullanıcılarınızın şifreleri asla şifrelenmez, hash'lenir; bkz. [authentication-and-sessions](authentication-and-sessions.tr.md).

**Nasıl yakalanır:** Şemada `*password*`, `*secret*`, `*token*`, `*api_key*` adlı kolonları arayın ve her birinin hash ya da şifreli metin olduğunu kontrol edin. Bir backup'ı test ortamına geri yükleyip neyin okunabildiğine bakın.

## Kaynaklar

- [OWASP Top 10 A05:2021 – Security Misconfiguration](https://owasp.org/Top10/A05_2021-Security_Misconfiguration/)
- [OWASP API Security Top 10 2023 – API8: Security Misconfiguration](https://owasp.org/API-Security/editions/2023/en/0xa8-security-misconfiguration/)
- [OWASP Secrets Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [OWASP Error Handling Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Error_Handling_Cheat_Sheet.html)
- [OWASP HTTP Headers Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)
- [GitHub Docs – Removing sensitive data from a repository](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)
- [Docker Docs – Build secrets](https://docs.docker.com/build/building/secrets/)
- [Vite – Env Variables and Modes](https://vite.dev/guide/env-and-mode)
- [MDN – Cross-Origin Resource Sharing (CORS)](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS)
- [Hono – CORS middleware](https://hono.dev/docs/middleware/builtin/cors)
- [Hono – Secure Headers middleware](https://hono.dev/docs/middleware/builtin/secure-headers)
- [gitleaks](https://github.com/gitleaks/gitleaks)
- [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)
