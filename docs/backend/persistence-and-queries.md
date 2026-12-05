# Persistence and Query Performance

🇬🇧 English | [🇹🇷 Türkçe](persistence-and-queries.tr.md)

This document covers how the schema is managed, how relationships are mapped, and the query mistakes that hurt most in production: N+1, pagination with fetch joins, expensive counts, aggregation in application memory and row-by-row writes. The examples use Spring Data JPA and Hibernate on PostgreSQL (the default database; see [Database selection](../architecture/technology-selection/database.md)), but the underlying rules apply to any ORM or query builder. SQL injection and sort-column allowlists are covered in [Injection and Input Handling](../security/injection-and-input.md) and are not repeated here.

## Quick checklist

- [ ] The schema is changed only through migrations (Flyway/Liquibase); after every migration, PKs, FKs, unique constraints and indexes are verified.
- [ ] Every relationship has a consciously chosen owning side; many-to-many is a join-table entity.
- [ ] No N+1: associations needed by a use case are loaded in the same query (`join fetch`, `@EntityGraph`).
- [ ] No collection `join fetch` combined with pagination; use two queries instead.
- [ ] The cost of `count(*)` is considered for every paginated endpoint.
- [ ] Dynamic search uses Specification or QueryDSL, not string-built queries.
- [ ] `COUNT`/`SUM`/`AVG` run in the database, not in a Java stream.
- [ ] Heavy queries and reports start as native SQL and return projections, never `SELECT *` or full entities.
- [ ] Bulk changes use bulk operations, not a loop of `save()`.
- [ ] Concurrent updates are protected by `@Version` or a unique constraint.
- [ ] Critical data uses soft delete and an audit trail.
- [ ] Inputs are null/empty-checked before processing; immutable lists are copied before being modified.
- [ ] The connection pool is sized on purpose, not left to defaults.

## 1. Schema through migrations, verified after every change

The schema is created and changed only by versioned migrations (Flyway or Liquibase). `spring.jpa.hibernate.ddl-auto` is `validate` or `none` outside local experiments; Hibernate never changes the production schema.

After every migration, and always after hand-written SQL, verify that the expected primary keys, foreign keys, unique constraints and indexes actually exist. A missing constraint does not fail anything; it silently lets bad data in, and a missing index only shows up when the table grows.

```sql
-- Tables without a primary key
SELECT t.table_schema, t.table_name
FROM information_schema.tables t
LEFT JOIN information_schema.table_constraints c
       ON c.table_schema = t.table_schema AND c.table_name = t.table_name
      AND c.constraint_type = 'PRIMARY KEY'
WHERE t.table_type = 'BASE TABLE' AND t.table_schema = 'public' AND c.constraint_name IS NULL;

-- Foreign key columns without an index (PostgreSQL does not create them automatically)
SELECT conrelid::regclass AS table_name, conname AS fk_name
FROM pg_constraint c
WHERE contype = 'f'
  AND NOT EXISTS (
      SELECT 1 FROM pg_index i
      WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]);
```

Run these checks in CI against a database built from migrations, or after each deployment.

> **From the field:** Hand-written SQL is where constraints go missing. Whenever a table or index is created or changed outside the normal migration flow, verify PK/FK/unique/index right after; a missing constraint breaks nothing visibly, it just lets bad data in.

Backward-compatible migrations for rolling or blue/green deployment are covered in [Configuration and Deployment](configuration-and-deployment.md).

## 2. Relationships and the owning side

Map every relationship deliberately and choose the owning side (the side that holds the foreign key) on purpose.

**One-to-many:** the `@ManyToOne` side owns the relationship; the `@OneToMany` side uses `mappedBy`. All associations are `LAZY`; `@ManyToOne` is `EAGER` by default in JPA, so set it explicitly.

```java
@Entity
class Order {
    @Id @GeneratedValue Long id;

    @OneToMany(mappedBy = "order", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<OrderItem> items = new ArrayList<>();

    public void addItem(OrderItem item) {      // keep both sides in sync
        items.add(item);
        item.setOrder(this);
    }
}

@Entity
class OrderItem {
    @Id @GeneratedValue Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "order_id")
    private Order order;                       // owning side: holds the FK
}
```

**Many-to-many:** prefer a join-table entity over `@ManyToMany` with `@JoinTable`. Sooner or later the relationship needs its own data (when a student enrolled, who added a user to a group, a role's expiry date). With `@ManyToMany`, adding that field means rewriting the mapping and every query that uses it.

```java
@Entity
@Table(uniqueConstraints = @UniqueConstraint(columnNames = {"student_id", "course_id"}))
class Enrollment {
    @Id @GeneratedValue Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Student student;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Course course;

    private Instant enrolledAt;                // relationship data has a home
}
```

## 3. N+1: load what the use case needs in one query

N+1 happens when one query loads a list and then each row triggers another query for a lazy association. 100 orders become 101 queries.

```java
// ❌ 1 query for orders + 1 query per order for its customer
List<Order> orders = orderRepository.findByStatus(Status.PENDING);
orders.forEach(o -> log.info(o.getCustomer().getName()));
```

Load the association in the same query, either with `join fetch` or with `@EntityGraph`:

```java
interface OrderRepository extends JpaRepository<Order, Long> {

    @Query("select o from Order o join fetch o.customer where o.status = :status")
    List<Order> findWithCustomerByStatus(@Param("status") Status status);

    @EntityGraph(attributePaths = {"customer", "items"})
    Optional<Order> findDetailedById(Long id);
}
```

Name such methods after the use case (`findWithCustomerByStatus`) so it is clear what they load. Do not switch associations to `EAGER` to fix N+1; that loads the association everywhere, including where it is not needed.

> **From the field:** N+1 is one of the problems that hurt most in production. It is invisible in code review and in tests with five rows, and it grows with the data.

Catch it from the SQL log or query count in development, and from slow-query logs in production (see [Observability](observability.md)).

## 4. Pagination with fetch join: the in-memory trap

`join fetch` (or an `@EntityGraph`) on a **collection** combined with `Pageable` cannot be paginated in SQL, because the join multiplies the rows. Hibernate then loads **all** matching rows and paginates in memory, logging only a warning (`HHH90003004: firstResult/maxResults specified with collection fetch; applying in memory`). It works on test data and runs out of memory in production.

```java
// ❌ loads every matching order with all items, then cuts page 1 in memory
@Query("select o from Order o join fetch o.items where o.status = :status")
Page<Order> findPage(@Param("status") Status status, Pageable pageable);
```

Use two queries: page the IDs, then fetch the entities with their collections for those IDs.

```java
@Query("select o.id from Order o where o.status = :status")
Page<Long> findIdsByStatus(@Param("status") Status status, Pageable pageable);

@Query("select distinct o from Order o join fetch o.items where o.id in :ids")
List<Order> findWithItemsByIdIn(@Param("ids") List<Long> ids);
```

Re-apply the page's order to the second result, since `in` does not preserve it. Fetching **to-one** associations (`@ManyToOne`) with `join fetch` or `@EntityGraph` is safe with pagination, because it does not multiply rows. Set `hibernate.query.fail_on_pagination_over_collection_fetch=true` so that the trap becomes an exception instead of a warning.

## 5. The cost of count(*)

Every `Page<T>` query runs a second `count(*)` query for the total. On a large table with filters, the count can cost more than the page itself, and it runs on every page request.

- If the screen does not need the total, return `Slice<T>`: it reads one extra row to know whether there is a next page and runs no count.
- For feeds and large tables, use cursor pagination, which does not compute a total ([REST API Design Guide](../api/rest/rest-api-design.md), section 7).
- If a custom `@Query` with joins is paged, write a simple `countQuery` without the joins.

```java
Slice<OrderSummary> findByStatus(Status status, Pageable pageable);   // no count(*)

@Query(value = "select o from Order o join o.customer c where c.region = :region",
       countQuery = "select count(o) from Order o where o.customer.region = :region")
Page<Order> findByRegion(@Param("region") String region, Pageable pageable);
```

## 6. Dynamic search with Specification or QueryDSL

Search screens with many optional filters are built with Spring Data `Specification` (or QueryDSL), never by concatenating JPQL or SQL strings. Each filter is a small, testable piece; absent filters are skipped.

```java
class OrderSpecs {
    static Specification<Order> hasStatus(Status status) {
        return (root, query, cb) -> status == null ? null : cb.equal(root.get("status"), status);
    }
    static Specification<Order> createdAfter(Instant from) {
        return (root, query, cb) -> from == null ? null : cb.greaterThanOrEqualTo(root.get("createdAt"), from);
    }
}

Page<Order> page = orderRepository.findAll(
        Specification.where(OrderSpecs.hasStatus(criteria.status()))
                     .and(OrderSpecs.createdAfter(criteria.from())),
        pageable);
```

The repository extends `JpaSpecificationExecutor<Order>`. Sort fields still come from an allowlist ([Injection and Input Handling](../security/injection-and-input.md)), and the `count(*)` cost from section 5 applies to every search. In Go or TypeScript, build the `WHERE` clause from the optional parts the same way, always with bind parameters.

## 7. Aggregates run in the database

`COUNT`, `SUM`, `AVG`, `MIN`, `MAX` and `GROUP BY` run in SQL. Loading rows into memory to sum them in a Java stream moves the whole table over the network and through the heap.

```java
// ❌ loads every paid order to add up one number
BigDecimal total = orderRepository.findByStatus(Status.PAID).stream()
        .map(Order::getTotal).reduce(BigDecimal.ZERO, BigDecimal::add);

// ✅ the database returns one row
@Query("select coalesce(sum(o.total), 0) from Order o where o.status = :status")
BigDecimal sumTotalByStatus(@Param("status") Status status);
```

## 8. Heavy queries and reports: native SQL first, projections always

For a report or any heavy query, write and tune it as native SQL first (check it with `EXPLAIN ANALYZE`), then decide whether to move it to JPQL or keep it native. Return a projection with only the columns the use case needs, never full entities and never `SELECT *`.

**Why:** Starting from SQL shows what the database actually does. A projection reads fewer columns, can be served from an index, skips dirty checking, and does not break when someone adds a large column to the table.

```java
public record OrderSummary(Long id, String customerName, BigDecimal total, Instant createdAt) {}

@Query("""
       select new com.example.order.OrderSummary(o.id, c.name, o.total, o.createdAt)
       from Order o join o.customer c
       where o.createdAt >= :from
       """)
List<OrderSummary> findSummariesSince(@Param("from") Instant from);

@Query(value = """
       select date_trunc('day', created_at) as day, count(*) as order_count, sum(total) as revenue
       from orders where created_at >= :from group by 1 order by 1
       """, nativeQuery = true)
List<DailyRevenue> dailyRevenue(@Param("from") Instant from);   // interface projection
```

## 9. Bulk operations instead of save() in a loop

Updating or inserting many rows one `save()` at a time sends one statement per row, loads every entity into the persistence context, and runs dirty checking on all of them. Use a bulk statement or JDBC batching.

```java
// ❌ loads 50,000 entities and sends 50,000 UPDATEs
expired.forEach(o -> { o.setStatus(Status.EXPIRED); orderRepository.save(o); });

// ✅ one statement
@Modifying(clearAutomatically = true)
@Query("update Order o set o.status = :to where o.status = :from and o.createdAt < :before")
int bulkUpdateStatus(@Param("from") Status from, @Param("to") Status to, @Param("before") Instant before);
```

A bulk `update`/`delete` bypasses the persistence context: it does not increment `@Version`, does not run entity callbacks or auditing, and leaves loaded entities stale (hence `clearAutomatically`). Set those columns in the statement yourself if they matter. For bulk inserts, enable batching (`spring.jpa.properties.hibernate.jdbc.batch_size=50`, `order_inserts=true`); note that `IDENTITY` ID generation disables insert batching, a sequence does not. Very large batches are processed in chunks, each in its own transaction.

## 10. Concurrency: @Version or a unique constraint

Two users editing the same record must not silently overwrite each other. Use one of two tools:

- **Optimistic locking** for "edit this record": add a `@Version` column. An update with a stale version fails with `OptimisticLockException`, mapped to `412` (the API side with `ETag`/`If-Match` is in section 10 of the [REST API Design Guide](../api/rest/rest-api-design.md)).
- **Unique constraint** for "this must exist only once" (one report per lesson, one enrollment per student and course). The database enforces it even across instances; catch the violation and treat it as "already done".

```mermaid
sequenceDiagram
    participant A as User A
    participant B as User B
    participant S as Service
    participant DB as Database
    A->>S: read Order
    S-->>A: version 1
    B->>S: read Order
    S-->>B: version 1
    A->>S: save changes
    S->>DB: UPDATE ... WHERE id = ? AND version = 1
    DB-->>S: 1 row, version becomes 2
    B->>S: save changes (still version 1)
    S->>DB: UPDATE ... WHERE id = ? AND version = 1
    DB-->>S: 0 rows
    S-->>B: OptimisticLockException → 412
```

```java
@Entity
class Order {
    @Version
    private long version;                      // UPDATE ... WHERE id = ? AND version = ?
}

try {
    reportRepository.saveAndFlush(Report.forLesson(lessonId));
} catch (DataIntegrityViolationException e) {  // UNIQUE (lesson_id)
    log.info("Report already exists for lesson {}", lessonId);
}
```

A check-then-insert (`if (!exists) save()`) without a constraint is a race: two requests both see "not exists" and both insert. For shared resources such as stock or quota, use pessimistic locking (`SELECT ... FOR UPDATE`), also described in the REST guide.

## 11. Soft delete and audit trail

Where possible, delete by marking (`deleted_at`) instead of removing the row, and keep an audit trail on critical data.

- Soft delete keeps a mistaken delete recoverable and keeps references from other tables valid. Queries must filter deleted rows, and unique constraints usually become partial (`... WHERE deleted_at IS NULL`).
- `@CreatedDate`, `@LastModifiedDate` (and `@CreatedBy`, `@LastModifiedBy`) with `@EnableJpaAuditing` record who changed what and when on every row.
- For critical data (money, permissions, contracts), Hibernate Envers keeps the full history of every change in audit tables.

```java
@Entity
@EntityListeners(AuditingEntityListener.class)
@Audited                                       // Envers: full revision history
class Contract {
    @CreatedDate      private Instant createdAt;
    @LastModifiedDate private Instant updatedAt;
    private Instant deletedAt;                 // soft delete marker
}
```

## 12. Check for null and empty before processing

Do not start processing until the input is checked. Return early on `null` or empty input instead of letting it reach a query or a loop.

```java
public List<OrderSummary> findSummaries(List<Long> ids) {
    if (ids == null || ids.isEmpty()) return List.of();   // no query with "in ()"
    return orderRepository.findSummariesByIdIn(ids);
}
```

An empty `IN` list produces invalid SQL or an unexpected full result in some setups, and a `null` that travels into a service surfaces much later as a `NullPointerException` far from its cause. Repository methods that may find nothing return `Optional`, and the caller decides explicitly what "not found" means.

## 13. Immutable lists: List.of() and Stream.toList()

`List.of()`, `Stream.toList()` and `Collections.unmodifiableList()` return immutable lists. Calling `add` or `remove` on them throws `UnsupportedOperationException` at runtime, not at compile time. (`Collectors.toList()` happens to return an `ArrayList` today, but its mutability is not guaranteed.)

```java
List<String> tags = request.tags().stream().map(String::trim).toList();
tags.add("imported");                                   // ❌ UnsupportedOperationException

List<String> tags = new ArrayList<>(request.tags().stream().map(String::trim).toList());
tags.add("imported");                                   // ✅ copy first, then modify
```

The same applies to entity collections: never assign `List.of()` to a `@OneToMany` field. Initialize it with `new ArrayList<>()`, or the first `addItem` call (or Hibernate itself) fails.

> **From the field:** This bug passes every test where the list is only read, then fails in production on the one path that adds an element. If you will add to a list, copy it first.

## 14. Connection pool sizing

Size the connection pool (HikariCP in Spring Boot) on purpose. A bigger pool is not faster: the database can only run a limited number of queries in parallel, and too many connections make every query slower.

```yaml
spring:
  datasource:
    hikari:
      maximum-pool-size: 10        # per instance; instances x pool size < DB max_connections
      minimum-idle: 10
      connection-timeout: 3000     # ms; fail fast instead of queuing forever
      max-lifetime: 1800000        # ms; below any DB or proxy idle timeout
```

- Total connections are `instances × maximum-pool-size`; keep that below the database's `max_connections`, with room for migrations and admin tools.
- Keep transactions short. Slow work (external calls, file processing, heavy computation) runs outside the transaction, otherwise it holds a connection the whole time and the pool runs dry (see [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md)).
- In Go with pgx, the same setting is `pgxpool.Config.MaxConns`.

## Related documents

- [Database Design Guide](../database/design/database-design.md): naming, types, constraints, indexes and migrations at the schema level
- [Code Structure and Layers](code-structure.md)
- [REST API Design Guide](../api/rest/rest-api-design.md): pagination (section 7), concurrency and `If-Match` (section 10)
- [Injection and Input Handling](../security/injection-and-input.md): bind parameters, sort allowlists
- [Database selection](../architecture/technology-selection/database.md)
- [Configuration and Deployment](configuration-and-deployment.md): backward-compatible migrations
- [Observability](observability.md): catching N+1 and slow queries
- [Backend Testing](../testing/backend-testing.md): Testcontainers with a real database
