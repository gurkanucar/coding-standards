# PocketBase Backend Standards

🇬🇧 English | [🇹🇷 Türkçe](pocketbase.tr.md)

Rules that apply to all my PocketBase projects. They were collected from what earlier projects taught (bugs hit in production and tests written against a throwaway PocketBase). Sections come in two kinds:

- **Standard:** applied in every project (version, structure, hook rules, settings, logs, email, security, deployment, backups, tests).
- **Catalog:** applied only if the feature is needed (sync, realtime, roles, messaging, moderation, social feeds). Do not turn these features on before the permission, quota and retention policies are defined.

In the text, `<app>` is the project's short name (`policygen`, `flowly` …).

---

## 1. Version policy: always the latest stable release

### Source addresses (moved off GitHub)

PocketBase **has left GitHub**. `github.com/pocketbase/pocketbase` was archived (read-only) on 26 October 2026. The last release on GitHub is **v0.40.6**; later releases (0.41+) are published **only at the new address**. Scripts, Dockerfiles and CI that fetch releases through the GitHub releases API or `github.com/.../releases/download/...` stay stuck on the old version; they must be updated.

| What | Address |
| --- | --- |
| Repository | https://ganigeorgiev.com/pocketbase/pocketbase |
| Releases | https://ganigeorgiev.com/pocketbase/pocketbase/releases |
| Release feed (Atom) | https://ganigeorgiev.com/meta/pocketbase/pocketbase/releases.atom |
| Binary download | `https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v<V>/pocketbase_<V>_<os>_<arch>.zip` |
| Questions/bug reports | **Discussions** in the repository; GitHub issues/PRs are no longer used |
| Documentation | https://pocketbase.io/docs/ (unchanged) |

At the time of writing (December 2026) the latest release is **v0.43.0** (30 November 2026). The documentation's own warning: until PocketBase 1.0 it is not recommended for "production critical" applications. That is why backups (§10) and version discipline are mandatory for critical data.

### Rules

- A **new project** always starts on the **latest stable release** of PocketBase. Check before starting:
  ```sh
  curl -s https://ganigeorgiev.com/meta/pocketbase/pocketbase/releases.atom \
    | grep -oE '<title>v[0-9.]+' | head -1 | sed 's/<title>v//'
  ```
- **Existing projects** are upgraded to the latest release, but an upgrade is always a **separate change** (its own commit/PR). PocketBase is not 1.0 yet and breaking changes arrive in minor releases. First read the ⚠️ items in the release notes (releases page or Atom feed), then run the tests (see §13) against the new version. If several releases are skipped, read the notes of every release in between.
- Using "latest" does not mean leaving the version **floating**. The Dockerfile pins the **exact number** of the latest release, so the same commit always produces the same image and upgrades are deliberate:
  ```dockerfile
  ARG PB_VERSION=0.43.0   # latest stable release at the time of writing; update when upgrading
  ARG TARGETARCH          # do NOT set a default: BuildKit fills in the platform
  RUN apk add --no-cache ca-certificates tzdata wget unzip \
   && wget -q -O /tmp/pb.zip \
        "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
   && unzip /tmp/pb.zip -d /pb && rm /tmp/pb.zip
  ```
- Do not give `ARG TARGETARCH` a default value (`=amd64`): it overrides BuildKit's automatic platform value, an amd64 binary lands on an ARM server and runs slowly under emulation (caught in Docker testing). Check: `docker exec <c> od -An -tx1 -j18 -N2 /pb/pocketbase` → `b7` arm64, `3e` amd64.
- The `./pocketbase update` command is only for container-less (systemd) installs. In Docker, do not update the running container in place; change `PB_VERSION` and rebuild the image.
- The binary used in local tests and the version in the Dockerfile must be **the same**. The JS SDK (`pocketbase` on npm) and the Dart SDK are also kept on the latest release and upgraded together with the server version.
- The same rule applies to side components: nginx, Mailpit, Flutter, Node and base images are used with the **pinned tag** of the latest stable release (not a moving tag like `stable`/`latest`). For example, install Flutter with `git clone --depth 1 --branch <latest-release>`; `ghcr.io/cirruslabs/flutter` may not host every release tag.

## 2. Project structure and naming

Working template: [`examples/pocketbase/`](https://github.com/gurkanucar/engineering-handbook/tree/main/examples/pocketbase). It contains `docker-compose.yml`, `docker-compose.local.yml`, `.env.example`, the backend Dockerfile, `entrypoint.sh`, `main.pb.js` + `lib/mail.js` with time zone and SMTP setup, the low-log migration and nginx. In a new project, copy it and replace the `myapp` placeholder with the project name: `grep -rl myapp . | xargs sed -i '' 's/myapp/<app>/g'` (`sed -i` on Linux). The template was tested end to end in Docker (PocketBase 0.43.0, two projects on the same shared network): isolation between projects, Mailpit, realtime/SSE, per-person rate limiting, restart/redeploy, 503 during a backend outage and the Istanbul time zone.

```
backend/
  Dockerfile               # PB_VERSION pinned, multi-stage build
  entrypoint.sh            # migrate up → superuser upsert → serve
  pb_migrations/           # schema + initial defaults (committed)
  pb_hooks/
    main.pb.js             # only route/hook wiring
    lib/                   # business rules: settings.js, mail.js, ...
  tests/                   # tests that run against a throwaway PocketBase
docker-compose.yml         # prod/test (ports: none)
docker-compose.local.yml   # local port publishing
.env.example               # all env keys, without values
```

- Custom routes live under `/api/<app>/...`. Error responses carry a machine-readable `code` field (`registration_disabled`, `plan_required`, `user_quota_reached`).
- Single-record settings record: collection `app_settings`, id `<app>config...` (**at least 15 characters**, e.g. `flowlyconfig001`).
- **Docker names are distinct in every project.** Compose services, network aliases, networks and volumes are named with the project prefix. Generic names like `pb`, `web`, `backend`, `mailpit` are not used.

  | Kind | Name |
  | --- | --- |
  | Services | `<app>-pb`, `<app>-web`, `<app>-mailpit` |
  | Backend alias used by nginx | `<app>-backend` (only on the private network) |
  | Private network | `<app>-net` |
  | Volume | `<app>_pb_data` |

  Why: all projects on the same Docker host join the shared proxy network (`dokploy-network`), and service names become DNS names there. If two projects both have `pb`, nginx's `pb` resolves to either one at random; requests intermittently go to **another project's database**.
- Do **not** set `container_name` or a fixed `name:` for networks/volumes. The test and prod of the same project collide on the same host. Compose already prefixes these with the project name.
- The test and prod of the same project share service names. They are kept apart because nginx reaches the backend **only through the alias on the private network**; see §11.

## 3. Hook and migration rules

- Schema and initial defaults in `pb_migrations`; business rules in `pb_hooks/lib`; HTTP and model hook wiring in `main.pb.js`.
- **Do not edit an applied migration.** To change a schema that is already in production, add a new migration (`col.fields.add(new Field({type: "bool", name: "..."}))`).
- **Automigrate:** in the prebuilt binary `--automigrate` is on by default; every collection change made in the dashboard produces a file in `pb_migrations`. So change the schema in the dashboard **locally**, review the generated file and commit it. Do not change the schema from the dashboard in prod: the file stays in the container, never reaches the repo, is lost on the next deploy and the schema drifts. In prod set `meta.hideControls=true` (hides the collection create/edit controls in the dashboard).
- Migrations do **not** overwrite the admin's preferences with defaults on every run; they only create the record/field if it does not exist.
- **Verify a migration without Docker:** run the local binary of the same version with a temporary `--dir`, `--migrationsDir`, `--hooksDir`. Errors show up on the first start.
- **Callbacks are isolated.** Every `routerAdd` / hook callback runs in its own VM; file-level `const`/`let`/helper functions are **not visible** inside the callback. The result is usually a generic `400 "Something went wrong"` that leaves no trace in the logs. Every callback makes its own `require(`${__hooks}/lib/x.js`)` call; constants are defined inside the module (top-level constants in a module are fine).
- `e.json(...)` does not return a useful value. A helper that writes an error response should return a boolean meaning "I wrote the response"; otherwise two responses get written one after the other.
- Work that must happen only after a successful commit (email, external HTTP, realtime signal) goes in `onRecordAfterCreateSuccess` / `onRecordAfterUpdateSuccess` or in code after the transaction. Do not wait on network/SMTP inside a transaction.
- Use `e.app` or the transaction app per operation; do not write through the global `$app` from inside a transaction. Writes go inside `$app.runInTransaction`.
- Request hooks and model hooks do not have the same scope: a seed/custom route that uses `app.save()` does not pass through the client request hook. Put invariant rules in the model/DB layer; code the superuser exception explicitly.
- `findFirstRecordByFilter` **throws** if there is no record; handle it with `try/catch`.
- No `setTimeout`/`setInterval` inside handlers (concurrent execution is not supported). Modules loaded with `require()` use a shared registry; do **not mutate** module-level state (no caches/counters).
- Time limit for a DB operation that may take long (v0.43+): `$app.withContext(new TimeoutContext(10)).save(record)`. Go-side methods like `SaveWithContext` were removed in 0.43; in projects with a Go extension use `app.WithContext(ctx).Save(m)`.
- For a generic JSON payload use a `text` field + `JSON.stringify/parse` instead of a `json` field; in goja `record.get("jsonField")` returns a raw type.
- **In a `required` number field, 0 counts as empty.** If 0 is a valid value (`max_users=0` = unlimited), do not make the field `required`; do make number fields with a minimum ≥1 `required`.
- Bind filter variables with `{:param}` / `$dbx`; do not concatenate input into SQL or filter expressions.

## 4. Live application settings (`app_settings`)

Every project has a single-record `app_settings` collection for operational settings that need no restart. All API rules are `null` (superuser only); create/delete are blocked. It is edited in the dashboard via `/_/` → Collections → `app_settings`.

**Base fields present in every project:**

| Field | Default | Behaviour |
| --- | --- | --- |
| `registration_enabled` | `true` | Turns email sign-up and OAuth sign-in that creates a new user on/off. Existing users can still sign in. |
| `max_users` | `0` | Upper limit on total users; **0 = unlimited**. Does not touch existing users. |
| `<feature>_enabled` | per product | Flag to pause the main expensive operation (e.g. `generation_enabled`); while off, 503 + `code`. |

**If there is an email queue:** `mail_queue_enabled` (`true`), `mail_batch_size` (`100`, 1–500), `mail_max_attempts` (`5`, 1–10), `mail_sent_retention_days` (`3`, 1–90), `mail_failed_retention_days` (`7`, 1–90).

Rules:

- `lib/settings.js` reads from the DB on every operation; no module-level snapshot or indefinite cache. Request settings apply on the next request, cron settings on the next run.
- Closing registration and the quota are enforced **on the server**: inside `onRecordCreateRequest(..., "users")` with `ForbiddenError("registration_disabled")` / `user_quota_reached`. Hiding it in the UI is not protection; new OAuth users are checked too.
- `max_users` is also protected by a SQLite `BEFORE INSERT` trigger; parallel sign-ups cannot exceed the quota. A superuser's direct insert is exempt from `registration_enabled`, not from `max_users`.
- Do not silently turn a settings read error into an "enabled" assumption; stop the operation with an error.
- Only the needed part is exposed to the client: `GET /api/<app>/config` → `registration.enabled/open/reason`, feature flags, app URL, the payment provider's **public** token; `Cache-Control: no-store`. User counts, queue settings and secrets are never returned.
- When adding a new setting, these come with it: range validation, server check, superuser-only access, a safe default, a live-change test.
- Log settings are not copied into `app_settings`; the single source is PocketBase Settings (§5).

## 5. Logs, retention and disk — default: minimal

For performance and disk, the **default is minimal logging**. It is raised temporarily while debugging and returned to the default when done. Every project applies these in its first migration; the bootstrap does not undo later changes made in the dashboard.

| Layer | Default | If needed |
| --- | --- | --- |
| PocketBase request logs (`/_/` → Settings → Logs) | `minLevel=4` (**WARN**), `maxDays=3`, `logIP=false`, `logAuthId=false` | Temporarily `minLevel=0` (INFO) / `-4` (DEBUG); `maxDays=0` turns log storage off completely |
| PocketBase process | `serve` **without `--dev`** (dev mode writes all SQL to stdout) | `--dev` only locally |
| Docker stdout/stderr | `local` driver, `max-size: 10m`, `max-file: 3` | — |
| Nginx | `access_log off`, `error_log ... warn` | Temporary access log |
| Email queue | sent 3 days, failed 7 days; `pending/sending` are not deleted | `app_settings` |
| Application code | `logger().warn/error` only for real problems; no INFO inside loops or on the success path | — |

```js
// pb_migrations/xxxx_log_defaults.js
migrate((app) => {
  const s = app.settings()
  s.logs.minLevel = 4
  s.logs.maxDays = 3
  s.logs.logIP = false
  s.logs.logAuthId = false
  s.rateLimits.enabled = true
  s.batch.enabled = false
  app.save(s)
}, () => {})
```

```yaml
# docker-compose.yml — every service
logging:
  driver: local
  options: { max-size: "10m", max-file: "3" }
```

- Levels: DEBUG=-4, INFO=0, WARN=4, ERROR=8. Logs are batch-written to a separate `auxiliary.db` file; v0.42+ automatically runs `VACUUM` on `auxiliary.db` after large log deletions. Harmless network disconnects are at INFO and do not show up under the WARN default.
- Never written to logs: passwords, tokens, file tokens/URLs, email bodies, message content, recipient addresses. On an SMTP error the queue id + attempt count are logged; the details are in the admin-only `last_error` field.
- **Business data is not logs:** payment idempotency records, publishing history, consent records and audit records are not part of general log cleanup; a separate retention decision is made for each.
- Retention deletes rows but the SQLite file does not shrink right away (free pages are reused). Do not delete the live `.db`/WAL file by hand; if physical shrinking is needed, `VACUUM` with a verified backup during planned maintenance. The Docker log setting does not retroactively fix the grown logs of old containers; it takes effect on the next deploy.

## 6. Email: real SMTP or Mailpit (`APP_ENV`)

SMTP is configured from **env**, not from the dashboard; `onBootstrap` writes it into PocketBase Settings on every start (`lib/mail.js` → `applyFromEnv`). Mail changes made by hand in the dashboard are overwritten on the next start.

| `APP_ENV` | Behaviour |
| --- | --- |
| `test` | **All** emails go to Mailpit (`MAILPIT_HOST`, default `<app>-mailpit:1025`, no auth/TLS). Nothing reaches a real recipient. UI on `8025`. |
| other | If `SMTP_HOST` is set, real SMTP: `SMTP_PORT` (587), `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS` (`true` = 465 implicit TLS). If empty, SMTP is off; nothing is sent, requests are recorded. |

Sender: `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME`.

```js
// main.pb.js
onBootstrap((e) => {
  e.next()
  try { require(`${__hooks}/lib/mail.js`).applyFromEnv(e.app) }
  catch (err) { e.app.logger().error("SMTP setup failed", "error", String(err)) }
})
```

- The Mailpit service has `profiles: ["test"]`; **`APP_ENV=test` and `COMPOSE_PROFILES=test` are set together**.
- Give Mailpit a project-specific alias; do not leave the inbox domain open to everyone (basic-auth). Locally `8025:8025`.
- Sending helpers **do not throw** when SMTP is off or fails: `sendText(app, to, subject, text, replyTo)` returns a boolean and writes `logger().warn`. An in-request notification never fails the request.
- For multiple sends or sends that need retrying: write to `mail_queue` in the transaction and let a cron (once a minute, ~50 s budget per run) deliver. If the status cannot be written after SMTP, a message may be delivered again; do not describe the system as "exactly once".
- In test mode, use the fixed `inbox@test.local` for notifications whose recipient may be empty.
- Verification: start with `APP_ENV=test`, produce an email, check `total` and the recipient with `curl -s localhost:8025/api/v1/messages`.

## 7. Access and security

- `null` API rule = superuser only; `""` = public. Write the **five rules** of every new collection deliberately; the default is `null`, open up as needed.
- `owner`, `role`, `plan`, subscription ids, counters, publishing snapshots and status fields cannot be written from the client. E.g. `users.plan`: `createRule = "@request.body.plan:isset = false"`, `updateRule = "id = @request.auth.id && @request.body.plan:isset = false"`. An update that fails the rule returns **404**. A select field has no default; treat empty as `free`.
- Complex operations go in a custom route (`$apis.requireAuth("users")`); ownership/scope is decided on the server inside the route. Admin triggers use `$apis.requireSuperuserAuth()`. Hiding a button in the UI is not authorization.
- Input limits on every route: size, batch count (e.g. 200 changes, 8000 characters); write nothing until everything is validated.
- **Rate limiting:** turn on the built-in rate limiter (`rateLimits.enabled`, Settings → Application). Starting rules: `*:auth` 2 requests/3 s, `*:create` 20/5 s, `/api/batch` 3/1 s, `/api/` 300/10 s. Add separate rules for expensive custom routes.
- **Real client IP:** `trustedProxy.headers` is empty by default. In that state PocketBase sees every user as nginx's IP and the **rate limit is shared by everyone**: after one person makes 2 failed logins, everyone gets 429 (caught in Docker testing). The chain is set up like this:
  1. nginx trusts the `X-Forwarded-For` coming from Traefik only from Docker internal networks: `set_real_ip_from 10.0.0.0/8; 172.16.0.0/12; 192.168.0.0/16`, `real_ip_header X-Forwarded-For`, `real_ip_recursive on`.
  2. nginx writes `proxy_set_header X-Real-IP $remote_addr`.
  3. PocketBase, in a migration: `trustedProxy.headers = ["X-Real-IP"]`, `useLeftmostIP = false`.

  In testing, client A got 429 after exceeding the limit while B was unaffected; adding a fake IP to the left of `X-Forwarded-For` was not enough to bypass the limit. This trust only holds when PocketBase is reached **only through nginx**. If it is exposed directly on a separate API domain, the client can send the `X-Real-IP` header itself.
- **Superuser IP restriction** (v0.38+, strongly recommended): put the admin IPs/CIDRs in `superuserIPs`. If you lock yourself out, reset it from the console with `./pocketbase superuser ips`.
- **Superuser MFA:** turn on MFA + OTP in the `_superusers` collection.
- **Settings encryption:** the SMTP password and S3 keys are stored as plain JSON by default. Generate a random 32-character `PB_ENCRYPTION_KEY` and start with `serve --encryptionEnv=PB_ENCRYPTION_KEY`. If the key is lost, the settings cannot be read; keep the key in a secrets manager.
- **Batch API** (`batch.enabled`) stays off unless needed; if turned on, set `maxRequests`, `timeout` and `maxBodySize` limits.
- Auth: set the email verification and OAuth redirect URLs for the prod domain; do not keep token lifetimes needlessly long.
- **v0.42+ behaviour:** **every** request with an unknown or expired `Authorization` token returns 401 (it used to be silently ignored). The client must clear the auth store and redirect to login on every 401; "public" requests carrying an invalid token now get 401 too.
- Secrets live in env or protected Settings; they never go into the repo, screenshots or logs. Demo forms do not produce real data/sends.
- Payment webhooks verify the signature and are **idempotent by event id** (event table with a unique index). Do not blindly retry money/sign-up/delete/publish POSTs on the client.

## 8. Performance and scale

- Indexes on frequently filtered/sorted fields (owner, scope, `created`); uniqueness rules as unique indexes in the DB.
- Pagination on growing collections; no unbounded `getFullList` / `findRecordsByFilter`. Use `skipTotal=1` on list queries (when the total count is not needed) — `COUNT` is expensive on large tables.
- No N+1: fetch related data with `expand` or a batched query.
- Files: `maxSize` and `mimeTypes` limits; S3-compatible storage for many files/large volumes; limit thumbnail sizes to the ones actually used.
- Long jobs run in cron/a queue, not in the request; cron jobs run in batches with a time budget.
- The log defaults (§5) are a performance setting: writing request logs means an extra SQLite write on every request.

## 9. Cron and scheduled jobs

- Define with `cronAdd`. PocketBase cron is **UTC by default** (the container's `TZ` variable does not affect cron). Standard: all projects use **Turkey time** (`Europe/Istanbul`):
  ```js
  onBootstrap((e) => {
    e.next()
    e.app.cron().setTimezone(new Timezone("Europe/Istanbul"))
  })
  ```
  Tested with 0.43.0: at 08 UTC the expression `* 11 * * *` fired. This setting also moves system crons (log cleanup, backups) to Turkey time.
- If `new Timezone(...)` cannot find the time zone it **silently falls back to UTC**. The `tzdata` package must be installed in the Alpine image; the container also gets `TZ=Europe/Istanbul` (for log and `date` times).
- Date fields in records (`created`, `updated`, date fields) are always stored in **UTC** in PocketBase. Do not change this; conversion to Turkey time happens in the client or at display time. For day-bounded queries like "today", compute the boundary in Istanbul time and convert it to UTC.
- System crons (`__pbLogsCleanup__` etc.) and your own crons show up in the dashboard under Settings → Crons; they can also be triggered by hand from there.
- External requests: `$http.send({url, method, timeout})`, response in `res.json`. Validate first, then write; a failed fetch does not corrupt the previous data.
- In addition to the daily job, a light **watchdog cron** that makes up for a missed run, trying at most once an hour; on first install it also fills in the initial data.
- The external address can be changed through env in tests (e.g. `FX_API_BASE`) and tried against a fake HTTP server.
- A manual trigger endpoint for admins: `$apis.requireSuperuserAuth()`.

## 10. Backups

- PocketBase's built-in backup is turned on: Settings → Backups → daily cron (e.g. `0 3 * * *`), `cronMaxKeep=7`, and if possible **S3-compatible external storage** (if the backup stays on the same disk, a lost disk takes the backup with it).
- Backups contain personal data: restrict access, define the retention period.
- The documentation recommends a different strategy for `pb_data` of 5 GB+ (the built-in backup zips the whole directory). In a growing project, consider a continuous/snapshot backup suited to SQLite (e.g. Litestream or volume snapshots).
- A backup does not count as a backup until **a restore has been tried**: periodically restore it into a throwaway PocketBase and check that it starts and that sample data is there.
- Take a manual backup before a large schema migration or a version upgrade.

General backup rules: [Infrastructure and Deployment](../../security/infrastructure-and-deployment.md).

## 11. Deployment (Docker / Compose / Dokploy)

General Docker Compose + Dokploy setup: [Deployment](../../architecture/technology-selection/deployment.md).

The request path of one app, as described in the rules below:

```mermaid
flowchart LR
  U["Browser"] --> T["Traefik (Dokploy)"]
  T -->|"app domain"| N["nginx / web :80"]
  N -->|"/api, /_/"| B["#lt;app#gt;-backend alias on #lt;app#gt;-net"]
  B --> PB["PocketBase :8090"]
  PB --> V[("pb_data (persistent volume)")]
  T -.->|"separate API domain (optional)"| PB
```

- **entrypoint:** `migrate up` → (if env is set) superuser upsert → `serve`:
  ```sh
  ENC=""
  [ -n "$PB_ENCRYPTION_KEY" ] && ENC="--encryptionEnv=PB_ENCRYPTION_KEY"
  COMMON="--dir=/pb/pb_data $ENC"
  /pb/pocketbase migrate up $COMMON --migrationsDir=/pb/pb_migrations
  if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
    /pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" $COMMON
  fi
  exec /pb/pocketbase serve --http=0.0.0.0:8090 $COMMON \
    --migrationsDir=/pb/pb_migrations --hooksDir=/pb/pb_hooks
  ```
  **`--encryptionEnv` is passed to every command**, not just `serve`. On the first start `serve` encrypts the settings. On the next start, if `migrate up` runs without the key it exits with `invalid settings db data or missing encryption key` and the container enters an endless restart loop. The first deploy works, **the second deploy or a restart blows up** (caught in Docker testing).
  `PB_ADMIN_*` have no values in `.env.example`; the real values are in the Dokploy Environment.
- **Healthcheck:** `wget -qO- http://127.0.0.1:8090/api/health || exit 1`. Health=200 does not mean every business flow works; try the main flow after a deploy as well.
- `pb_data` on a persistent volume; do not give volumes and networks a fixed `name:` shared across environments.
- **Resource limits:** `GOMEMLIMIT` (e.g. ~80% of the container limit, `GOMEMLIMIT=400MiB`) is a soft memory limit and reduces OOMs. Open file limit at least 4096 (`ulimits: nofile: 4096`); a "Too many open files" error is the sign of this.
- **PocketBase has no official Docker image;** we use our own Dockerfile (§1).
- **One app, one domain:** the domain is given only to the user-facing service (nginx/web, port 80); nginx forwards `/api` and `/_/` to PocketBase (webhooks included). If a separate API domain is needed, it points to the PocketBase service, container port **8090** (wrong port → every request 502). Do not publish `ports:` in Compose; use `docker-compose.local.yml` for local.
- **Network isolation:** when different projects, or the test and prod of the same project, run on the same host, service names can collide on the shared proxy network; requests intermittently go to the wrong database. Two measures are applied together:
  1. All names carry the project prefix (§2).
  2. The nginx upstream uses only the `<app>-backend` alias defined on the project's private `<app>-net` network, not the service name.

  This problem is not solved by a healthcheck or `start-first`.
- **nginx:**
  - `resolver 127.0.0.11` + `proxy_pass` with a variable: it starts even when the backend is missing and recovers later; during a backend outage `/api` returns 503 JSON + `Retry-After: 5`.
  - For `/api/`: `proxy_http_version 1.1`, `proxy_set_header Connection ""`, `proxy_buffering off`, `proxy_read_timeout 1h` (needed for realtime/SSE).
  - `client_max_body_size` consistent with the PocketBase file limit.
  - If SPA files (`main.dart.js`, wasm, `assets/`) are not content-hashed, do not give them a long `expires`: use `no-cache` + ETag and a content hash in the URL (`?v=`). Otherwise users stay on the old version after a deploy.
- **Build output is produced in the image.** Do not `COPY` a `build/` folder that is not in Git; CI/Dokploy builds from a clean clone. Use a multi-stage Dockerfile.
- A Compose deploy recreates the container; in between, the Traefik router can disappear and return **404** for a short time. Do not attempt zero-downtime by sharing the SQLite volume between two backends; `start-first` is only for a stateless frontend/gateway. This setup is not a zero-downtime claim.

## 12. Environment variables (standard set)

| Variable | Purpose |
| --- | --- |
| `APP_ENV` | `test` → Mailpit; other → real SMTP |
| `COMPOSE_PROFILES` | If `test`, starts the Mailpit service |
| `APP_URL` | Email links, OAuth redirect, config response |
| `APP_NAME` | App name shown in emails (`meta.appName`; if empty, "Acme" is shown) |
| `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD` | Superuser upsert |
| `PB_ENCRYPTION_KEY` | Settings encryption (32 characters), with `--encryptionEnv` |
| `GOMEMLIMIT` | Go soft memory limit |
| `TZ` | `Europe/Istanbul` (logs/`date`; for cron also `setTimezone`, §9) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS` | Real SMTP |
| `MAILPIT_HOST` | Test email target |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | Sender |
| Provider-specific secrets | Payment/API keys; only in the Dokploy Environment |

Storing secrets: [Secrets and Configuration](../../security/secrets-and-configuration.md); environments and configuration: [Configuration and Deployment](../configuration-and-deployment.md).

## 13. Testing and verification standard

- Every project has tests under `backend/tests/` that start a PocketBase binary of **exactly the version in the Dockerfile** with a temporary data folder and exercise it over HTTP (`python3 backend/tests/<x>.py /path/to/pocketbase`). At the end a test cleans up only its own temporary data; it sends no email to the outside.
- Minimum coverage:
  - The migration runs on a clean DB and **a second time**; the admin's preferences are preserved.
  - Closing/opening registration, and an exact quota with `max_users` under parallel sign-ups (e.g. 12 concurrent).
  - A normal user cannot write protected fields (`role`, `plan`, `owner`) and cannot access another user's data.
  - Feature flags, queue pause/batch/retry/retention, log setting changes.
  - Every custom route is called at least once (callback isolation errors only show up at runtime).
- Real OAuth and payment flows are tested separately in the provider's test/sandbox environment.
- On a version upgrade, all tests run again with the new binary.
- After a deploy: `/api/health` + the main business flow + email delivery (if any).

General backend testing rules: [Backend Testing](../../testing/backend-testing.md).

---

## Catalog: designs to apply when needed

### K1. Offline-first generic sync store

A single `sync_records` collection: `scope` (`u:<user>`, `w:<workspace>`), `tbl`, `cid` (client id), `payload` (text/JSON), `client_updated` (ms), `deleted`, `rev`; `UNIQUE (scope, tbl, cid)` and a `(scope, rev)` index. All API rules `null`; only the `/api/<app>/sync` routes read/write.

- `rev` is assigned inside the transaction as `MAX(rev)+1`; this is the pull cursor. `updated` is not used as the cursor because ms values can collide.
- Conflicts: last writer wins per record, the server wins on ties; a losing write gets the winning record back in the response.
- The plan lock is an `app_settings` flag (e.g. `sync_requires_pro`); while on, the server returns 403 `plan_required`.
- Once workspaces are added, the cursor must be kept **per scope**; a global counter leaves the old records of a workspace joined later behind the cursor.

### K2. Realtime signal on rule-locked data (SSE)

A client cannot subscribe to a collection whose rules are `null`; polling lags by 30–60 s. Solution: **a custom topic that carries no data**. The server only says "this scope changed up to this `rev`"; the client pulls from the permission-checked sync endpoint.

```mermaid
sequenceDiagram
  participant A as Writing client
  participant S as PocketBase /api/#lt;app#gt;/sync
  participant B as Subscribed client
  B->>S: pb.realtime.subscribe('#lt;app#gt;/sync')
  A->>S: push records
  S->>S: rev = MAX(rev)+1 inside the transaction
  S-->>B: after commit: scope and rev only, no data
  alt own scope and rev > cursor
    B->>S: pull from the permission-checked sync endpoint
    S-->>B: changed records
  end
  Note over S,B: on every reconnect (PB_CONNECT) the client runs sync once
```

- **Client:** `pb.realtime.subscribe('<app>/sync', cb)`; message `{scope, rev}`; sync if it is the client's own scope and `rev > cursor`. Unsubscribe on logout. As a fallback, infrequent polling (e.g. 3 min).
- Since v0.38.2, realtime connections live at most **30 min**, idle or not; the SDK reconnects and the `clientId` changes. Run sync once on every reconnect (`PB_CONNECT`), so signals sent in between are not missed.
- **Server:** after the transaction completes and at least one record has been accepted, compute the recipients and send only to their clients:
  ```js
  const msg = new SubscriptionMessage({ name: "<app>/sync", data: JSON.stringify({ scope, rev }) });
  const clients = $app.subscriptionsBroker().clients();
  for (const id in clients) {
    const c = clients[id];
    if (!c.hasSubscription("<app>/sync")) continue;
    const auth = c.get("auth");
    if (auth && users.indexOf(auth.id) >= 0) c.send(msg);
  }
  ```
- Broadcasting to everyone and filtering on the client leaks scope information. A notification error does not fail the sync (`try/catch` + `warn`). A stale push produces no signal.
- Cost is O(connected clients); at very large scale a user-id → client index is needed. Proxy settings in §11.
- Test: `GET /api/realtime` → `clientId` from `PB_CONNECT`; `POST /api/realtime {clientId, subscriptions}` (204); push as another user and read the stream. The user's own device receives it, a stranger does not, a stale push produces no signal.

### K3. Roles, permissions and tenant boundaries

A role is a short group of operations; the final decision is made on the server from **operation permission + record scope + current user state** (`reports.review`, `content.hide`, `users.suspend`, `roles.manage`, `messages.review_reported` …).

| Identity / role | Boundary |
| --- | --- |
| Anonymous | Explicitly public data and sign-up/sign-in. |
| Member | Own records and resources they are an active member of; cannot write sensitive fields. |
| Moderator | Reviewing reports and defined actions within their authorized scope; does not manage roles/payments/infrastructure. |
| App admin | Explicitly granted management permissions; reading private messages is a separate permission and scope decision. |
| Tenant/group owner | Membership and ownership within their own tenant/group; not a platform admin. |
| PocketBase superuser | Infrastructure management; separate from app roles, never given to the frontend. |

- Single tenant: `users.role`; multi-tenant: a `(tenant, user, role, status)` membership record. Do not merge the global role and the tenant role into the same field.
- `role`, `banned`, `owner`, `tenant`, approval and counter fields are closed to the client (field rule + route validation together).
- `tenant_id`, `user_id`, `conversation_id` coming from the client are not trusted; load the target on the server and verify the relationship and that the child record belongs to the same tenant.
- Changing a role is a separate management operation: actor permission, assignable roles, scope, limit on raising one's own permissions. The last owner/admin cannot be removed.
- 401 = no auth; 403 = no permission; a consistent 404 for private records whose existence must be hidden.
- Hiding menus, route guards, random IDs and signed URLs are not authorization on their own. The same scope applies on list, detail, export, file, realtime and batch paths.

### K4. Bans, suspensions and blocking

- `banned`, `suspended_until`, `muted_until` mean different things; read/write/login/session behaviour is defined separately for each.
- A banned person does not keep their permissions just because the JWT has not expired; sensitive operations check the current state.
- Blocking only non-GET requests does not stop private reads; a full ban covers reads and realtime too.
- A block is enforced on the server in messages, notifications, feed, search and matching, and in both directions for one-to-one.
- When a membership/role is revoked, realtime subscriptions, file permissions and the client cache are re-validated.
- The reason, duration and actor of a sanction are recorded.

### K5. Messaging data model

| Collection | Responsibility / index |
| --- | --- |
| `conversations` | `type=dm/group`, title, owner, `only_admins_post`, last activity; unique on the sorted user pair for DMs. |
| `conversation_members` | Conversation, user, group role, status, read cursor; `(conversation, user)` unique. |
| `messages` | Conversation, server-assigned sender, content/type, edited/deleted; `(conversation, created, id)`. |
| `message_votes` | `(message, user)` unique. |
| `message_reactions` | Unique key per product rule. |

- The same membership check in DMs and groups. Send/edit/delete/mark-read go through custom routes; direct collection writes are closed, reads require active membership.
- On send: session, current membership, ban/block, `messages_enabled`, group write permission, size and rate limit. The sender and the last-message summary are set on the server.
- Edit/delete depend on the sender + a time window. Soft delete, physical delete and evidence retention are separate operations.
- The read cursor cannot go backwards; `(created, id)` for equal times.
- `(sender, client_message_id)` unique for retries; a retry does not produce a second message/notification.
- Pagination: cursor/keyset; if offset is used, deduplicate in the UI.

### K6. Private files, polls and reactions

- Attachments: a `protected` file field + a read rule tied to membership; a random name is not privacy, test it.
- File tokens are short-lived; tokens/URLs/content never go into logs. Thumbnail requests are permission-checked too.
- `mimeTypes`, size/count and total size limits; content validation. A cleanup job for orphaned uploads.
- JSON and multipart are separate; no expensive file processing before the membership check.
- Votes and reactions are separate records + a unique index; the option/emoji allow-list lives on the server. Batched queries, no N+1.

### K7. Reports and moderation

- `reports`: `reporter`, `target_type`, `target_id`, `reason`, a bounded `note`, server-assigned `status`, `assigned_to`, `handled_by`, `resolved_at`.
- Allow-lists for target type/reason, note length, a `(reporter, target_type, target_id)` repeat policy + unique, a daily quota (live setting; if an exact quota is needed, DB protection against races).
- Verify that the target exists and is accessible to the reporter (membership in DMs and groups).
- Explicit transitions: `open → in_review → resolved/dismissed`; a closed report is not processed again, a concurrent second action is rejected.
- `dismiss`, `hide`, `delete`, `mute`, `suspend`, `ban` are separate operations. The number of reports alone is not a reason for an automatic ban.
- On resolution, permission, scope, action and current state are re-validated; status + audit/outbox in the same transaction, the notification from the queue after commit. Bulk closing is idempotent.
- A user only sees the status of their own reports.

### K8. Admin review is separate from normal reading

- Routes like `/api/admin/reports/{id}/context`; auth, permission and report/tenant scope on every call.
- Default access is limited to the report + the necessary context; broad review is a separate, justified and audited permission.
- Review does **not change** membership, `read_at`, unread, typing/online or read receipts.
- Explicit capabilities in the response such as `can_post=false`; mutation routes keep their own checks.
- The server finds the page of an old target message; the `conversation` and `message` match is verified.
- No automatic realtime subscription is opened for review; explicit refresh is used.

### K9. Admin audit records

- For role, ban, hide, report resolution and private content review: actor, permission/scope, action, target, justification, time, operation id.
- Audit is closed to normal users and created on the server. Passwords, tokens and full message history are not copied.
- Audit retention is separate from technical log retention; the WARN/3-day log setting does not delete audit records.
- Read audits are volume-controlled; they do not turn into an unbounded request log.

### K10. Notifications, realtime and social feeds

- The server produces notifications (trigger/outbox); a user only reads/marks/deletes their own. Target, tenant and block checks come first; repeats are prevented with a `dedupe` key.
- Identity/scope is verified on custom topics; the payload goes only to authorized clients (see K2).
- In busy feeds, user/conversation/counter topics instead of per-row subscriptions; measure the load in the project.
- Ids/versions on events; sync with a snapshot after reconnect.
- Unique rules: like `(user, target)`, follow `(follower, followed)`, normalized username, sorted pair for matches.
- Counters and last-activity summaries stay correct on create/edit/delete/membership change; counters coming from the client are not saved; a reconciliation job if needed.
- Seed data is idempotent, does not touch real users, produces no notification side effects; schema errors are not swallowed by a generic `catch`.

### K11. Live setting names for catalog features

| Setting | Behaviour |
| --- | --- |
| `messages_enabled`, `group_messages_enabled` | Pause new message/group operations. |
| `max_message_length`, `max_attachments`, `max_attachment_mb` | Text and upload limits. |
| `reports_enabled`, `max_reports_per_day` | Report intake and quota. |
| `comments_enabled`, `likes_enabled`, `replies_enabled` | Social interaction. |
| `notifications_enabled`, `push_enabled` | Notification delivery. |
| `max_posts_per_day`, `max_groups_per_user`, `max_group_members` | Spam/resource limits. |
| `moderation_review_enabled`, `message_edit_window_minutes` | Review and edit policy. |
| `audit_retention_days`, `report_evidence_retention_days` | Retention separate from logs. |

### K12. Tests for catalog features

- Permission matrix: anonymous, member, member of another tenant, group admin, moderator, admin, user whose permission was later revoked.
- Role/ban/tenant/sender field injection; cross-access via list, detail, file, realtime, export, batch.
- In messages: membership, block, mute, flag, attachment size, concurrent limit/idempotency.
- In reports: own content, a conversation the user is not a member of, repeats, quota, wrong target type, mismatch, invalid transition.
- Before/after review: membership, read watermark, unread and notifications unchanged; audit record created.
- Messages with equal timestamps, the page of an old target message, a deleted target, two moderators resolving at the same time.
- Seed and load tests on a disposable local DB; no real SMTP/notifications triggered.
