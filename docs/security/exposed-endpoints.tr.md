# Dışarıya Açık Debug ve Yönetim Endpoint'leri

[🇬🇧 English](exposed-endpoints.md) | 🇹🇷 Türkçe

Bu doküman internetten erişilebilir hale gelen yönetim, debug ve dokümantasyon endpoint'lerini anlatır: Spring Boot Actuator, Go `pprof`/`expvar`, Swagger UI ve OpenAPI spec'leri, sızan `.git`/`.env` dosyaları, source map'ler, dev server'lar, fazla konuşan health check'ler ve yönetim panelleri. Bunların hiçbiri akıllıca bir exploit gerektirmez. Doğru URL'i isteyen herkes environment variable'ları okuyabilir, secret dolu bir bellek dump'ı indirebilir, log seviyelerini değiştirebilir ya da admin route'ları dahil API'nin tam haritasını çıkarabilir. Geliştirme sırasında eklemesi kolay, release'te unutması daha da kolaydır. Bu yüzden production her release'ten önce dışarıdan kontrol edilmelidir.

## Hızlı kontrol listesi

- [ ] Actuator public port'ta sadece `health` (içeriği zararsızsa `info`) açar; asla `include=*` kullanılmaz.
- [ ] `/heapdump`, `/env`, `/configprops`, `/threaddump`, `/loggers`, `/mappings`, `/beans`, `/shutdown` internetten hiçbir zaman erişilemez.
- [ ] Diğer yönetim endpoint'leri localhost'a veya iç ağa bağlı ayrı bir management port'unda durur ve Spring Security ile korunur.
- [ ] Anonim kullanıcı için `management.endpoint.health.show-details` değeri `never`'dır; dependency detayları public değildir.
- [ ] Go profiler'ları (`net/http/pprof`, `expvar`) sadece iç listener'da çalışır; public sunucu asla `http.DefaultServeMux` kullanmaz.
- [ ] Swagger UI ve OpenAPI spec production'da kapalıdır, auth arkasındadır ya da sadece public API'yi içeren bir spec'le sınırlıdır.
- [ ] `.git/`, `.env`, source map'ler ve yedek dosyalar web sunucusu tarafından servis edilmez; static build'de ve Docker image'ında yer almaz.
- [ ] Production'da production build çalışır (`vite build` + nginx, `next build` + `next start`); asla dev server çalışmaz.
- [ ] RabbitMQ management, pgAdmin, Grafana, Dokploy ve benzeri paneller public port'larda değildir.
- [ ] Release öncesi bir kontrol, bilinen hassas path'leri production URL'ine ister ve 401/403/404 bekler.

## 1. Spring Boot Actuator endpoint'lerinin hepsini açmak

**Hata:** `management.endpoints.web.exposure.include=*` ayarını (çoğu zaman bir tutorial'dan kopyalanır ya da "ne var bir bakalım" diye eklenir) API ile aynı port'ta production'a çıkarmak.

**Neden tehlikeli:** Güncel Spring Boot sürümleri HTTP üzerinden varsayılan olarak sadece `health`'i açar; `*` classpath'teki her şeyi açar. Her endpoint farklı bir şey sızdırır:

| Endpoint | Anonim bir istekçinin eline geçen |
| --- | --- |
| `/actuator/env`, `/actuator/configprops` | Bütün property kaynakları ve bağlanmış konfigürasyon: veritabanı URL'leri, host adları, feature flag'ler; sanitization kapalıysa secret değerlerin kendisi (bkz. hata 2). |
| `/actuator/heapdump` | JVM heap'inin tam dump'ı (HPROF). Bellekteki her nesneyi içerir: DB şifreleri, JWT signing key'leri, OAuth client secret'ları, session ve refresh token'lar, son request body'leri ve kullanıcı verisi. Sanitization burada uygulanmaz. |
| `/actuator/threaddump` | Bütün thread'lerin stack trace'leri: iç sınıf adları, kullanılan kütüphaneler ve uygulamanın o anda ne yaptığı. |
| `/actuator/mappings` | HTTP metodu ve handler'ıyla birlikte, iç ve admin endpoint'leri dahil her route. Hazır bir saldırı haritası. |
| `/actuator/beans` | Her Spring bean'i ve dependency'leri: mimari, kütüphaneler, entegrasyonlar. |
| `/actuator/loggers` | Çalışma anında log seviyesini değiştirmek için `POST` kabul eder. HTTP client veya security paketlerini `DEBUG`/`TRACE` yapmak token'ları ve request body'lerini log'a düşürebilir ya da diski doldurabilir. |
| `/actuator/shutdown` | Tek bir `POST` ile uygulamayı durdurur (varsayılan olarak kapalıdır, ama web'e açık bir uygulamada asla açılmamalıdır). |
| `/actuator/httpexchanges` | Son request ve response'lar: query string'li URL'ler, header'lar ve bunların taşıdığı her şey. |
| `/actuator/logfile`, `/actuator/prometheus`, `/actuator/scheduledtasks`, `/actuator/caches` | Log içeriği, route adlarını içeren iç metrikler, arka plan job'ları, cache adları. |

Classpath'te Spring Cloud varsa `/env` yazma da kabul edebilir ve `/refresh` konfigürasyonu yeniden bağlar; bu da bir sızıntıyı uzaktan yeniden konfigürasyona çevirir. Senaryo: bir tarayıcı `/actuator/heapdump`'ı bulur, indirir ve veritabanı şifresine ve canlı token'lara ulaşmak için içinde `jdbc:postgresql://` ve `Bearer ` gibi görünen string'leri arar.

```yaml
# ❌ application.yml shipped to production
management:
  endpoints:
    web:
      exposure:
        include: "*"
  endpoint:
    health:
      show-details: always
```

```yaml
# ✅ application-prod.yml
management:
  endpoints:
    web:
      exposure:
        include: health,info   # info only if it contains nothing sensitive
  endpoint:
    health:
      show-details: never
  info:
    env:
      enabled: false
```

**Nasıl yakalanır:** Repo'da `exposure.include` ve `include: "*"` için grep yapın; sadece varsayılanı değil, profil bazında her `application-*.yml` dosyasını inceleyin. Production'a `/actuator` isteği atın: cevap açık endpoint'leri listeler ve listede sadece `health` (ve `info`) olmalıdır.

## 2. Secret'ları gizlemek için sanitization'a güvenmek

**Hata:** `/env` ve `/configprops`'un "Spring şifreleri maskelediği için güvenli" olduğuna inanmak ya da bir konfigürasyon sorununu debug etmek için maskelemeyi `show-values: always` ile kapatıp öyle bırakmak.

**Neden tehlikeli:** Spring Boot 3.0'dan beri `management.endpoint.env.show-values` ve `management.endpoint.configprops.show-values` varsayılan olarak `never`'dır; değerler `******` ile değiştirilir. Bu sadece bu iki endpoint'i korur ve sadece ayar `never` (ya da doğru rollerle `when-authorized`) kaldığı sürece. Sınırları:

- `always`, endpoint'e erişebilen herkese her değeri düz metin olarak gösterir.
- Key'ler ve property adları yine görünür: hangi veritabanı, hangi broker, hangi üçüncü parti servisler, hangi feature flag'ler. Bu bedava keşif demektir.
- `/heapdump`, `/threaddump`, `/httpexchanges` ve `/logfile` hiç sanitize edilmez. `/env`'in maskelediği secret, heap dump'ın içinde düz metin olarak durur.
- Eski sürümler key adına göre maskelerdi (`password`, `secret`, `key`, `token`...); `DB_CONN` gibi alışılmadık bir isimle saklanan secret olduğu gibi gösterilirdi.

```yaml
# ❌ "temporarily" enabled to debug a prod config issue
management:
  endpoint:
    env:
      show-values: always
    configprops:
      show-values: always
```

```yaml
# ✅ values only for authenticated operators, and the endpoint itself is not public
management:
  endpoint:
    env:
      show-values: when-authorized
      roles: OPS
    configprops:
      show-values: when-authorized
      roles: OPS
```

**Nasıl yakalanır:** Sanitization'ı ek bir savunma katmanı olarak görün, asla bir endpoint'in public olabilmesinin gerekçesi olarak değil. Review'da local profil dışındaki her `show-values: always` engelleyicidir. Asıl çözüm hata 3'tedir: endpoint'e erişilememelidir.

## 3. Actuator'ın kendi koruması olmadan public port'ta olması

**Hata:** Actuator'ı API ile aynı port'ta ve aynı reverse proxy üzerinden sunmak, `/actuator/**` için hiçbir güvenlik kuralı tanımlamamak; böylece açılan her şeye herkes erişir.

**Neden tehlikeli:** Özenle sınırlanmış bir liste bile zamanla büyür (metrikler için `prometheus`, bir incident için `loggers`). Yönetim endpoint'leri public port'u paylaşıyorsa her ekleme anında internete çıkar. Proxy'nin hiç route etmediği ayrı bir management port'u ve path üzerinde authentication, birbirinden bağımsız iki katman sağlar.

```mermaid
flowchart LR
    I["İnternet"] --> P["Reverse proxy<br/>(nginx, Traefik)"]
    P --> API["API port'u"]
    P -. "route yok" .-x M["Management port'u 8081<br/>127.0.0.1 veya iç ağ"]
    PR["Liveness / readiness probe'ları"] --> M
    M --> C{"actuatorChain"}
    C -- "health, info" --> OK["permitAll"]
    C -- "diğer her şey" --> OPS["hasRole OPS"]
```

```java
// ❌ the API chain permits everything under /actuator
http.authorizeHttpRequests(auth -> auth
        .requestMatchers("/actuator/**").permitAll()
        .anyRequest().authenticated());
```

```yaml
# ✅ management endpoints on their own port, bound to localhost / internal network
management:
  server:
    port: 8081
    address: 127.0.0.1   # or the internal interface; never published in docker-compose
  endpoints:
    web:
      exposure:
        include: health,info,prometheus
```

```java
// ✅ separate chain for actuator: health is public, everything else needs an operator role
@Bean
@Order(1)
SecurityFilterChain actuatorChain(HttpSecurity http) throws Exception {
    http.securityMatcher(EndpointRequest.toAnyEndpoint())
        .authorizeHttpRequests(auth -> auth
            .requestMatchers(EndpointRequest.to(HealthEndpoint.class, InfoEndpoint.class)).permitAll()
            .anyRequest().hasRole("OPS"))
        .httpBasic(Customizer.withDefaults());
    return http.build();
}
```

Load balancer veya orkestratör liveness/readiness probe'larına ihtiyaç duyuyorsa port'u public açmak yerine probe'ları management port'una route edin (`management.endpoint.health.probes.enabled=true`). Container içinde `127.0.0.1` kullanılıyorsa probe'lar container içinden çalışmalıdır; başka container'ların erişmesi gerekiyorsa container arayüzüne bind edin ve port'u publish etmeyin.

**Nasıl yakalanır:** Reverse proxy'nin (nginx, Dokploy'daki Traefik) management port'una route'u olmadığını kontrol edin. `MockMvc`/`WebTestClient` ile `/actuator/env`'e anonim istek atıp 401/403/404 bekleyen bir integration test ekleyin.

## 4. Go `pprof` ve `expvar`'ın public sunucuda olması

**Hata:** Profiling için `import _ "net/http/pprof"` (veya `expvar`) eklemek ve public API'yi `http.ListenAndServe(addr, nil)` ile ya da `http.DefaultServeMux`'a düşen başka bir handler ile sunmak.

**Neden tehlikeli:** Blank import, bir `init` fonksiyonu içinde `/debug/pprof/` handler'larını `http.DefaultServeMux`'a kaydeder; `expvar` da `/debug/vars`'ı aynı şekilde kaydeder. Default mux kullanan her sunucu artık bunları internete sunar. `/debug/pprof/goroutine?debug=2` her goroutine'in stack'ini döker (kod yolları, iç paketler); `/debug/pprof/cmdline` ve `/debug/vars` process'in komut satırını (flag'ler bazen secret taşır) ve bellek istatistiklerini gösterir; `/debug/pprof/profile` ve `/debug/pprof/trace` istekçinin istediği kadar saniye CPU'yu yoran bir toplama çalıştırır, yani ucuz bir denial-of-service'tir. Kayıt işlemi sunucuyu başlatan kodda görünmez, bu yüzden review'da gözden kaçar.

```go
// ❌ pprof registered on DefaultServeMux, and the public server uses DefaultServeMux
import (
	"net/http"
	_ "net/http/pprof"
)

func main() {
	http.HandleFunc("/api/orders", listOrders)
	http.ListenAndServe(":8080", nil) // nil = DefaultServeMux, /debug/pprof is public
}
```

```go
// ✅ public chi router on :8080, profiler only on an internal router bound to localhost
import (
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func main() {
	public := chi.NewRouter()
	public.Get("/api/orders", listOrders)

	internal := chi.NewRouter()
	internal.Mount("/debug", middleware.Profiler()) // /debug/pprof/*, /debug/vars

	go func() {
		log.Println(http.ListenAndServe("127.0.0.1:6060", internal))
	}()
	log.Fatal(http.ListenAndServe(":8080", public))
}
```

`middleware.Profiler()` kendisi de `net/http/pprof` ve `expvar`'ı import eder, yani bunlar default mux'a da kaydolur: "küçük" bir metrik sunucusu dahil hiçbir listener'a `nil` ya da `http.DefaultServeMux` vermeyin. Docker'da 6060 port'unu publish etmeyin; profile gerektiğinde `docker exec` veya SSH tüneli ile erişin.

**Nasıl yakalanır:** `net/http/pprof`, `expvar`, `nil` ile çağrılan `ListenAndServe(` ve `http.DefaultServeMux` için grep yapın. Public handler'ı `httptest.NewServer` ile ayağa kaldırıp `/debug/pprof/` ve `/debug/vars` için 404 bekleyen bir test ekleyin.

## 5. Swagger UI ve OpenAPI spec'lerinin production'da public olması

**Hata:** `/swagger-ui`, `/v3/api-docs`, `/openapi.json` ya da Hono'nun `/doc` ve `/ui` endpoint'lerini varsayılan olarak production'a çıkarmak; spec de iç ve admin route'lar dahil koddaki her route'tan üretilmiş olur.

**Neden tehlikeli:** Spec eksiksiz ve makinece okunabilir bir envanterdir: her path, parametre, şema, enum değeri ve auth yöntemi. Saldırganın artık `POST /admin/users/{id}/impersonate`'in var olduğunu tahmin etmesine gerek kalmaz; spec'i doğrudan otomatik bir fuzzer'a da verebilir. Bir operasyonu gizli işaretlemek (`@Hidden`, `hide: true`) onu dokümandan çıkarır ama korumaz; gizlilik erişim kontrolü değildir (bkz. [api-vulnerabilities](api-vulnerabilities.tr.md)). Ortam bazında karar verin: production'da kapalı, ya auth arkasında ya da bilinçli olarak sadece public API'yi içeren bir spec.

```ts
// ❌ Hono: docs and UI always mounted, spec built from every route incl. /admin
import { OpenAPIHono } from '@hono/zod-openapi'
import { swaggerUI } from '@hono/swagger-ui'

const app = new OpenAPIHono()
app.route('/admin', adminRoutes)
app.doc('/doc', { openapi: '3.0.0', info: { title: 'API', version: '1.0.0' } })
app.get('/ui', swaggerUI({ url: '/doc' }))
```

```ts
// ✅ docs only outside production (or behind the admin auth middleware)
if (env.NODE_ENV !== 'production') {
  app.doc('/doc', { openapi: '3.0.0', info: { title: 'API', version: '1.0.0' } })
  app.get('/ui', swaggerUI({ url: '/doc' }))
}
```

```yaml
# ✅ Spring Boot + springdoc: application-prod.yml
springdoc:
  api-docs:
    enabled: false
  swagger-ui:
    enabled: false
# If a public spec is required instead, limit it with springdoc.paths-to-match / packages-to-scan
# (or a GroupedOpenApi bean) so admin and internal controllers are never included.
```

GraphQL'de de aynı sorun vardır: introspection şemanın tamamını döner. Production'da introspection'ı (ve GraphiQL/playground'u) kapatın ya da authenticate olmuş geliştiricilerle sınırlayın; bkz. OWASP GraphQL Cheat Sheet.

**Nasıl yakalanır:** Release öncesi path kontrolü (hata 10) `/swagger-ui/index.html`, `/v3/api-docs`, `/doc`, `/openapi.json` path'lerini ister. Public bir spec bilinçli olarak yayımlanıyorsa her release'te diff'ini olmaması gereken path'ler (`/admin`, `/internal`) için inceleyin.

## 6. `.git/`, `.env` ve diğer dosyaların servis edilmesi ya da image'a girmesi

**Hata:** `.dockerignore` olmadan bütün proje klasörünü web root'a veya Docker image'ına kopyalamak (`COPY . .`) ya da `.git/`, `.env`, `*.bak` veya `docker-compose.yml`'nin public dosyaların yanında durduğu bir klasörü servis etmek.

**Neden tehlikeli:** Açıkta kalan bir `/.git/`, herkesin kaynak kodun tamamını ve geçmişini yeniden oluşturmasına izin verir; commit'lenip sonradan "silinen" secret'lar da buna dahildir. `/.env` veritabanı bilgilerini ve API key'lerini doğrudan teslim eder. Image'a giren dosyalar, web sunucusu onları hiç servis etmese bile registry'den image'ı çekebilen herkese sızar. Secret yönetiminin kendisi [secrets-and-configuration](secrets-and-configuration.tr.md) dokümanında anlatılır.

```dockerfile
# ❌ no .dockerignore: .git and .env end up in the image, and in the web root
FROM nginx:alpine
COPY . /usr/share/nginx/html
```

```dockerfile
# ✅ multi-stage build: only the build output reaches the final image
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
```

```text
# ✅ .dockerignore
.git
.env
.env.*
node_modules
*.map
docker-compose*.yml
```

```nginx
# ✅ nginx: never serve dotfiles (except ACME challenges), no directory listing
autoindex off;
location ~ /\.(?!well-known/) {
    return 404;
}
```

**Nasıl yakalanır:** Push etmeden önce `docker run --rm --entrypoint sh <image> -c 'ls -la /usr/share/nginx/html /app'` çalıştırın ya da image katmanlarını inceleyin. `/.git/HEAD`, `/.env` ve `/.env.production` path'lerini path kontrolüne ekleyin. Tam nginx kurulumu: [docker-nginx-deployment](../frontend/react/docker-nginx-deployment.tr.md).

## 7. Production'da source map'ler ve dev server'lar

**Hata:** Production bundle ile birlikte `.map` dosyalarını yayımlamak ya da uygulamayı production'da production build yerine `vite`, `vite preview` veya `next dev` ile çalıştırmak.

**Neden tehlikeli:** Public source map'ler orijinal, okunabilir kaynak kodu geri verir: yorumlar, iç API path'leri, feature flag'ler ve UI'ın gizlediği admin ekranları. Dev server kolaylık için yapılmıştır, dışarıya açılmak için değil: istek üzerine kaynak dosyaları servis eder, hot-reload endpoint'leri içerir, production optimizasyonlarını atlar ve geçmişte kendi dosya erişim hataları olmuştur. Vite dokümanı `vite preview`'un production sunucusu olarak tasarlanmadığını açıkça söyler.

```dockerfile
# ❌ dev server as the production entrypoint
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
```

```ts
// ❌ vite.config.ts: source maps shipped to the public
export default defineConfig({ build: { sourcemap: true } })

// ✅ no public source maps; use 'hidden' only if they are uploaded to an error tracker and not deployed
export default defineConfig({ build: { sourcemap: false } })
```

Next.js'te `productionBrowserSourceMaps` kapalı kalsın (varsayılan) ve `next build` ardından `next start` (ya da standalone output) çalıştırın. Vite SPA'da `dist` klasörünü hata 6'daki gibi nginx ile servis edin. Frontend tarafının detayları [frontend-security](frontend-security.tr.md) dokümanındadır.

**Nasıl yakalanır:** Review'da Dockerfile `CMD`'sini ve Dokploy'daki başlatma komutunu kontrol edin. Deploy sonrası bir bundle URL'ine `.map` ekleyip istek atın ve 404 bekleyin; cevaplarda `/@vite/client` gibi dev server izleri olmadığını kontrol edin.

## 8. Fazla konuşan health ve status endpoint'leri

**Hata:** Runtime sürümlerini, dependency sürümlerini, host adlarını veya connection string'leri dönen elle yazılmış bir `/health` ya da `/status` endpoint'i veya `show-details: always` ile Actuator health.

**Neden tehlikeli:** Health endpoint'leri tasarım gereği public'tir, bu yüzden tarayıcıların ilk istediği şeydir. Tam sürüm bilgisi saldırganın bilinen açıklarla eşleştirme yapmasını sağlar; connection string'ler şifre içerebilir. Her çağrıda veritabanına ping atan detaylı bir readiness kontrolü, veritabanına yük bindirmek için de kullanılabilir.

```ts
// ❌ Hono: public health check leaking versions and the DB connection string
app.get('/health', async (c) => {
  const [{ version }] = await sql`select version()`
  return c.json({ status: 'ok', node: process.version, postgres: version, db: process.env.DATABASE_URL })
})
```

```ts
// ✅ public liveness says only "ok"; detailed readiness lives on an internal listener
import { Hono } from 'hono'
import { serve } from '@hono/node-server'

app.get('/health', (c) => c.json({ status: 'ok' }))

const internal = new Hono()
internal.get('/ready', async (c) => {
  await sql`select 1`
  return c.json({ status: 'ok', db: 'up' })
})

serve({ fetch: app.fetch, port: 3000 })
serve({ fetch: internal.fetch, port: 9000, hostname: '127.0.0.1' })
```

**Nasıl yakalanır:** Production'daki her health/status/version endpoint'inin anonim cevabını okuyun. Cevapta bir durum bilgisi olmalı, saldırganın işine yarayacak hiçbir şey olmamalıdır. Bunun yerine neyin log'lanacağı veya izleneceği [logging-and-monitoring](logging-and-monitoring.tr.md) dokümanındadır.

## 9. Public port'lardaki yönetim panelleri

**Hata:** RabbitMQ management (15672), pgAdmin, Grafana, Kafka UI'ları, Adminer, Portainer veya Dokploy panelini sunucunun public IP'sinde, sadece bir login formuyla (çoğu zaman varsayılan bilgilerle) korunarak yayımlamak.

**Neden tehlikeli:** Bu paneller tam kontrol verir: queue'ları okumak ve boşaltmak, SQL çalıştırmak, iç veri içeren dashboard'ları görmek, container'ları yeniden deploy etmek. İnternete açık bir login formu credential stuffing'e ve panelin kendisindeki her açığa maruz kalır. Docker'ın publish ettiği port'ların `ufw` gibi host firewall kurallarını atlayabildiğini unutmayın.

```yaml
# ❌ docker-compose.yml: management UI on every interface
services:
  rabbitmq:
    image: rabbitmq:3-management
    ports:
      - "15672:15672"
```

```yaml
# ✅ only on the host's loopback; reach it through an SSH tunnel or VPN
services:
  rabbitmq:
    image: rabbitmq:3-management
    ports:
      - "127.0.0.1:15672:15672"
```

**Nasıl yakalanır:** Compose dosyalarındaki her `ports:` girdisini inceleyin. Ağ seviyesindeki kontroller, firewall'lar ve panel sıkılaştırma [infrastructure-and-deployment](infrastructure-and-deployment.tr.md) ve [deployment](../architecture/technology-selection/deployment.tr.md) dokümanlarında anlatılır.

## 10. Production'ı hiç dışarıdan kontrol etmemek

**Hata:** Hassas path'leri gerçek production URL'ine hiç istemeden, repo'daki konfigürasyonun "doğru görünmesine" güvenmek.

**Neden tehlikeli:** Geçerli konfigürasyonu profiller, environment variable'lar, Dokploy ayarları ve reverse proxy birlikte belirler. `SPRING_PROFILES_ACTIVE`'deki bir yazım hatası ya da sunucuda kalmış bir dev `.env` dosyası, `include=*`'ı veya Swagger'ı sessizce geri getirir. İnternetteki tarayıcılar bu path'leri sürekli kontrol eder; sızıntıyı önce sizin bulmanız gerekir.

```sh
#!/usr/bin/env sh
# ✅ check-exposed-paths.sh: run ONLY against your own deployment, before each release.
# Usage: ./check-exposed-paths.sh https://api.example.com
set -u
BASE_URL="${1:?usage: $0 <base-url>}"
PATHS="
/actuator
/actuator/env
/actuator/configprops
/actuator/heapdump
/actuator/threaddump
/actuator/mappings
/actuator/beans
/actuator/loggers
/actuator/httpexchanges
/debug/pprof/
/debug/vars
/swagger-ui/index.html
/v3/api-docs
/doc
/openapi.json
/.git/HEAD
/.env
/.env.production
"
fail=0
for p in $PATHS; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$BASE_URL$p")
  case "$code" in
    401|403|404) echo "ok    $code $p" ;;
    *)           echo "FAIL  $code $p"; fail=1 ;;
  esac
done
exit "$fail"
```

nginx'i bilinmeyen path'lerde `index.html`'e düşen bir SPA host'u her path için 200 döner; bu da kontrolü gürültülü yapar. Ya hassas path'lerin açıkça 404 dönmesini sağlayın (hata 6) ya da script'i body'yi kendi `index.html`'inizle karşılaştıracak şekilde genişletin. Script'i CI'da staging deploy'undan sonra ve tekrar production'a karşı çalıştırın; herhangi bir `FAIL` olursa release'i durdurun.

**Nasıl yakalanır:** Script'in yanında release öncesi konfigürasyonu ortam bazında inceleyin: aktif profil, prod profilindeki `management.*` ve `springdoc.*`, `NODE_ENV`, container `CMD`'si, compose `ports:` girdileri ve proxy route'ları. Path listesini repo'da tutun ve yeni bir araç endpoint eklediğinde listeyi genişletin.

## Kaynaklar

- [OWASP Top 10: A05:2021 Security Misconfiguration](https://owasp.org/Top10/A05_2021-Security_Misconfiguration/)
- [OWASP API Security Top 10 2023: API8 Security Misconfiguration](https://owasp.org/API-Security/editions/2023/en/0xa8-security-misconfiguration/)
- [OWASP API Security Top 10 2023: API9 Improper Inventory Management](https://owasp.org/API-Security/editions/2023/en/0xa9-improper-inventory-management/)
- [OWASP GraphQL Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/GraphQL_Cheat_Sheet.html)
- [Spring Boot: Actuator endpoints](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html)
- [Go: net/http/pprof](https://pkg.go.dev/net/http/pprof)
- [Go: expvar](https://pkg.go.dev/expvar)
- [chi middleware (Profiler)](https://pkg.go.dev/github.com/go-chi/chi/v5/middleware)
- [springdoc-openapi documentation](https://springdoc.org/)
- [Vite: build options (`build.sourcemap`)](https://vite.dev/config/build-options)
- [Next.js: productionBrowserSourceMaps](https://nextjs.org/docs/app/api-reference/config/next-config-js/productionBrowserSourceMaps)
- [Docker: .dockerignore files](https://docs.docker.com/build/concepts/context/#dockerignore-files)
