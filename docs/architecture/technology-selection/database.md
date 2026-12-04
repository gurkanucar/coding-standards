# Database

🇬🇧 English | [🇹🇷 Türkçe](database.tr.md)

This document covers which database a new project uses. **PostgreSQL is the default.** Simple, small projects may use **SQLite in WAL mode** instead. NoSQL databases are not a default; they are added only for a proven special need. Caching and search engines are a separate decision: see [cache-and-search.md](cache-and-search.md).

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small, simple | SQLite (WAL mode) | No server to run, one file to back up, fast enough for one server with modest writes |
| Small, any other case | PostgreSQL | The default; no migration later |
| Medium | PostgreSQL | Concurrent writes, many app instances, rich features, standard tooling |
| Large | PostgreSQL (with replicas, pooling, partitioning as needed) | Scales far with the same engine; NoSQL only next to it for a proven special need |

## Default choice and why

- **PostgreSQL by default.** It is a mature relational database with strong transactions, real concurrency for reads and writes, and features that remove the need for extra systems early on: `JSONB` for semi-structured data, full-text search, materialized views, `LISTEN/NOTIFY`, and `SELECT ... FOR UPDATE SKIP LOCKED` for a database-backed queue (see [messaging.md](messaging.md)). Extensions such as PostGIS and pgvector cover geospatial and vector search. Every backend stack in [backend.md](backend.md) has first-class drivers for it.
- **SQLite + WAL for simple, small projects.** When the whole application runs on one server, a file-based database removes a container, a network hop, a password and a backup job. In WAL mode readers do not block the writer and the writer does not block readers, which is enough for most small apps.
- **NoSQL is not a default.** A document store, key-value store or wide-column store is added only when a measured need exists that PostgreSQL cannot meet with reasonable effort. It is added next to PostgreSQL, not instead of it.
- **The relational model comes first.** Tables, foreign keys, constraints and versioned migrations are used in both SQLite and PostgreSQL. `JSONB` is for data that truly has no fixed shape, not a way to skip schema design.

## Options

### SQLite (WAL mode)

- **When to choose it:** a simple, small project that runs as a single application instance on one server: an MVP, an internal tool, a side project, a device or edge app.
- **Signals it fits:** one server; one application process (or a few on the same host) writing; modest concurrent writes, with short write transactions; data size that fits comfortably on the server disk; backup can be "copy one database safely to object storage".
- **Trade-offs:** only one writer at a time; concurrent writers wait and can get `SQLITE_BUSY`. No network access: the database file must be on a local disk, never on NFS or another network file system. No `FOR UPDATE SKIP LOCKED`, no `LISTEN/NOTIFY`, no row-level security, no built-in replication. Type checking is loose unless tables are declared `STRICT`.
- **What it costs to run:** almost nothing. No server process. Backups use `VACUUM INTO` or the online backup API (`sqlite3 app.db ".backup ..."`); continuous replication to object storage is possible with a tool such as Litestream. Never copy the `.db` file alone while the app runs: the `-wal` file holds recent commits.

Recommended settings on every connection:

```sql
PRAGMA journal_mode = WAL;     -- persistent, but set it at startup anyway
PRAGMA busy_timeout = 5000;    -- wait instead of failing immediately on a lock
PRAGMA foreign_keys = ON;      -- off by default in SQLite
PRAGMA synchronous = NORMAL;   -- common, safe choice with WAL
```

Start write transactions with `BEGIN IMMEDIATE` so a transaction that reads and then writes does not fail half-way on a lock upgrade.

### PostgreSQL

- **When to choose it:** every project that does not clearly match the SQLite case above; every medium and large project.
- **Signals it fits:** more than one application instance; concurrent writes from many users or workers; a database-backed queue or outbox; multi-tenant data with strict isolation; reporting queries next to transactional traffic.
- **Trade-offs:** a server to run, upgrade, monitor and back up. Each connection is a process, so connection count must be managed; a pooler (e.g. PgBouncer) is needed once there are many app instances. Vacuum and index maintenance need some attention as data grows.
- **What it costs to run:** a container in Docker Compose or a database managed by Dokploy (see [deployment.md](deployment.md)). Daily logical backups (`pg_dump`) are the minimum; for point-in-time recovery add WAL archiving with a tool such as pgBackRest or WAL-G. Test restores regularly.

### NoSQL (only for a proven special need)

- **When to choose it:** a specific workload that PostgreSQL cannot serve well after it has been tried and measured: very high write volume of simple records, a data model that is truly schemaless at scale, or a managed service the platform requires.
- **Signals:** benchmarks on real data show PostgreSQL (with proper indexes, partitioning and `JSONB`) cannot meet the need; the access pattern is simple key-based lookups with no joins or transactions across records.
- **Trade-offs:** a second database to run, back up and secure; weaker or different consistency guarantees; data spread across two systems needs synchronization (outbox or CDC). It does not replace PostgreSQL as the system of record.
- **What it costs to run:** a whole additional operational stack. Redis as a cache is a different decision, covered in [cache-and-search.md](cache-and-search.md).

## Example scenarios

These are example scenarios that show how the decisions apply. They are not real projects.

| Scenario | Scale | Constraints | Choice | Why |
| --- | --- | --- | --- | --- |
| Personal expense tracker used by two people | Small | One VPS, a handful of writes per minute, cheap backups | **SQLite (WAL)** | One server, modest writes; backup is one safe file copy |
| Internal inventory tool with a nightly import job | Small | One server, one app instance, short imports | **SQLite (WAL)** | The import is one writer; readers keep working during it |
| B2B SaaS with several app instances and background workers | Medium | Concurrent writes, outbox, job queue | **PostgreSQL** | Many writers and `SKIP LOCKED` queues need a server database |
| Logistics platform with tracking history and reporting | Large | High write volume, large tables, several teams | **PostgreSQL** with partitioning, read replicas, PgBouncer | Same engine scales; reporting moves to replicas |

## When to move to the next tier

**SQLite → PostgreSQL** when any of these appear:

- The application must run on more than one server or more than one instance that writes.
- `SQLITE_BUSY` errors or lock waits show up in logs under normal load, even with short transactions and `busy_timeout` set.
- Write transactions must be long (large imports, batch updates) and block users.
- A feature needs `SKIP LOCKED` queues, `LISTEN/NOTIFY`, row-level security or replication.
- Recovery needs go beyond "restore last backup" (point-in-time recovery, a hot standby).

Migration path: keep SQL portable from day one (standard types, explicit constraints, no SQLite-only tricks), recreate the schema in PostgreSQL with the project's migration tool, copy the data (a tool such as pgloader can read SQLite directly), run the test suite against PostgreSQL, then switch the connection string during a short maintenance window.

**Single PostgreSQL → scaled PostgreSQL** in this order, each step only when measured:

1. Fix queries and indexes (`EXPLAIN ANALYZE`, `pg_stat_statements`).
2. Add a connection pooler when connection count, not query time, is the limit.
3. Add read replicas when read load on the primary is the limit and reads can tolerate small lag.
4. Partition very large, time-based tables.
5. Give a module its own database only when the module becomes a separate service (see [architecture-style.md](architecture-style.md)).

## Anti-patterns

- Choosing a NoSQL database "because the schema may change"; migrations handle schema change.
- Using SQLite on a network file system or sharing one SQLite file between servers.
- Copying a live SQLite file without its `-wal` file, or without the backup API.
- Leaving `foreign_keys` off in SQLite.
- Storing everything in `JSONB` columns to avoid designing tables.
- Opening a new PostgreSQL connection per request without a pool.
- Adding read replicas, sharding or a second database before indexes and queries have been checked.
- Running PostgreSQL without tested restores.
