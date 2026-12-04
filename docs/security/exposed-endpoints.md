# Exposed Debug and Admin Endpoints

🇬🇧 English | [🇹🇷 Türkçe](exposed-endpoints.tr.md)

This doc covers management, debug and documentation endpoints that end up reachable from the internet: Spring Boot Actuator, Go `pprof`/`expvar`, Swagger UI and OpenAPI specs, leaked `.git`/`.env` files, source maps, dev servers, chatty health checks and admin panels. None of these need a clever exploit. Anyone who requests the right URL can read the environment, download a memory dump full of secrets, change log levels or get a complete map of the API, including the admin routes. They are easy to add during development and easy to forget at release, so production has to be checked from the outside before every release.

## Quick checklist

- [ ] Actuator exposes only `health` (and `info` if its content is harmless) on the public port; never `include=*`.
- [ ] `/heapdump`, `/env`, `/configprops`, `/threaddump`, `/loggers`, `/mappings`, `/beans`, `/shutdown` are never reachable from the internet.
- [ ] Other management endpoints live on a separate management port bound to localhost or the internal network, and are protected by Spring Security.
- [ ] `management.endpoint.health.show-details` is `never` for anonymous users; dependency details are not public.
- [ ] Go profilers (`net/http/pprof`, `expvar`) run only on an internal listener; the public server never uses `http.DefaultServeMux`.
- [ ] Swagger UI and the OpenAPI spec are disabled in production, put behind auth, or limited to a spec that contains only the public API.
- [ ] `.git/`, `.env`, source maps and backup files are not served by the web server and are not in the static build or Docker image.
- [ ] Production runs a production build (`vite build` + nginx, `next build` + `next start`), never a dev server.
- [ ] RabbitMQ management, pgAdmin, Grafana, Dokploy and similar panels are not on public ports.
- [ ] A pre-release check requests a list of known sensitive paths against the production URL and expects 401/403/404.

## 1. Exposing every Spring Boot Actuator endpoint

**Mistake:** Setting `management.endpoints.web.exposure.include=*` (often copied from a tutorial or added to "see what is there") and shipping it to production on the same port as the API.

**Why it is dangerous:** Recent Spring Boot versions expose only `health` over HTTP by default; `*` turns on everything on the classpath. Each endpoint leaks something different:

| Endpoint | What an anonymous caller gets |
| --- | --- |
| `/actuator/env`, `/actuator/configprops` | All property sources and bound configuration: database URLs, hostnames, feature flags, and the secret values themselves if sanitization is off (see mistake 2). |
| `/actuator/heapdump` | A full JVM heap dump (HPROF). It contains every object in memory: DB passwords, JWT signing keys, OAuth client secrets, session and refresh tokens, recent request bodies and user data. Sanitization does not apply. |
| `/actuator/threaddump` | Stack traces of all threads: internal class names, libraries in use and what the app is doing right now. |
| `/actuator/mappings` | Every route with its HTTP method and handler, including internal and admin endpoints. A ready-made attack map. |
| `/actuator/beans` | Every Spring bean and its dependencies: architecture, libraries, integrations. |
| `/actuator/loggers` | Accepts `POST` to change log levels at runtime. Setting HTTP client or security packages to `DEBUG`/`TRACE` can push tokens and request bodies into logs, or flood the disk. |
| `/actuator/shutdown` | Stops the application with a single `POST` (disabled by default, but it must never be enabled on a web-exposed app). |
| `/actuator/httpexchanges` | Recent requests and responses: URLs with query strings, headers, and anything those carry. |
| `/actuator/logfile`, `/actuator/prometheus`, `/actuator/scheduledtasks`, `/actuator/caches` | Log contents, internal metrics with route names, background jobs, cache names. |

With Spring Cloud on the classpath, `/env` can also accept writes and `/refresh` re-binds configuration, which turns a leak into remote reconfiguration. Scenario: a scanner finds `/actuator/heapdump`, downloads it, and searches it for strings that look like `jdbc:postgresql://` and `Bearer ` to get the database password and live tokens.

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

**How to catch it:** Grep the repo for `exposure.include` and `include: "*"`; review every `application-*.yml` per profile, not just the default one. Request `/actuator` against production: the response lists the exposed endpoints, and it should list only `health` (and `info`).

## 2. Trusting value sanitization to hide secrets

**Mistake:** Believing that `/env` and `/configprops` are "safe because Spring masks passwords", or turning masking off with `show-values: always` to debug a configuration problem and leaving it on.

**Why it is dangerous:** Since Spring Boot 3.0, `management.endpoint.env.show-values` and `management.endpoint.configprops.show-values` default to `never`, so values are replaced with `******`. This protects only those two endpoints, and only while the setting stays `never` (or `when-authorized` with proper roles). Its limits:

- `always` shows every value in clear text to whoever can reach the endpoint.
- Keys and property names are still visible: which database, which broker, which third-party services, which feature flags. That is reconnaissance for free.
- `/heapdump`, `/threaddump`, `/httpexchanges` and `/logfile` are not sanitized at all. The secret that `/env` masks is sitting in plain text inside the heap dump.
- Older versions masked by key name (`password`, `secret`, `key`, `token`...); a secret stored under an unusual name such as `DB_CONN` was shown as is.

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

**How to catch it:** Treat sanitization as defense in depth, never as the reason an endpoint may be public. In review, any `show-values: always` outside a local profile is a blocker. The real fix is mistake 3: the endpoint must not be reachable.

## 3. Actuator on the public port without its own protection

**Mistake:** Serving Actuator on the same port and through the same reverse proxy as the API, with no security rule for `/actuator/**`, so anything exposed is reachable by anyone.

**Why it is dangerous:** Even a carefully limited exposure list tends to grow over time (`prometheus` for metrics, `loggers` for an incident). If management endpoints share the public port, each addition is instantly on the internet. A separate management port that the proxy never forwards, plus authentication on the path, gives two independent layers.

```mermaid
flowchart LR
    I["Internet"] --> P["Reverse proxy<br/>(nginx, Traefik)"]
    P --> API["API port"]
    P -. "no route" .-x M["Management port 8081<br/>127.0.0.1 or internal network"]
    PR["Liveness / readiness probes"] --> M
    M --> C{"actuatorChain"}
    C -- "health, info" --> OK["permitAll"]
    C -- "everything else" --> OPS["hasRole OPS"]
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

If the load balancer or orchestrator needs liveness/readiness probes, point them at the management port (`management.endpoint.health.probes.enabled=true`) rather than opening it publicly. With `127.0.0.1` inside a container, probes must run inside the container; when other containers must reach it, bind to the container interface and simply do not publish the port.

**How to catch it:** Check that the reverse proxy (nginx, Traefik in Dokploy) has no route to the management port. Add an integration test with `MockMvc`/`WebTestClient` that calls `/actuator/env` anonymously and expects 401/403/404.

## 4. Go `pprof` and `expvar` on the public server

**Mistake:** Adding `import _ "net/http/pprof"` (or `expvar`) for profiling and serving the public API with `http.ListenAndServe(addr, nil)` or another handler that falls back to `http.DefaultServeMux`.

**Why it is dangerous:** The blank import registers `/debug/pprof/` handlers on `http.DefaultServeMux` in an `init` function; `expvar` registers `/debug/vars` the same way. Any server using the default mux now serves them to the internet. `/debug/pprof/goroutine?debug=2` dumps every goroutine stack (code paths, internal packages), `/debug/pprof/cmdline` and `/debug/vars` show the process command line (flags sometimes carry secrets) and memory statistics, and `/debug/pprof/profile` and `/debug/pprof/trace` run CPU-expensive collection for as many seconds as the caller asks, a cheap denial-of-service. The registration is invisible in the code that starts the server, so reviewers miss it.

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

`middleware.Profiler()` imports `net/http/pprof` and `expvar` itself, so they are also registered on the default mux: never pass `nil` or `http.DefaultServeMux` to any listener, including a "small" metrics server. In Docker, do not publish port 6060; reach it with `docker exec` or an SSH tunnel when you need a profile.

**How to catch it:** Grep for `net/http/pprof`, `expvar`, `ListenAndServe(` with `nil`, and `http.DefaultServeMux`. Add a test that builds the public handler with `httptest.NewServer` and expects 404 for `/debug/pprof/` and `/debug/vars`.

## 5. Swagger UI and OpenAPI specs public in production

**Mistake:** Shipping `/swagger-ui`, `/v3/api-docs`, `/openapi.json` or Hono's `/doc` and `/ui` to production by default, with the spec generated from every route in the code, including internal and admin ones.

**Why it is dangerous:** The spec is a complete, machine-readable inventory: every path, parameter, schema, enum value and auth scheme. An attacker no longer has to guess that `POST /admin/users/{id}/impersonate` exists; they can also feed the spec straight into an automated fuzzer. Marking an operation hidden (`@Hidden`, `hide: true`) removes it from the docs but does not protect it; obscurity is not access control (see [api-vulnerabilities](api-vulnerabilities.md)). Decide per environment: off in production, or behind auth, or a deliberately public spec that contains only the public API.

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

GraphQL has the same problem: introspection returns the full schema. Disable introspection (and GraphiQL/playground) in production or restrict it to authenticated developers; see the OWASP GraphQL Cheat Sheet.

**How to catch it:** The pre-release path check (mistake 10) requests `/swagger-ui/index.html`, `/v3/api-docs`, `/doc`, `/openapi.json`. When a public spec is intended, review its diff per release for paths that should not be there (`/admin`, `/internal`).

## 6. `.git/`, `.env` and other files served or baked into the image

**Mistake:** Copying the whole project directory into the web root or the Docker image (`COPY . .`) without a `.dockerignore`, or serving a directory where `.git/`, `.env`, `*.bak` or `docker-compose.yml` sit next to the public files.

**Why it is dangerous:** An exposed `/.git/` lets anyone reconstruct the full source and its history, including secrets that were committed and "removed" later. `/.env` hands over database credentials and API keys directly. Files baked into an image leak to anyone who can pull it from the registry, even if the web server never serves them. Secret handling itself is covered in [secrets-and-configuration](secrets-and-configuration.md).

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

**How to catch it:** Run `docker run --rm --entrypoint sh <image> -c 'ls -la /usr/share/nginx/html /app'` or inspect image layers before pushing. Include `/.git/HEAD`, `/.env` and `/.env.production` in the path check. Full nginx setup: [docker-nginx-deployment](../frontend/react/docker-nginx-deployment.md).

## 7. Source maps and dev servers in production

**Mistake:** Publishing `.map` files with the production bundle, or running the app in production with `vite`, `vite preview` or `next dev` instead of a production build.

**Why it is dangerous:** Public source maps give back the original, readable source with comments, internal API paths, feature flags and admin screens that the UI hides. A dev server is built for convenience, not exposure: it serves source files on request, includes hot-reload endpoints, skips production optimizations and has had file-access bugs of its own. The Vite docs state that `vite preview` is not designed to be a production server.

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

For Next.js, keep `productionBrowserSourceMaps` off (the default) and run `next build` then `next start` (or the standalone output). For a Vite SPA, serve the `dist` folder with nginx as in mistake 6. Frontend-side details are in [frontend-security](frontend-security.md).

**How to catch it:** Check the Dockerfile `CMD` and the Dokploy start command in review. After deploy, request one bundle URL with `.map` appended and expect 404, and check that responses do not carry dev server markers such as `/@vite/client`.

## 8. Health and status endpoints that say too much

**Mistake:** A hand-written `/health` or `/status` endpoint that returns runtime versions, dependency versions, hostnames or connection strings, or Actuator health with `show-details: always`.

**Why it is dangerous:** Health endpoints are public by design, so they are the first thing scanners request. Exact versions let an attacker match known vulnerabilities; connection strings can contain passwords. A detailed readiness check that pings the database on every call can also be used to load it.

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

**How to catch it:** Read the anonymous response of every health/status/version endpoint in production. It should contain a status and nothing an attacker could use. What to log or monitor instead is in [logging-and-monitoring](logging-and-monitoring.md).

## 9. Admin and management UIs on public ports

**Mistake:** Publishing RabbitMQ management (15672), pgAdmin, Grafana, Kafka UIs, Adminer, Portainer or the Dokploy panel on the server's public IP, protected only by a login form (often with default credentials).

**Why it is dangerous:** These panels give full control: reading and purging queues, running SQL, viewing dashboards with internal data, redeploying containers. A login form on the internet is exposed to credential stuffing and to any vulnerability in the panel itself. Note that ports published by Docker can bypass host firewall rules such as `ufw`.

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

**How to catch it:** Review every `ports:` entry in compose files. Network-level controls, firewalls and panel hardening are covered in [infrastructure-and-deployment](infrastructure-and-deployment.md) and [deployment](../architecture/technology-selection/deployment.md).

## 10. Never checking production from the outside

**Mistake:** Relying on the configuration "looking right" in the repo, without ever requesting the sensitive paths against the real production URL.

**Why it is dangerous:** The effective configuration is decided by profiles, environment variables, Dokploy settings and the reverse proxy together. A `SPRING_PROFILES_ACTIVE` typo or a dev `.env` on the server silently brings back `include=*` or Swagger. Scanners on the internet check these paths constantly; you should find the leak first.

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

A SPA host whose nginx falls back to `index.html` returns 200 for every unknown path, which makes this check noisy. Either make the sensitive paths return 404 explicitly (mistake 6) or extend the script to compare the body against your `index.html`. Run the script in CI after deploying to staging and again against production, and fail the release on any `FAIL`.

**How to catch it:** Besides the script, review configuration per environment before release: the active profile, `management.*` and `springdoc.*` in the prod profile, `NODE_ENV`, the container `CMD`, compose `ports:` and proxy routes. Keep the path list in the repo and extend it whenever a new tool adds an endpoint.

## References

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
