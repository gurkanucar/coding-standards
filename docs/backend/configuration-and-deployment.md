# Configuration and Deployment

🇬🇧 English | [🇹🇷 Türkçe](configuration-and-deployment.tr.md)

This doc covers where each kind of configuration lives, how environments are separated, and how a new version reaches production without dropping requests or breaking the database. The examples are Spring Boot, but the rules apply to any backend. The deployment platform itself (Docker Compose, managed through Dokploy, is the default) is chosen in [../architecture/technology-selection/deployment.md](../architecture/technology-selection/deployment.md); secret handling and production hardening are covered in [../security/secrets-and-configuration.md](../security/secrets-and-configuration.md) and [../security/infrastructure-and-deployment.md](../security/infrastructure-and-deployment.md). This doc does not repeat them.

## Quick checklist

- [ ] Bootstrap config (DB URL, ports) comes from the environment; secrets come from a vault or the platform's secret store, never from the database or git.
- [ ] Runtime-tunable values (feature flags, thresholds) may live in the database, with safe defaults.
- [ ] Configuration is validated at startup; a missing required value stops the app.
- [ ] Four environments: dev, test, uat, prod. Lower environments are as close to prod as possible.
- [ ] The service is stateless and logs to stdout.
- [ ] Graceful shutdown is on, and the platform's stop timeout is longer than the app's shutdown timeout.
- [ ] Deploys are rolling or blue/green, gated by a readiness check.
- [ ] App, server, Docker and DB connection all run in UTC; timestamps are stored as UTC and converted only at the edges.
- [ ] Migrations are backward compatible: expand, deploy, then contract in a later release.
- [ ] After every migration (and every manual SQL), PK, FK, unique constraints and indexes are verified.
- [ ] SQLite databases are backed up on a schedule with a WAL-safe method.

## Three kinds of configuration

Not every setting belongs in the same place. The question is: who changes it, how often, and what happens if it leaks?

| Kind | Examples | Where it lives | Changed by |
| --- | --- | --- | --- |
| Bootstrap config | DB URL, server port, broker host, pool size | Environment variables (Compose / Dokploy) | A deploy |
| Secrets | DB password, API keys, signing keys | Vault (HashiCorp Vault, AWS Secrets Manager) or the platform's secret store, injected as env vars | Rotation, never by hand in code |
| Runtime config | Feature flags, thresholds, limits, on/off switches for jobs | A database table, with defaults in code | An admin, without a deploy |

**Runtime config can live in the database.** Values that operations or product people need to change while the system is running (a feature flag, a report quota, a retry limit) are kept in a table and cached with a short TTL. A restart should not be needed to flip a flag.

**Bootstrap config and secrets never live in the database.** The app needs the DB URL and password to reach the database in the first place, so they cannot come from it. Secrets in a table are also readable by anyone with a DB dump or a read-only DB user; they belong in a vault.

```java
// Bootstrap config: bound from the environment and validated at startup
@Validated
@ConfigurationProperties(prefix = "app.mail")
public record MailProperties(
        @NotBlank String host,
        @Min(1) int port,
        @NotNull Duration timeout) {}
```

```java
// Runtime config: read from a table, cached briefly, with a safe default
public int maxReportsPerWindow() {
    return settingsCache.getInt("reports.max-per-window", 3);
}
```

Every runtime setting has a default in code. If the row is missing or the table is unreachable, the app keeps working with known behaviour.

## 12-factor basics

Three of the 12-factor rules matter most in practice:

- **Config comes from the environment.** The same image runs in every environment; only environment variables change. No `application-prod.yml` with real hosts and passwords baked into the image.
- **The service is stateless.** No user session, uploaded file or job state in local memory or on local disk. Sessions go to the DB or Redis, files to S3. Any instance can be killed or added at any time, which is what makes rolling deploys and scaling possible.
- **Logs go to stdout.** The app does not manage log files or rotation. Docker collects stdout and the platform ships it. Log format and content are covered in [observability.md](observability.md).

## Environments

There are four environments, each with its own database, credentials and config:

| Environment | Purpose | Data |
| --- | --- | --- |
| dev | Developers' shared integration environment | Synthetic, can be reset any time |
| test | QA and automated end-to-end tests | Synthetic, seeded by scripts |
| uat | Business users accept the release before prod | Production-like, anonymized |
| prod | Real users | Real |

**Lower environments should look like prod.** Same database engine and major version, same broker, same container image, same timezone, same reverse proxy. A bug that only appears in prod is usually a difference between environments that nobody wrote down. "It works on test" is only meaningful if test is built like prod.

Credentials are never shared across environments. A test environment that can write to the prod database is a prod environment.

## Graceful shutdown

When a new version is deployed, the old container gets `SIGTERM`. Without graceful shutdown, every request in progress fails and any job in progress is cut in half.

With graceful shutdown the app:

1. Reports "not ready" so the proxy stops sending new traffic.
2. Stops accepting new requests and lets in-flight requests finish, up to a timeout.
3. Stops schedulers and consumers, lets running jobs finish or hands them back (unacked messages return to the broker).
4. Closes the connection pool and exits.

```mermaid
sequenceDiagram
    participant P as Platform
    participant A as App
    participant X as Proxy
    participant B as Broker
    P->>A: SIGTERM
    A-->>X: readiness reports not ready
    X->>X: stop sending new traffic
    A->>A: finish in-flight requests (timeout-per-shutdown-phase 30s)
    A->>A: stop schedulers and consumers
    A-->>B: unacked messages return
    A->>A: close the connection pool and exit
    Note over P,A: if stop_grace_period (40s) ends first, Docker sends SIGKILL
```

```yaml
# application.yml
server:
  shutdown: graceful
spring:
  lifecycle:
    timeout-per-shutdown-phase: 30s
```

```yaml
# compose.yaml: the platform must wait longer than the app does
services:
  api:
    stop_grace_period: 40s
```

If `stop_grace_period` is shorter than the app's timeout, Docker sends `SIGKILL` first and the graceful shutdown never finishes. Docker's default is 10 seconds.

The same applies in Go: catch `SIGTERM` with `signal.NotifyContext` and call `http.Server.Shutdown(ctx)`, which stops accepting connections and waits for active requests.

Jobs that run longer than the shutdown window must be safe to interrupt: their state is in the database, and a restarted instance picks them up. See [async-jobs-and-messaging.md](async-jobs-and-messaging.md).

## Rolling and blue/green deployment

A deploy never takes the whole system down. Two strategies are acceptable:

- **Rolling:** instances are replaced one by one. Old and new versions serve traffic at the same time for a short while.
- **Blue/green:** the new version (green) is started next to the old one (blue), checked, and traffic is switched in one step. Switching back is just as fast.

Both depend on two things:

- **A readiness check.** Traffic goes to the new instance only after it reports ready (DB reachable, migrations applied, caches warm). Liveness and readiness are separate probes; see [observability.md](observability.md).
- **Old and new versions working against the same schema.** During a rolling deploy, both versions run at once; during blue/green, blue must keep working until the switch. This is why migrations must be backward compatible (see below).

```yaml
# compose.yaml: Docker marks the container healthy only when readiness passes
services:
  api:
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8081/actuator/health/readiness"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 30s
```

Platform options, replicas behind the proxy and when to move to a bigger setup are described in [../architecture/technology-selection/deployment.md](../architecture/technology-selection/deployment.md).

## Time and timezones

> **From the field:** Timezone mismatches are one of the sneakiest bug sources. A report shows yesterday's data, a scheduled job runs an hour off, a "created today" filter misses records. Everything works on a developer laptop and breaks on the server, because the laptop, the container and the database were in three different timezones.

**Rule: store UTC, convert at the edges.** Every layer (application, server OS, Docker container, database server and the DB connection) runs in UTC. Timestamps are stored and passed around as UTC instants. Conversion to a local time happens only at the edges: when the client displays a value, or when a business rule is explicitly defined in a local zone.

Concrete settings:

```dockerfile
# Container and JVM in UTC
ENV TZ=UTC
ENTRYPOINT ["java", "-Duser.timezone=UTC", "-jar", "/app/app.jar"]
```

```yaml
# application.yml: Hibernate reads and writes timestamps in UTC
spring:
  jpa:
    properties:
      hibernate.jdbc.time_zone: UTC
```

```sql
-- PostgreSQL: server and database default in UTC, timestamps with time zone
ALTER DATABASE app SET timezone TO 'UTC';

CREATE TABLE orders (
    id         uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);
```

```bash
# Host OS
timedatectl set-timezone UTC
```

In code:

- Use `Instant` (or `OffsetDateTime` in UTC) for points in time. Avoid `LocalDateTime` for anything that is an event time; it has no zone and silently takes the server's.
- In PostgreSQL use `timestamptz`, not `timestamp`.
- In Go, call `.UTC()` before storing or comparing, and set `TZ=UTC` in the container.
- The API sends ISO 8601 UTC with `Z` (`"2026-11-20T09:30:00Z"`), as defined in the REST guide [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md). The client converts to local time.
- When a rule is local by nature ("send the daily report at 09:00 Istanbul time", "the user's day"), store the zone ID (`Europe/Istanbul`) next to the data and convert explicitly. Do not rely on the server's zone.

## Backward-compatible migrations (expand and contract)

During a rolling or blue/green deploy the old version keeps running against the new schema. A migration that renames or drops a column the old version still uses breaks it in the middle of the deploy. The rule: **every migration must work with both the current and the previous version of the code.**

Split breaking changes into steps across releases:

1. **Expand:** add the new structure without removing anything. New columns are nullable or have a default.
2. **Deploy:** release code that writes to both (or to the new one) and reads the new one, falling back to the old one where needed. Backfill existing data.
3. **Contract:** in a later release, once no running version uses the old structure, drop it and add the final constraints.

Example: renaming `customers.full_name` to `display_name`.

```mermaid
flowchart LR
    subgraph RN["Release N"]
        direction TB
        V12["V12 expand<br/>ADD COLUMN display_name (nullable)"] --> V13["V13 backfill<br/>display_name = full_name"]
        V13 --> CODE["code writes both or the new one,<br/>reads display_name"]
    end
    subgraph RN1["Release N+1"]
        V14["V14 contract<br/>display_name SET NOT NULL<br/>DROP COLUMN full_name"]
    end
    RN -->|"no running version reads full_name"| RN1
```

```sql
-- V12 (release N): expand
ALTER TABLE customers ADD COLUMN display_name varchar(200);

-- V13 (release N): backfill; for large tables, do it in batches
UPDATE customers SET display_name = full_name WHERE display_name IS NULL;
```

```sql
-- V14 (release N+1): contract, after no running version reads full_name
ALTER TABLE customers ALTER COLUMN display_name SET NOT NULL;
ALTER TABLE customers DROP COLUMN full_name;
```

Points to watch:

- Never rename or drop a column in the same release that stops using it.
- `NOT NULL` is added only after the backfill, in the contract step.
- A large index on a busy table is created with `CREATE INDEX CONCURRENTLY` in PostgreSQL. It cannot run inside a transaction, so check how your migration tool handles it.
- Migrations are versioned files run by Flyway or Liquibase (or the stack's equivalent), never hand-run SQL on prod.

## Verify constraints after every migration

> **From the field:** After a migration, and especially after any SQL run by hand, check that the primary keys, foreign keys, unique constraints and indexes are really there. A missing unique constraint does not fail any test; it shows up months later as duplicate rows, and a missing index shows up as a slow page in production.

Many of the system's guarantees (idempotent consumers, one report per lesson, no duplicate e-mails) rest on a unique constraint, not on code. Verify them as part of the deploy, and keep these queries in the runbook:

```sql
-- Tables without a primary key
SELECT c.relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r' AND n.nspname = 'public'
  AND NOT EXISTS (
      SELECT 1 FROM pg_constraint p WHERE p.conrelid = c.oid AND p.contype = 'p');

-- Constraints of one table (p = PK, f = FK, u = unique, c = check)
SELECT conname, contype, convalidated
FROM pg_constraint
WHERE conrelid = 'reports'::regclass;

-- Indexes of one table
SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'reports';
```

`convalidated = false` means a constraint was added with `NOT VALID` and still needs `VALIDATE CONSTRAINT`. A cheap way to make this automatic is an integration test that runs all migrations on a fresh database and asserts the expected constraints exist; see [../testing/backend-testing.md](../testing/backend-testing.md). Schema design itself is covered in [persistence-and-queries.md](persistence-and-queries.md).

## SQLite backups

SQLite is fine for small services, but backups need care. In WAL mode, recent committed changes live in the `-wal` file until a checkpoint moves them into the main file. Copying only `app.db` while the app is running gives a backup that is missing data or is inconsistent.

**Rule: back up SQLite on a schedule, with a WAL-safe method.** Use the online backup API or `VACUUM INTO`, both of which produce a consistent single file while the database is in use:

```bash
# Consistent copy through SQLite's online backup API
sqlite3 /data/app.db ".backup '/backups/app-$(date -u +%Y%m%dT%H%M%SZ).db'"

# Or, from SQL (SQLite 3.27+)
sqlite3 /data/app.db "VACUUM INTO '/backups/app-$(date -u +%Y%m%dT%H%M%SZ).db'"
```

Run this from a scheduler (cron on the host, a Dokploy scheduled task, or an in-app scheduled job with a lock). Backups go off the server, are encrypted and are restore-tested; those rules are in [../security/infrastructure-and-deployment.md](../security/infrastructure-and-deployment.md).

## Release versioning

Every deployed build has a semantic version, and the version is derived from Conventional Commits. The rules are in [../git/versioning-and-commits.md](../git/versioning-and-commits.md).

## Related

- [../architecture/technology-selection/deployment.md](../architecture/technology-selection/deployment.md): Docker Compose and Dokploy, scaling tiers
- [../security/secrets-and-configuration.md](../security/secrets-and-configuration.md): secrets, `.env` files, production error output
- [../security/infrastructure-and-deployment.md](../security/infrastructure-and-deployment.md): ports, TLS, backups, resource limits
- [observability.md](observability.md): logs, health probes, metrics
- [async-jobs-and-messaging.md](async-jobs-and-messaging.md): jobs and consumers during shutdown
