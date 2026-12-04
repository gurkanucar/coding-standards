# Loglama ve İzleme

[🇬🇧 English](logging-and-monitoring.md) | 🇹🇷 Türkçe

Loglar ve izleme, bir saldırıyı fark etmenin ve sonrasında ne olduğunu yeniden kurmanın yoludur. Aynı zamanda pek çok kişinin ve aracın okuyabildiği bir veri deposudur. Çoğu proje iki şeyden birini yanlış yapar: ya fazla loglar (şifreler, token'lar, kişisel veriler) ya da yanlış şeyleri loglar (audit kaydı yok, alarm yok, bir isteği servisler arasında takip etmenin yolu yok). Bu doküman, Docker Compose ile deploy edilen Hono, chi ve Spring Boot servislerinde en sık gördüğümüz hataları ve bunların nasıl düzeltileceğini anlatır.

## Hızlı kontrol listesi

- [ ] Şifreler, token'lar, cookie'ler, API key'leri ve request/response body'lerinin tamamı asla loglanmaz; logger'da redaction konfigüre edilir.
- [ ] Kişisel veri sadece gerektiğinde ve değeri yerine ID'si ile loglanır.
- [ ] Loglar yapısaldır (JSON); kullanıcı girdisi mesaj metninin parçası değil, ayrı bir alandır.
- [ ] Güvenlik açısından önemli işlemler (login, logout, şifre ve rol değişikliği, export, admin işlemleri) bir audit kaydı yazar.
- [ ] Her isteğin bir request id'si vardır; cevaplarda döner ve her log satırında ve hata raporunda yer alır.
- [ ] Hata izleme aracında (Sentry vb.) PII kapalıdır ve header, cookie ve body için temizleme hook'u vardır.
- [ ] Auth hatası artışları, rate limit aşımları ve 5xx artışları için alarm vardır ve bunları biri alır.
- [ ] Loglar sunucudan dışarı gönderilir, tanımlı bir süre saklanır ve erişimi kısıtlıdır.
- [ ] Health endpoint'leri sadece durum döner; teşhis endpoint'leri dışarıya kapalıdır.

## 1. Şifreleri, token'ları ve request body'lerin tamamını loglamak

**Hata:** Request body, tüm header'lar veya kullanıcı nesnesinin tamamı "debug için" loglanıyor; böylece şifreler, `Authorization` header'ları, refresh token'lar, cookie'ler ve API key'leri log dosyalarına düşüyor.

**Neden tehlikeli:** Loglar pek çok yere kopyalanır (log platformu, yedekler, destek kayıtları, laptop'lar) ve veritabanından çok daha fazla kişi tarafından okunur. Onları okuyabilen herkes bir token'ı tekrar kullanabilir veya şifreyle giriş yapabilir. Logdaki bir session token'ı, session'ın kendisi kadar değerlidir.

```ts
// ❌ Hono: dumps the login body (password) and every header (Authorization, Cookie)
app.post('/auth/login', async (c) => {
  const body = await c.req.json();
  logger.info({ body, headers: c.req.header() }, 'login attempt');
  // ...
});
```

```ts
// ✅ pino with redaction as a safety net, and only the fields you need
import pino from 'pino';

export const logger = pino({
  redact: {
    paths: [
      'password', '*.password', 'token', '*.token', 'refreshToken', '*.refreshToken',
      'req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]',
    ],
    censor: '[REDACTED]',
  },
});

app.post('/auth/login', async (c) => {
  const { email } = await c.req.json<{ email: string; password: string }>();
  logger.info({ requestId: c.get('requestId'), emailDomain: email.split('@')[1] }, 'login attempt');
  // ...
});
```

Go'da secret tiplerine bir `LogValue` metodu verilir; böylece `slog` onları asla yazdıramaz:

```go
// ✅ slog.LogValuer: the value is redacted wherever it is logged
type Secret string

func (Secret) LogValue() slog.Value { return slog.StringValue("[REDACTED]") }
```

Spring Boot'ta `CommonsRequestLoggingFilter`, production'da `setIncludePayload(true)` veya `setIncludeHeaders(true)` ile açılmaz. Token'lar URL'lere de konmaz: query string'ler nginx, proxy'ler ve framework tarafından access log'lara yazılır.

**Nasıl yakalanır:** `body`, `req`, `headers`, `user` veya `token` alan logger çağrıları grep'lenir. Testte login yapılır ve yakalanan log çıktısında test şifresi ve üretilen token aranır; ikisinden biri görünürse test fail olur.

## 2. Gerekmeyen kişisel verileri loglamak

**Hata:** E-posta adresleri, telefon numaraları, TC kimlik numaraları, adresler veya ad soyad, debug sırasında işe yaradığı için her istekte loglanıyor.

**Neden tehlikeli:** Loglar; erişim kontrolü, silme mekanizması olmayan ve uzun süre saklanan, yönetilmeyen bir kişisel veri kopyasına dönüşür. Sızan bir log arşivi bir veri ihlalidir ve GDPR / KVKK kapsamına girer. Veri log dosyalarına dağılmışsa "silme hakkı" talepleri yerine getirilemez.

```java
// ❌ Spring: the full customer (name, email, phone, address) on every update
log.info("Customer updated: {}", customer);
```

```java
// ✅ log the identifier and what changed, not the personal data
log.info("Customer updated customerId={} fields={}", customer.getId(), changedFieldNames);
```

Kişisel veri tutan entity ve DTO'larda `toString()` güvenli hale getirilir (bu alanlar hariç tutulur veya loglama için ayrı bir görünüm kullanılır); çünkü framework'ler ve exception mesajları onu örtük olarak çağırır.

**Nasıl yakalanır:** Entity'lerdeki `toString()` / Lombok `@ToString` kullanımları incelenir. Ekipte hangi alanların kişisel veri olduğu tanımlanır ve bu alanlar logger'ın redaction listesine eklenir.

## 3. Log injection'a açık yapısal olmayan loglar

**Hata:** Kullanıcının kontrol ettiği değerler düz metin log mesajlarına string olarak ekleniyor.

**Neden tehlikeli:** Satır sonu içeren bir değer sahte bir log satırı ekleyebilir ("login succeeded for admin"), bir saldırıyı gizleyebilir veya log platformunun parser'ını bozabilir. Kontrol karakterleri terminale veya log görüntüleyiciye de saldırabilir. Düz metinde arama yapmak ve alarm kurmak da zordur.

```go
// ❌ text log with user input inside the message: a "\n" creates a forged line
log.Printf("login failed for user %s", username)
```

```go
// ✅ JSON handler: values are fields and are escaped
logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
logger.Warn("login failed", slog.String("username", username), slog.String("ip", ip))
```

```java
// ❌ concatenation into the message
log.warn("Login failed for " + username);
```

```properties
# ✅ Spring Boot 3.4+: built-in structured (JSON) console logs
logging.structured.format.console=ecs
```

```java
// ✅ and the value passed as a parameter, not concatenated
log.warn("Login failed username={}", username);
```

**Nasıl yakalanır:** Log çağrıları içindeki string birleştirme veya `fmt.Sprintf` kullanımı için lint kuralı konur. Her serviste production log formatı JSON'dır; log platformunda düz metin bir satır görmek bir bug'dır.

## 4. Güvenlik açısından önemli işlemler için audit log olmaması

**Hata:** Başarılı ve başarısız login'ler, şifre sıfırlamalar, rol değişiklikleri, veri export'ları ve admin işlemleri kaydedilmiyor ya da sadece birkaç gün içinde rotate edilip silinen yapısal olmayan debug satırları olarak görünüyor.

**Neden tehlikeli:** Bir olaydan (incident) sonra temel sorular cevaplanamaz: kim yaptı, ne zaman, nereden ve neye. Bir içeriden kişi veya çalınmış bir admin hesabı tüm müşterileri export edebilir ya da kendine rol verebilir ve bunu hiçbir şey göstermez.

```ts
// ❌ role change with no trace
await db.update(users).set({ role: 'ADMIN' }).where(eq(users.id, targetId));
```

```ts
// ✅ the audit event is written in the same transaction as the change
await db.transaction(async (tx) => {
  await tx.update(users).set({ role: 'ADMIN' }).where(eq(users.id, targetId));
  await tx.insert(auditLog).values({
    actorId: c.get('userId'),
    action: 'USER_ROLE_CHANGED',
    targetType: 'user',
    targetId,
    metadata: { from: oldRole, to: 'ADMIN' },
    ip: c.req.header('x-forwarded-for') ?? null, // trust only if set by your own proxy
    requestId: c.get('requestId'),
    occurredAt: new Date(),
  });
});
```

Asgari event'ler: başarılı ve başarısız login, logout, şifre değişikliği ve sıfırlama, MFA değişiklikleri, rol ve yetki değişiklikleri, kullanıcı oluşturma ve pasifleştirme, veri export'ları, admin işlemleri ve destek ekibinin başka tenant'ların verisine erişimi. Kim, ne, hedef, ne zaman, nereden (IP, user agent) ve request id saklanır; secret'lar asla saklanmaz. Uygulamanın veritabanı rolü audit tablosuna sadece `INSERT` yapabilir, `UPDATE` veya `DELETE` yapamaz. Keycloak, Logto veya authentik kullanıyorsanız login event'leri için onların kendi event log'ları açılır; uygulamanın audit log'u iş işlemleri için kullanılır ([Authentication ve Session](authentication-and-sessions.tr.md) dokümanına bakın).

**Nasıl yakalanır:** Entegrasyon testleri, her hassas endpoint'in beklenen audit kaydını yazdığını doğrular. Yeni admin veya export endpoint'leri review'da audit çağrısı açısından kontrol edilir.

## 5. Request id ve trace id olmaması

**Hata:** Log satırlarında ve hata raporlarında request id yok; bu yüzden kullanıcının bildirdiği hata loglarla eşleştirilemiyor veya bir istek API'den mesaj consumer'ına kadar takip edilemiyor.

**Neden tehlikeli:** Bir olay sırasında hangi satırların birbirine ait olduğunu tahmin etmeye çalışırken inceleme süresi kaybedilir. Birden fazla servise (API, RabbitMQ/Kafka consumer'ı, worker) yayılan saldırı kalıpları görünmez kalır.

```mermaid
flowchart LR
    C["İstemci"] --> A["API<br/>requestId middleware"]
    A -- "id mesaj header'larında" --> Q["Queue"]
    Q --> W["Consumer"]
    A -- "requestId'li log satırları" --> L["Log platformu"]
    W -- "aynı id'li log satırları" --> L
    A -- "5xx body: traceId" --> C
    C -. "traceId'yi bildirir" .-> L
```

```go
// ✅ chi: generate a request id and put it on every log line
r := chi.NewRouter()
r.Use(middleware.RequestID)
r.Use(func(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		id := middleware.GetReqID(req.Context())
		w.Header().Set("X-Request-Id", id)
		l := slog.Default().With(slog.String("requestId", id))
		next.ServeHTTP(w, req.WithContext(withLogger(req.Context(), l))) // withLogger: your context helper
	})
})
```

```ts
// ✅ Hono: built-in requestId middleware; return it in error responses as traceId
import { requestId } from 'hono/request-id';

app.use('*', requestId());
app.onError((err, c) => {
  logger.error({ err, requestId: c.get('requestId') }, 'unhandled error');
  return c.json({ code: 'INTERNAL_ERROR', traceId: c.get('requestId') }, 500);
});
```

ID, queue consumer'larına mesaj header'larında taşınır. Birden fazla servis varsa özel bir ID yerine OpenTelemetry ve W3C `traceparent` header'ı kullanılır. İstemciden gelen `X-Request-Id` kabul ediliyorsa loglanmadan önce uzunluğu ve karakterleri doğrulanır. Hata cevapları sadece bu ID'yi döner, iç detayları asla dönmez ([REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'ne bakın).

**Nasıl yakalanır:** Her 5xx response body'sinde bir `traceId` vardır ve log platformunda bu ID ile arama yapıldığında ilgili satırlar gelir.

## 6. Hata izleme araçlarının hassas veri toplaması

**Hata:** Sentry (veya benzer bir araç) varsayılan ya da "her şeyi gönder" ayarlarıyla başlatılıyor; böylece request body'lerini, cookie'leri, header'ları, kullanıcı IP'lerini ve session replay açıksa ekran içeriğini topluyor.

**Neden tehlikeli:** Hata takip aracı, token'ların ve kişisel verilerin üçüncü taraftaki bir kopyasına dönüşür; çoğu zaman production'dan daha geniş bir erişimle. Frontend replay, kullanıcıların formlara yazdıklarını kaydedebilir.

```ts
// ❌ sends cookies, headers, IPs and user data with every event
Sentry.init({ dsn, sendDefaultPii: true });
```

```ts
// ✅ PII off, scrub what is left, mask replays
Sentry.init({
  dsn,
  sendDefaultPii: false,
  beforeSend(event) {
    if (event.request) {
      delete event.request.cookies;
      delete event.request.data;
      if (event.request.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
      }
    }
    return event;
  },
  integrations: [Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true })],
});
```

Sentry proje ayarlarında sunucu tarafı veri temizleme (data scrubbing) de açılır ve breadcrumb'ların ne topladığı kontrol edilir (console log'ları ve istek URL'leri token içerebilir). Aynısı Flutter (`sentry_flutter`) ve Java SDK'ları için de geçerlidir.

**Nasıl yakalanır:** Canlıya çıkmadan önce, login olmuş bir session'dan test hatası tetiklenir ve yakalanan event header, cookie ve body içeriği açısından incelenir.

## 7. Auth hataları, rate limit aşımları ve 5xx artışları için alarm olmaması

**Hata:** Loglar toplanıyor ama kimse onları izlemiyor; sorunlar bir müşteri şikâyet ettiğinde fark ediliyor.

**Neden tehlikeli:** Credential stuffing, brute force denemeleri, scraping ve hatalı bir deployment, görünür bir zarar vermeden çok önce metriklerde ortaya çıkar. Alarm yoksa bir saldırı günlerce sürebilir.

```yaml
# ✅ Prometheus alert rules (metric names depend on your instrumentation)
groups:
  - name: security
    rules:
      - alert: LoginFailureSpike
        expr: sum(rate(auth_login_failures_total[5m])) > 5
        for: 10m
        labels: { severity: warning }
      - alert: RateLimitHits
        expr: sum(rate(http_requests_total{status="429"}[5m])) > 2
        for: 10m
        labels: { severity: warning }
      - alert: High5xxRate
        expr: |
          sum(rate(http_requests_total{status=~"5.."}[5m]))
            / sum(rate(http_requests_total[5m])) > 0.05
        for: 5m
        labels: { severity: critical }
```

Eşik değerleri normal trafiğe göre belirlenir ve alarmlar gerçekten birinin okuduğu bir kanala route edilir. Diğer faydalı alarmlar: tek bir hesaba veya tek bir IP'den çok sayıda başarısız login, admin rolü verilmesi, bulk export'lar, audit log yazımının hata vermesi.

**Nasıl yakalanır:** Her alarmın bir sahibi vardır ve test sırasında en az bir kez tetiklenmiştir. Alarm gürültüsü ayda bir gözden geçirilir; her zaman yok sayılan bir alarm, hiç alarm olmamasıyla aynıdır.

## 8. Logların merkezi toplanmaması veya saklanmaması

**Hata:** Loglar sadece VPS'teki container'da (`docker logs`), varsayılan `json-file` driver'ı ile ve rotation olmadan duruyor.

**Neden tehlikeli:** Container yeniden oluşturulduğunda veya sunucu kaybedildiğinde loglar kaybolur; sunucuya erişen bir saldırgan da onları silebilir. Rotation olmazsa loglar diski doldurur ve sunucuyu çökertir.

```yaml
# ❌ compose.yaml: defaults; unbounded local logs that die with the container
services:
  api:
    image: registry.example.com/api:1.4.0
```

```yaml
# ✅ bounded local logs; ship them to a central store (Loki, ELK, a hosted service)
services:
  api:
    image: registry.example.com/api:1.4.0
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "5"
```

Logları sunucunun dışına göndermek için bir shipper (Promtail/Grafana Alloy, Vector veya Fluent Bit) çalıştırılır. Saklama süresi tanımlanır: örneğin uygulama logları 30 gün, audit logları en az bir yıl; yasal gereksinimler ne diyorsa. Logları kimin okuyabileceği ve kimin silebileceği kısıtlanır. [Altyapı ve Deployment](infrastructure-and-deployment.tr.md) dokümanına bakın.

**Nasıl yakalanır:** Bir container yeniden oluşturulduktan sonra son bir saatin logları merkezi olarak hâlâ aranabilir. Saklama politikası yazılı olarak bulunur.

## 9. İç detayları sızdıran health endpoint'leri

**Hata:** Herkese açık health check ham hata metnini, versiyonları, hostname'leri veya bağlantı detaylarını dönüyor ve Spring Actuator health detaylarını herkese gösteriyor.

**Neden tehlikeli:** Driver hatasını yazdıran bir health check, veritabanı host'unu, kullanıcısını ve versiyonunu ortaya çıkarabilir; detaylı bileşen çıktısı saldırgana tam olarak hangi versiyonları araştıracağını söyler. Health check'ler load balancer'lar ve uptime araçları tarafından sürekli çağrılır; döndükleri her şey geniş çapta kopyalanır.

```go
// ❌ Go: error text from the database driver in a public health check
if err := db.Ping(ctx); err != nil {
	w.WriteHeader(http.StatusServiceUnavailable)
	w.Write([]byte(err.Error()))
	return
}
```

```go
// ✅ public status only; details go to the log
if err := db.Ping(ctx); err != nil {
	slog.Error("health check failed", slog.Any("err", err))
	w.WriteHeader(http.StatusServiceUnavailable)
	return
}
w.WriteHeader(http.StatusOK)
```

```properties
# ✅ Spring Boot: health details only for authorized users
management.endpoint.health.show-details=when-authorized
```

Actuator, `pprof`, Swagger UI ve diğer yönetim endpoint'leri [Dışarıya Açık Debug ve Yönetim Endpoint'leri](exposed-endpoints.tr.md) dokümanında ayrıntılı anlatılır.

**Nasıl yakalanır:** Test ortamında veritabanı durdurulur ve herkese açık health endpoint'i çağrılır: hata metni olmadan 503 dönmelidir.

## Kaynaklar

- [OWASP Top 10: A09:2021 Security Logging and Monitoring Failures](https://owasp.org/Top10/A09_2021-Security_Logging_and_Monitoring_Failures/)
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [OWASP Logging Vocabulary Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html)
- [CWE-117: Improper Output Neutralization for Logs](https://cwe.mitre.org/data/definitions/117.html)
- [Go `log/slog`](https://pkg.go.dev/log/slog)
- [Spring Boot: Actuator endpoints](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html)
- [Sentry: Scrubbing sensitive data (JavaScript)](https://docs.sentry.io/platforms/javascript/data-management/sensitive-data/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [OpenTelemetry documentation](https://opentelemetry.io/docs/)
- [Docker: JSON File logging driver](https://docs.docker.com/engine/logging/drivers/json-file/)
