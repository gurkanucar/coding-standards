# Caching and Short-Lived Data

🇬🇧 English | [🇹🇷 Türkçe](caching-and-otp.tr.md)

This doc covers how we cache data and how we store data that is only valid for a short time: OTP codes, resend cooldowns, rate-limit counters and distributed locks. The examples use Spring Boot and Redis, but the rules apply to any stack. Whether you need Redis at all is a separate decision: start with PostgreSQL and add Redis only when a measurement or a clear short-lived-data need asks for it (see [cache-and-search](../architecture/technology-selection/cache-and-search.md)). The second half of the doc is a worked case: the same OTP primitive built once on the database and once on Redis.

## Quick checklist

- [ ] Only data that is read often and changes rarely is cached.
- [ ] Every cache entry has an explicit TTL and a written invalidation strategy.
- [ ] Every write path that changes cached data also updates or evicts the cache.
- [ ] Hot keys are protected against a stampede; no single key holds a huge value.
- [ ] Short-lived data (OTP, cooldown, rate-limit counter) uses key TTLs instead of a cleanup job.
- [ ] Locks across instances use Redisson with a lease time, not a hand-rolled `SETNX`.
- [ ] OTP verification is rate-limited per destination, not only per IP.

## 1. What to cache

**Rule:** Cache data that is read often and changes rarely: reference data, configuration, permission sets, product catalogs. Every cache has an explicit TTL and an invalidation strategy decided before the first line of code.

**Why:** A cache is a second copy of the truth. The more often the data changes, the more often the copy is wrong, and the more code you need to keep it right. Data that changes on every request does not belong in a cache.

```java
@Cacheable(cacheNames = "product-categories", key = "#tenantId")
public List<CategoryDto> listCategories(UUID tenantId) {
    return categoryRepo.findByTenantId(tenantId).stream().map(CategoryDto::from).toList();
}
```

```yaml
# application.yml: every cache gets a TTL; nothing lives forever
spring:
  cache:
    type: redis
    redis:
      time-to-live: 10m
```

Cache DTOs, not JPA entities: an entity carries lazy proxies and is tied to a session, and a cached entity can leak fields the API never meant to return.

## 2. Invalidation on every write path

**Rule:** Every code path that writes the underlying data also updates or evicts the cache entry. The TTL is a safety net, not the invalidation strategy.

**Why:** Cache invalidation is the hardest part of caching. A user who changes something and still sees the old value for ten minutes reports a bug, and nobody can reproduce it after the TTL expires.

```mermaid
flowchart LR
    R["listCategories(tenantId)"] --> Q{"product-categories<br/>key = tenantId<br/>in cache?"}
    Q -->|hit| H["return DTOs"]
    Q -->|miss| DB["categoryRepo.findByTenantId"]
    DB --> P["store in cache, TTL 10m"]
    P --> H
    W["renameCategory(tenantId, ...)"] --> U["update the row"]
    U --> E["@CacheEvict key = tenantId"]
    O["other write paths:<br/>bulk import, admin screen, scheduled job"] -->|"must evict too"| E
    E -.->|"next read is a miss"| Q
```

```java
@CacheEvict(cacheNames = "product-categories", key = "#tenantId")
@Transactional
public CategoryDto renameCategory(UUID tenantId, UUID categoryId, String name) {
    Category c = categoryRepo.findByIdAndTenantId(categoryId, tenantId).orElseThrow();
    c.rename(name);
    return CategoryDto.from(c);
}
```

> **From the field:** Stale cache bugs almost always come from a second write path that nobody remembered: a bulk import, an admin screen, a scheduled job, or a direct SQL fix in production. When you add a cache, list every place that writes that data and add the eviction to each one. A manual SQL update needs a manual eviction (or a short TTL).

## 3. Cache stampede and big keys

**Rule:** Protect hot keys against a stampede, and keep values small.

**Why:** When a popular entry expires, every request that misses at the same moment goes to the database at once (a stampede), which can take the database down exactly when load is highest. Big values (a whole list of thousands of rows in one key) block Redis while they are read or written, use a lot of network, and are invalidated as a whole for every small change.

- In Spring, `@Cacheable(sync = true)` lets only one thread per instance load a missing key while the others wait.
- Add a little random jitter to TTLs of entries that are created at the same time, so they do not all expire together.
- Split big values into smaller keys (per page, per id) or cache ids and load the rows separately.

```java
@Cacheable(cacheNames = "dashboard-summary", key = "#tenantId", sync = true)
public DashboardSummary summary(UUID tenantId) {
    return reportRepo.computeSummary(tenantId);   // expensive, runs once per instance on a miss
}
```

## 4. Short-lived data: let the TTL do the work

**Rule:** For temporary data that has a lifetime (OTP codes, session-like tokens, resend cooldowns, rate-limit counters), Redis with a key TTL is the ideal store. The TTL manages both the duration and the cleanup: when it expires the key disappears, so no separate cleanup job is needed.

**Why:** In a database, the same data needs an expiry column, a check on every read, and a scheduled job (with ShedLock in a multi-instance setup) to delete old rows. With a TTL, all three are one setting.

```java
// cooldown marker: exists for 60 seconds, then disappears by itself
Boolean first = redis.opsForValue().setIfAbsent("otpv2:cd:" + destination, "1", Duration.ofSeconds(60));
if (!Boolean.TRUE.equals(first)) {
    throw new OtpCooldownException();   // 429 with Retry-After
}
```

`setIfAbsent` with a duration is a single `SET key value NX EX 60` command, so the check and the write are atomic across instances.

## 5. Distributed locks

**Rule:** When only one instance may do something at a time (and the work is not a scheduled job, where ShedLock is the tool; see [async jobs and messaging](async-jobs-and-messaging.md)), use Redisson's `RLock` with a wait time and a lease time.

**Why:** A hand-written `SETNX` lock usually forgets one of the hard parts: the lease that frees the lock when the holder crashes, releasing only your own lock, or re-entrancy. Redisson solves these.

```java
RLock lock = redisson.getLock("lock:invoice-numbering:" + tenantId);
if (!lock.tryLock(2, 30, TimeUnit.SECONDS)) {      // wait up to 2s, auto-release after 30s
    throw new BusyException();
}
try {
    invoiceService.assignNextNumber(tenantId);
} finally {
    lock.unlock();
}
```

If the database can express the rule (a unique constraint, `SELECT ... FOR UPDATE`, optimistic locking), prefer that; see [persistence and queries](persistence-and-queries.md). A Redis lock is for coordination that has no natural row to lock.

## 6. Case: one OTP primitive, two storage options

**Problem:** We need an OTP primitive that answers one question: "is this code valid right now for this (destination, type)?" It must be free of side effects other than consuming the code, single-use, time-limited, and consistent across instances. Every flow (account verification, password reset, 2FA) is composed on top of it.

**Key idea: everything except storage is shared.** The code generator (`SecureRandom`), channel delivery (an `OtpSender` interface and a dispatcher; SMS and EMAIL beans are wired in automatically), the `otp.*` configuration, the enums, the error catalog and the DTOs live in one place. Only where the code is stored changes.

| | ① Database (`/otp`) | ② Redis (`/otp/v2`) |
| --- | --- | --- |
| Storage | a row in `otps` | a Redis hash, key = `otpv2:{type}:{channel}:{destination}` |
| Expiry | `expiry_time` column, checked on verify | key TTL; the key disappears when it expires |
| "Only one active code" | bulk `used = true` for (destination, type) | a new code overwrites the (type, channel, destination) key |
| Single use | mark `used = true` | the correct code deletes the key |
| Cleanup | `OtpCleanupJob` + ShedLock | none; the TTL removes the key |
| Multi-instance | shared database | shared Redis, no database round trip |

### The Redis variant

- **Duration is the TTL.** There is no `used` status: a correct code deletes the key.
- **No cleanup job.** Expired keys are removed by Redis.
- **"Only one active code" is automatic.** Writing a new code to the same key overwrites the old one.
- **Multi-instance:** Redis is the single source of truth, and each write is one atomic operation.
- **Resend cooldown** is a separate marker key (`otpv2:cd:...`) that dies with its own TTL (section 4).
- Because the channel is part of the key, `/otp/v2/verify` also requires `sendingChannel`.

Issue and verify, end to end:

```mermaid
sequenceDiagram
    participant C as Client
    participant O as OTP service
    participant R as Redis
    participant D as OtpSender dispatcher
    C->>O: issue(type, channel, destination)
    O->>R: SET otpv2:cd:... NX with resendCooldown TTL
    alt cooldown key already exists
        O-->>C: OtpCooldownException (429)
    else first request
        O->>R: MULTI/EXEC hash with code + EXPIRE ttl
        O->>D: send(channel, destination, code)
    end
    C->>O: verify(type, channel, destination, submitted)
    O->>R: INCR otpv2:rl:destination (rate limit, section 7)
    O->>R: HGET key code
    alt missing, expired or wrong
        O-->>C: OtpInvalidException
    else correct code
        O->>R: DEL key
        Note over O,R: only the caller whose DEL deleted the key succeeds
    end
```

```java
public void issue(OtpType type, Channel channel, String destination) {
    String cooldownKey = "otpv2:cd:" + type + ":" + channel + ":" + destination;
    if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(cooldownKey, "1", props.resendCooldown()))) {
        throw new OtpCooldownException();
    }
    String code = generator.next();                     // SecureRandom, fixed length
    String key = "otpv2:" + type + ":" + channel + ":" + destination;
    redis.execute(new SessionCallback<List<Object>>() { // MULTI/EXEC: value and TTL together
        @Override
        @SuppressWarnings("unchecked")
        public List<Object> execute(RedisOperations ops) {
            ops.multi();
            ops.opsForHash().putAll(key, Map.of("code", code, "issuedAt", Instant.now().toString()));
            ops.expire(key, props.ttl());
            return ops.exec();
        }
    });
    dispatcher.send(channel, destination, code);
}

public void verify(OtpType type, Channel channel, String destination, String submitted) {
    verifyRateLimiter.check(destination);               // see section 7
    String key = "otpv2:" + type + ":" + channel + ":" + destination;
    Object stored = redis.opsForHash().get(key, "code");
    if (stored == null || !MessageDigest.isEqual(
            stored.toString().getBytes(UTF_8), submitted.getBytes(UTF_8))) {
        throw new OtpInvalidException();                // expired, never issued, or wrong
    }
    if (!Boolean.TRUE.equals(redis.delete(key))) {      // only one concurrent caller wins
        throw new OtpInvalidException();
    }
}
```

The result of `delete` matters: if two requests send the correct code at the same moment, only the one that actually deleted the key succeeds. That is what makes the code single-use without a `used` flag.

## 7. The attempts counter decision, and the rate limit it needs

**Decision: the per-OTP attempts counter was removed on purpose.** A per-OTP counter means updating state on every wrong guess: an extra write per attempt and more moving parts in a primitive that is otherwise stateless. Brute-force protection was moved to the infrastructure layer instead: the endpoints already have a per-IP rate limit. A wrong code does not burn the OTP; brute force is limited by the rate limit and the short TTL.

> **Caveat:** A per-IP rate limit alone does not stop a distributed brute force. A 6-digit code has only one million values, and an attacker with many IP addresses can spread guesses for one destination so that no single IP hits its limit. So also rate-limit verification **per destination**, with a separate Redis counter key that has its own TTL (for example `otpv2:rl:{destination}`). The OTP record itself stays stateless: the counter is a separate key, owned by the rate limiter, and it expires on its own.

```java
public void check(String destination) {
    String key = "otpv2:rl:" + destination;
    Long count = redis.opsForValue().increment(key);
    if (count != null && count == 1) {
        redis.expire(key, props.verifyWindow());       // e.g. 15 minutes
    }
    if (count != null && count > props.maxVerifyPerWindow()) {
        throw new RateLimitExceededException();         // 429 with Retry-After
    }
}
```

`INCR` and `EXPIRE` are two commands here; in production run them in one Lua script or `MULTI/EXEC` so a crash between them can never leave a counter without a TTL. For the wider rules on login, OTP and reset brute-force protection, see [authentication and sessions](../security/authentication-and-sessions.md).

## 8. Which one to choose

- **Database:** when you need a durable record or an audit trail of issued and used codes.
- **Redis:** when you want self-expiring OTPs with zero table growth, no cleanup job and low cost per request, and Redis is already part of the system (or justified for other reasons; see [cache-and-search](../architecture/technology-selection/cache-and-search.md)).

Both variants expose the same API shape, so a service can switch storage without changing the flows built on top.

## Related

- [Authentication and sessions](../security/authentication-and-sessions.md): brute-force protection, reset tokens.
- [Cache and search](../architecture/technology-selection/cache-and-search.md): when to add Redis at all.
- [Async jobs and messaging](async-jobs-and-messaging.md): ShedLock for the database cleanup job.
- [Persistence and queries](persistence-and-queries.md): database-level locking and constraints.
