# Secrets and Configuration

🇬🇧 English | [🇹🇷 Türkçe](secrets-and-configuration.tr.md)

This doc covers where secrets live and how an application is configured when it runs in production. Most real leaks do not come from clever attacks. They come from a key pushed to git, a `.env` copied into a Docker image, a "public" build variable that held a private key, or a production server that still runs with development defaults. These mistakes are easy to make, easy to find with automated scanners, and attackers do look for them.

## Quick checklist

- [ ] No secret is ever committed. If one was, it is **rotated**, not just deleted.
- [ ] `.env` files are in `.gitignore` and `.dockerignore`; only `.env.example` with placeholder values is committed.
- [ ] Nothing secret goes into `VITE_*`, `NEXT_PUBLIC_*` or Flutter `--dart-define`. These values ship to every user.
- [ ] Docker images contain no secrets: no `ENV`/`ARG` secrets and no copied `.env`. Build secrets use `--mount=type=secret`.
- [ ] Production errors return a generic message and a `traceId`, never a stack trace, SQL or exception text.
- [ ] Debug and admin endpoints (Actuator, pprof, Swagger UI) are not reachable from the internet without auth.
- [ ] CORS uses an explicit origin allowlist; the request `Origin` is never reflected when credentials are allowed.
- [ ] No default passwords (`postgres/postgres`, `guest/guest`, `admin/admin`) on any service, even "internal" ones.
- [ ] Security headers (HSTS, `X-Content-Type-Options`, `frame-ancestors`) are set and never disabled.
- [ ] Configuration is validated at startup; the app refuses to start if a required secret is missing.
- [ ] The app's own secrets come from a vault or the environment, never the database; per-tenant secrets in the database are encrypted with a key kept outside it.

## Secrets committed to git

**Mistake:** An API key, database password or JWT signing key is written in source code or a config file and pushed. Later someone notices and deletes the line in a new commit.

**Why it is dangerous:** Git keeps every version. Deleting the file only changes the latest commit; the secret is still in the history, in every clone, in forks, in CI caches and maybe in a public mirror. Bots scan public repositories for key patterns within minutes of a push. A leaked JWT signing key lets anyone mint valid tokens for any user; a leaked cloud key can be used to run up costs or read data.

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

If a secret was committed, treat it as **leaked**: rotate it first (new key, revoke the old one), then clean history if you want. Rewriting history (`git filter-repo`) is optional cleanup; rotation is the actual fix.

**How to catch it:** Run a secret scanner such as `gitleaks` as a pre-commit hook and in CI, over the full history on first setup. Turn on the hosting platform's secret scanning / push protection. In review, any string that looks like a key, password or connection string with credentials is a blocker.

## Committed `.env` files

**Mistake:** `.env` is committed "just for the dev setup", or `.gitignore` covers `.env` but not `.env.production` or `.env.local`.

**Why it is dangerous:** The dev file soon gets a real staging or production value because "it is easier". From then on the same problem as above applies: the file lives in history forever, and everyone with repo access, including contractors and CI tools, has production credentials.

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

`.env.example` lists every variable with a fake value (`JWT_SECRET=change-me`). Real values live in the deployment platform (Dokploy environment settings, CI secrets) or a secret manager. See [Environment Configuration](../frontend/react/environment-configuration.md) for the React setup.

**How to catch it:** `git ls-files | grep -E '(^|/)\.env'` must print only `.env.example`. The secret scanner from the previous section also catches this.

## Treating public build variables as secret

**Mistake:** A private key is put in `VITE_STRIPE_SECRET_KEY`, `NEXT_PUBLIC_API_SECRET` or `--dart-define=API_SECRET=...` because "it is an environment variable, so it is hidden".

**Why it is dangerous:** These variables are **inlined into the client build**. Vite replaces `import.meta.env.VITE_*` with the literal value in the JavaScript bundle; Next.js does the same for `NEXT_PUBLIC_*`; Flutter `--dart-define` values are compiled into the app binary. Anyone can open DevTools, read the bundle or unpack the APK/IPA and get the value. Obfuscation slows this down but does not prevent it.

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

Rule: anything in a client build (web or mobile) is **public**. Publishable keys (Stripe `pk_...`, a public OAuth client ID, a Sentry DSN) are fine; anything that grants server-side power is not. For Flutter build flags, see [Run and Build](../mobile/flutter/run-and-build.md); for mobile specifics, see [Mobile Security](mobile-security.md).

**How to catch it:** After a production build, search the output for key patterns: `grep -rE 'sk_live|secret|BEGIN PRIVATE KEY' dist/`. In review, any `VITE_`/`NEXT_PUBLIC_` name containing `SECRET`, `PRIVATE` or `PASSWORD` is a red flag.

## Secrets baked into Docker images

**Mistake:** A secret is passed with `ARG`/`ENV`, written to a file in one `RUN` and deleted in a later one, or the whole project (including `.env`) is copied with `COPY . .`.

**Why it is dangerous:** Each instruction creates a layer, and layers are kept even if a later layer deletes the file. `ENV` values and build args are visible in `docker history` and `docker inspect`. Anyone who can pull the image (a registry with weak access, a leaked image, a teammate's laptop) can extract the secret.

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

Build with `docker build --secret id=npmrc,src=$HOME/.npmrc .`. Runtime secrets (database password, JWT key) are given to the container as environment variables by the platform at start time, not built into the image. More in [Infrastructure and Deployment](infrastructure-and-deployment.md).

**How to catch it:** Run `docker history --no-trunc <image>` and look for secrets. Check that `.dockerignore` exists next to every Dockerfile. Image scanners (e.g. Trivy) can detect secrets in layers.

## Verbose errors and stack traces in production

**Mistake:** The global error handler returns `err.message` or `err.stack` to the client, or a framework's debug error page stays on in production.

**Why it is dangerous:** Stack traces show library names and versions, file paths, class names and sometimes SQL with table and column names. Database errors can reveal whether a record exists or which constraint failed. This gives an attacker a map of the system and helps them shape injection attempts.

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

In Spring Boot, keep `server.error.include-stacktrace=never`, `server.error.include-message=never` and `server.error.include-exception=false` in the production profile (they are the defaults; the mistake is turning them on in a shared `application.yml`). The error body format is defined in the [REST API Design Guide](../api/rest/rest-api-design.md).

**How to catch it:** Add a test that forces an unhandled error and asserts the response has no `stack`, `exception` or SQL text. In review, search for `err.stack`, `e.getMessage()` and `err.Error()` written to responses.

## Debug and admin endpoints exposed

**Mistake:** Spring Boot Actuator with `management.endpoints.web.exposure.include=*`, Go `pprof` mounted on the public router, or Swagger UI and the OpenAPI document served on production without auth.

**Why it is dangerous:** These endpoints can return environment variables, heap dumps containing secrets and tokens, internal routes and full API schemas, and some can change runtime state. They give an attacker either the secrets directly or a precise map of the system.

```properties
# ❌ every Actuator endpoint over HTTP on the public port
management.endpoints.web.exposure.include=*
```

```properties
# ✅ only health/info, on a separate port that is not published
management.endpoints.web.exposure.include=health,info
management.server.port=8081
```

The details for Actuator, pprof, Swagger UI/OpenAPI, heap and thread dumps are in [Exposed Debug and Admin Endpoints](exposed-endpoints.md).

**How to catch it:** From outside the network, request `/actuator/env`, `/debug/pprof/` and `/swagger-ui.html` against production; all must return 404 or 401.

## Permissive CORS

**Mistake:** The browser rejects `Access-Control-Allow-Origin: *` together with credentials, so the developer "fixes" it by reflecting whatever `Origin` the request sends, while still allowing credentials.

**Why it is dangerous:** Reflecting the origin with credentials means **any** website can make authenticated requests with the user's cookies and read the responses. A user who visits a malicious page while logged in can have their profile, orders or tokens read silently. `*` without credentials is fine for truly public, read-only data; it is the combination with credentials that breaks the same-origin policy.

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

The same trap exists in Spring: `allowedOrigins("*")` with `allowCredentials(true)` throws at startup, and switching to `allowedOriginPatterns("*")` silences the error by allowing every origin. Use a list of exact origins. Also avoid naive checks like `origin.endsWith('example.com')`, which `evil-example.com` passes.

**How to catch it:** Send a request with `Origin: https://attacker.test` and check that the response has no `Access-Control-Allow-Origin` for it. In review, any CORS config built from the request origin or a wildcard pattern needs a justification.

## Default credentials

**Mistake:** Services run with the credentials from the quick-start guide: PostgreSQL `postgres/postgres`, RabbitMQ `guest/guest`, Keycloak or Grafana `admin/admin`, or a seeded application admin with a known password.

**Why it is dangerous:** Default credentials are public knowledge and are the first thing automated scanners try. "It is only on the internal network" stops being true the moment a port is published in `docker-compose.yml` or a firewall rule changes. One known admin password on an identity server gives control over every application that trusts it.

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

The `${VAR:?message}` form makes Compose fail if the variable is not set, so a forgotten value cannot fall back to a default. Generate long random passwords per environment; force a password change for seeded admin accounts.

**How to catch it:** Keep a deploy checklist of every service with a login (database, broker, IdP, dashboards) and confirm each has a unique, generated password. Scan the VPS from outside for open ports (`nmap`).

## Missing security headers

**Mistake:** The API or the static site sends no security headers, or a framework's defaults are switched off "because something broke".

**Why it is dangerous:** Without HSTS, a user on a hostile network can be downgraded to plain HTTP on first visit. Without `X-Content-Type-Options: nosniff`, browsers may treat an uploaded file as script. Without `frame-ancestors` (or `X-Frame-Options`), the app can be framed for clickjacking.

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

In Hono, use the built-in `secureHeaders()` middleware (`import { secureHeaders } from 'hono/secure-headers'`). For browser-facing headers such as Content-Security-Policy and how to set them in nginx for a React SPA, see [Frontend Security](frontend-security.md) and [Docker and Nginx Deployment](../frontend/react/docker-nginx-deployment.md).

**How to catch it:** `curl -sI https://app.example.com` in a post-deploy check, asserting the expected headers. Online header scanners give a quick overview.

## Secrets stored in plain text in the database

**Mistake:** API keys, SMTP passwords, webhook secrets or per-tenant integration credentials are kept as plain text in a settings table, because "the database is already protected". Sometimes the application's own bootstrap secrets end up there too.

**Why it is dangerous:** Databases are copied far more than people think: backups, dumps for debugging, read replicas, BI tools, staging restores. Every copy then holds working credentials for other systems, and a single SQL injection or a leaked backup becomes a breach of the payment provider, the mail account and every integrated customer system.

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

- The application's own secrets (database password, JWT key, provider keys) come from a secret store (HashiCorp Vault, AWS Secrets Manager, or Dokploy's environment settings for small projects) at startup. They are not in the database, and they are not in the repository.
- Runtime settings that are not secret (feature flags, thresholds, limits) can live in the database and be changed without a deploy. Bootstrap configuration (how to reach the database) cannot.
- Secrets that must be stored per tenant are encrypted with a key that is kept outside the database (a vault or KMS), so a database copy alone is useless. The Java example uses Google Tink's `Aead`; any authenticated encryption (AES-GCM) with a key from outside the database works the same way.
- Passwords of your own users are never encrypted; they are hashed, see [authentication-and-sessions](authentication-and-sessions.md).

**How to catch it:** Search the schema for columns named `*password*`, `*secret*`, `*token*`, `*api_key*` and check that each one is either a hash or ciphertext. Restore a backup in a test environment and look at what is readable.

## References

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
- [REST API Design Guide](../api/rest/rest-api-design.md)
