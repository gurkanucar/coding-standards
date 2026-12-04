# Cache and Search

🇬🇧 English | [🇹🇷 Türkçe](cache-and-search.tr.md)

This document covers when to add a cache layer and a dedicated search engine. The rule is the same at every scale: **add them only when needed.** Start with PostgreSQL (indexes, full-text search, materialized views). Add **Redis** when measurements show the need. Move search to **OpenSearch/Elasticsearch** when it outgrows PostgreSQL. See [database.md](database.md) for the database choice itself.

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small | PostgreSQL only (indexes, full-text search, materialized views) | No extra process to run, back up or keep consistent. |
| Medium | PostgreSQL; add Redis when measurements show the need | A cache is added for a measured hot path, not by habit. |
| Large | PostgreSQL + Redis; OpenSearch/Elasticsearch when search outgrows PostgreSQL | Each component exists because a measured requirement demands it. |

## Default choice and why

The default is **no separate cache and no separate search engine**. Every added store is another source of truth that can disagree with the database, another thing to monitor, secure, upgrade and back up, and another failure mode (stale data, cache stampede, index drift).

PostgreSQL already covers a large share of the needs that usually trigger these additions:

- **Indexes** (B-tree, partial, composite, GIN on `jsonb` and arrays) fix most "slow query" problems. Check `EXPLAIN ANALYZE` before reaching for a cache.
- **Full-text search** (`tsvector`, `tsquery`, GIN index, ranking) handles search over titles, descriptions and documents for most products. The `pg_trgm` extension adds fuzzy matching and fast `ILIKE '%...%'`.
- **Materialized views** precompute expensive aggregates (dashboards, reports) and are refreshed on a schedule. `REFRESH MATERIALIZED VIEW CONCURRENTLY` (requires a unique index on the view) keeps them readable during refresh.
- **HTTP caching** (`ETag`, `Cache-Control`) avoids work at the edge before any server-side cache; see [../../api/rest/rest-api-design.md](../../api/rest/rest-api-design.md).

Only when a measurement (latency percentile, database CPU, query rate) shows that these are not enough is a new component added.

## Options

### PostgreSQL features (indexes, full-text search, materialized views)

- **When to choose it:** always first, at every scale.
- **Signals it is enough:** queries meet the latency target after indexing; search relevance is acceptable for users; aggregates can be a few minutes stale.
- **Trade-offs:** full-text search has basic relevance tuning, limited typo tolerance (better with `pg_trgm`), and no built-in faceting engine. Materialized views are refreshed as a whole, not incrementally.
- **Running cost:** none beyond the database you already run; indexes cost disk space and some write overhead.

### Redis

- **When to choose it:** a measured hot read path the database cannot serve within the target even after indexing; shared state across several app instances (rate limiting counters, short-lived locks, session data when sessions are server-side); expensive computed results reused by many requests.
- **Signals:** the same query dominates database load; p95/p99 latency on a key endpoint stays above target after query tuning; rate limiting must work across multiple instances.
- **Trade-offs:** cache invalidation becomes your problem; stale reads must be acceptable for the cached data; a cold or failed cache can push the full load back to the database (cache stampede). Design so the system still works, more slowly, without Redis.
- **Running cost:** one more container to run, monitor and secure (never expose it to the internet, use a password/ACL). Memory sizing and an eviction policy (for example `allkeys-lru` for a pure cache) must be set deliberately.

### OpenSearch / Elasticsearch

- **When to choose it:** search is a core product feature and PostgreSQL full-text search no longer meets the need: advanced relevance tuning, typo tolerance, synonyms, many languages and analyzers, faceted navigation over large catalogs, log or event search at high volume.
- **Signals:** search queries are a significant share of database load; users complain about relevance and tuning `tsvector` weights does not fix it; product requires facets/aggregations that are slow in SQL.
- **Trade-offs:** the search index is a **copy**, eventually consistent with the database. You need an indexing pipeline (outbox events or CDC; see [messaging.md](messaging.md) and [polling-vs-events.md](polling-vs-events.md)) and a full reindex procedure. OpenSearch is the Apache-2.0 fork; Elasticsearch has a different license model, check it for your use.
- **Running cost:** high relative to the rest of the stack. A JVM-based cluster with significant memory needs, its own upgrades, snapshots and monitoring. A single node is acceptable for non-critical search; production clusters usually run three nodes.

## Example scenarios

These are example scenarios, not real projects.

- **Scenario:** internal stock tracking tool. **Scale:** Small. **Constraints:** a few users, a single VPS. **Choice:** PostgreSQL (or SQLite, per [database.md](database.md)) with proper indexes. **Why:** there is no load that a cache would relieve.
- **Scenario:** SaaS dashboard with slow monthly revenue reports. **Scale:** Medium. **Constraints:** reports aggregate millions of rows; a few minutes of staleness is fine. **Choice:** materialized view refreshed by a scheduled job. **Why:** solves the problem inside PostgreSQL without a new component.
- **Scenario:** public API with a rate limit, running on several instances. **Scale:** Medium. **Constraints:** counters must be shared across instances. **Choice:** Redis. **Why:** shared, fast, expiring counters are exactly what Redis is for.
- **Scenario:** marketplace with a large product catalog. **Scale:** Large. **Constraints:** facets, typo tolerance, synonyms, several languages. **Choice:** OpenSearch fed by outbox events, PostgreSQL stays the source of truth. **Why:** relevance and faceting needs exceed PostgreSQL full-text search.

## When to move to the next tier

**PostgreSQL only → add Redis:**

- A specific endpoint misses its latency target after `EXPLAIN ANALYZE`, indexing and query rewrites.
- Database CPU or connection usage is consistently high and most of it comes from repeated identical reads.
- Several app instances need shared ephemeral state (rate limits, locks, deduplication keys).

Migration path: cache one hot path first (cache-aside: read from Redis, on miss read from the database and store with a TTL). Measure the hit rate and the effect. Expand only if it helps.

**PostgreSQL full-text search → OpenSearch/Elasticsearch:**

- Relevance requirements (typo tolerance, synonyms, per-field boosting, language analyzers) cannot be met with `tsvector` and `pg_trgm`.
- Faceted search or aggregations over large result sets are too slow in SQL.
- Search load noticeably affects transactional queries.

Migration path: keep PostgreSQL as the source of truth. Publish change events through the outbox ([../../api/rest/rest-api-design.md](../../api/rest/rest-api-design.md), section 11) and build the index from them. Run both search paths in parallel, compare results, then switch. Keep a script that rebuilds the whole index from the database.

## Anti-patterns

- Adding Redis "for performance" without a measurement showing a problem.
- Caching before indexing: hiding a missing index behind a cache.
- Treating Redis or the search index as the source of truth; data that exists only there is lost data waiting to happen.
- No TTL and no invalidation plan for cached entries.
- A system that fails completely when the cache is down.
- Running Elasticsearch for a search box over a few thousand rows.
- Writing to the database and the search index in the same request without an outbox (dual write); one of them will eventually miss an update.
- Exposing Redis or OpenSearch ports to the internet.
