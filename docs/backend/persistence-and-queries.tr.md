# Persistence ve Sorgu Performansı

[🇬🇧 English](persistence-and-queries.md) | 🇹🇷 Türkçe

Bu doküman şemanın nasıl yönetildiğini, ilişkilerin nasıl map'lendiğini ve production'da en çok acıtan sorgu hatalarını anlatır: N+1, fetch join ile pagination, pahalı count'lar, uygulama belleğinde aggregate ve satır satır yazma. Örnekler PostgreSQL üzerinde Spring Data JPA ve Hibernate ile yazılmıştır (varsayılan veritabanı; bkz. [Veritabanı seçimi](../architecture/technology-selection/database.tr.md)), ama temel kurallar her ORM ve query builder için geçerlidir. SQL injection ve sıralama kolonu allowlist'i [Injection ve Girdi İşleme](../security/injection-and-input.tr.md) dokümanındadır, burada tekrarlanmaz.

## Hızlı kontrol listesi

- [ ] Şema sadece migration'larla (Flyway/Liquibase) değişir; her migration'dan sonra PK, FK, unique constraint ve index'ler doğrulanır.
- [ ] Her ilişkinin owning side'ı bilinçli seçilmiştir; many-to-many bir ara tablo entity'sidir.
- [ ] N+1 yok: bir senaryonun ihtiyaç duyduğu ilişkiler aynı sorguda yüklenir (`join fetch`, `@EntityGraph`).
- [ ] Koleksiyon `join fetch`'i pagination ile birlikte kullanılmaz; yerine iki sorgu kullanılır.
- [ ] Her sayfalı endpoint için `count(*)` maliyeti düşünülür.
- [ ] Dinamik arama string ile kurulan sorguyla değil, Specification veya QueryDSL ile yapılır.
- [ ] `COUNT`/`SUM`/`AVG` Java stream'inde değil, veritabanında çalışır.
- [ ] Ağır sorgular ve raporlar native SQL olarak başlar ve projection döner; asla `SELECT *` veya tam entity dönmez.
- [ ] Bulk değişiklikler `save()` döngüsüyle değil, bulk operation'larla yapılır.
- [ ] Concurrent güncellemeler `@Version` veya unique constraint ile korunur.
- [ ] Kritik veride soft delete ve audit trail kullanılır.
- [ ] Girdiler işlenmeden önce null/boş kontrolünden geçer; immutable listeler değiştirilmeden önce kopyalanır.
- [ ] Connection pool varsayılana bırakılmaz, bilinçli boyutlandırılır.

## 1. Şema migration ile değişir, her değişiklikten sonra doğrulanır

Şema sadece versiyonlu migration'larla (Flyway veya Liquibase) oluşturulur ve değiştirilir. Lokal denemeler dışında `spring.jpa.hibernate.ddl-auto` değeri `validate` veya `none`'dır; production şemasını Hibernate asla değiştirmez.

Her migration'dan sonra, elle yazılmış SQL'den sonra ise her zaman, beklenen primary key, foreign key, unique constraint ve index'lerin gerçekten var olduğunu doğrulayın. Eksik bir constraint hiçbir şeyi patlatmaz; sadece hatalı verinin sessizce girmesine izin verir. Eksik index de ancak tablo büyüyünce kendini gösterir.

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

Bu kontrolleri CI'da migration'lardan kurulan bir veritabanına karşı ya da her deployment'tan sonra çalıştırın.

> **Sahadan:** Constraint'lerin kaybolduğu yer elle yazılan SQL'dir. Bir tablo veya index normal migration akışının dışında oluşturulduğunda ya da değiştirildiğinde, hemen ardından PK/FK/unique/index'i doğrulayın; eksik bir constraint görünür bir şey bozmaz, sadece hatalı verinin girmesine izin verir.

Rolling veya blue/green deployment için geriye uyumlu migration'lar [Konfigürasyon ve Deployment](configuration-and-deployment.tr.md) dokümanındadır.

## 2. İlişkiler ve owning side

Her ilişkiyi bilerek map'leyin ve owning side'ı (foreign key'i tutan taraf) bilinçli seçin.

**One-to-many:** İlişkinin sahibi `@ManyToOne` tarafıdır; `@OneToMany` tarafı `mappedBy` kullanır. Bütün ilişkiler `LAZY`'dir; JPA'da `@ManyToOne` varsayılan olarak `EAGER` olduğu için bunu açıkça belirtin.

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

**Many-to-many:** `@JoinTable` ile `@ManyToMany` yerine ara tablo entity'sini tercih edin. İlişki er ya da geç kendi verisine ihtiyaç duyar (öğrencinin derse ne zaman kaydolduğu, kullanıcıyı gruba kimin eklediği, bir rolün bitiş tarihi). `@ManyToMany` ile bu alanı eklemek, mapping'i ve onu kullanan her sorguyu yeniden yazmak demektir.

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

## 3. N+1: senaryonun ihtiyacını tek sorguda yükle

N+1, bir sorgu bir liste yükledikten sonra her satırın lazy bir ilişki için ayrı bir sorgu tetiklemesidir. 100 sipariş 101 sorguya dönüşür.

```java
// ❌ 1 query for orders + 1 query per order for its customer
List<Order> orders = orderRepository.findByStatus(Status.PENDING);
orders.forEach(o -> log.info(o.getCustomer().getName()));
```

İlişkiyi aynı sorguda yükleyin; `join fetch` veya `@EntityGraph` ile:

```java
interface OrderRepository extends JpaRepository<Order, Long> {

    @Query("select o from Order o join fetch o.customer where o.status = :status")
    List<Order> findWithCustomerByStatus(@Param("status") Status status);

    @EntityGraph(attributePaths = {"customer", "items"})
    Optional<Order> findDetailedById(Long id);
}
```

Bu method'ları senaryoya göre isimlendirin (`findWithCustomerByStatus`); neyi yüklediği adından anlaşılsın. N+1'i çözmek için ilişkileri `EAGER` yapmayın; bu, ilişkiyi ihtiyaç olmayan yerler dahil her yerde yükler.

> **Sahadan:** N+1, production'da en çok acıtan problemlerden biridir. Code review'da ve beş satırlık test verisinde görünmez, veri büyüdükçe büyür.

Geliştirme ortamında SQL log'undan veya sorgu sayısından, production'da yavaş sorgu log'larından yakalayın (bkz. [Observability](observability.tr.md)).

## 4. Fetch join ile pagination: bellek tuzağı

Bir **koleksiyon** üzerinde `join fetch` (veya `@EntityGraph`) ile `Pageable` birlikte kullanıldığında pagination SQL'de yapılamaz, çünkü join satırları çoğaltır. Hibernate bu durumda eşleşen **bütün** satırları yükler ve pagination'ı bellekte yapar; sadece bir uyarı loglar (`HHH90003004: firstResult/maxResults specified with collection fetch; applying in memory`). Test verisinde çalışır, production'da belleği bitirir.

```java
// ❌ loads every matching order with all items, then cuts page 1 in memory
@Query("select o from Order o join fetch o.items where o.status = :status")
Page<Order> findPage(@Param("status") Status status, Pageable pageable);
```

İki sorgu kullanın: önce ID'ler üzerinde pagination yapın, sonra o ID'ler için entity'leri koleksiyonlarıyla birlikte çekin.

```java
@Query("select o.id from Order o where o.status = :status")
Page<Long> findIdsByStatus(@Param("status") Status status, Pageable pageable);

@Query("select distinct o from Order o join fetch o.items where o.id in :ids")
List<Order> findWithItemsByIdIn(@Param("ids") List<Long> ids);
```

`in` sırayı korumadığı için ikinci sonuca sayfanın sırasını yeniden uygulayın. **To-one** ilişkileri (`@ManyToOne`) `join fetch` veya `@EntityGraph` ile çekmek pagination ile güvenlidir, çünkü satır çoğaltmaz. `hibernate.query.fail_on_pagination_over_collection_fetch=true` ayarını açın; böylece tuzak uyarı yerine exception olur.

## 5. count(*) maliyeti

Her `Page<T>` sorgusu toplam için ikinci bir `count(*)` sorgusu çalıştırır. Filtreli büyük bir tabloda count, sayfanın kendisinden pahalı olabilir ve her sayfa isteğinde yeniden çalışır.

- Ekranın toplama ihtiyacı yoksa `Slice<T>` dönün: sonraki sayfa var mı diye bir satır fazla okur, count çalıştırmaz.
- Akışlar ve büyük tablolar için toplam hesaplamayan cursor pagination kullanın ([REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md), bölüm 7).
- Join içeren özel bir `@Query` sayfalanıyorsa, join'siz basit bir `countQuery` yazın.

```java
Slice<OrderSummary> findByStatus(Status status, Pageable pageable);   // no count(*)

@Query(value = "select o from Order o join o.customer c where c.region = :region",
       countQuery = "select count(o) from Order o where o.customer.region = :region")
Page<Order> findByRegion(@Param("region") String region, Pageable pageable);
```

## 6. Specification veya QueryDSL ile dinamik arama

Çok sayıda opsiyonel filtresi olan arama ekranları Spring Data `Specification` (veya QueryDSL) ile kurulur; JPQL veya SQL string'leri birleştirilerek asla kurulmaz. Her filtre küçük ve test edilebilir bir parçadır; gönderilmeyen filtreler atlanır.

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

Repository `JpaSpecificationExecutor<Order>`'ı extend eder. Sıralama alanları yine bir allowlist'ten gelir ([Injection ve Girdi İşleme](../security/injection-and-input.tr.md)) ve 5. bölümdeki `count(*)` maliyeti her arama için geçerlidir. Go veya TypeScript'te de `WHERE` koşulunu opsiyonel parçalardan aynı şekilde, her zaman bind parametreleriyle kurun.

## 7. Aggregate'ler veritabanında çalışır

`COUNT`, `SUM`, `AVG`, `MIN`, `MAX` ve `GROUP BY` SQL'de çalışır. Satırları belleğe yükleyip Java stream'inde toplamak bütün tabloyu ağdan ve heap'ten geçirir.

```java
// ❌ loads every paid order to add up one number
BigDecimal total = orderRepository.findByStatus(Status.PAID).stream()
        .map(Order::getTotal).reduce(BigDecimal.ZERO, BigDecimal::add);

// ✅ the database returns one row
@Query("select coalesce(sum(o.total), 0) from Order o where o.status = :status")
BigDecimal sumTotalByStatus(@Param("status") Status status);
```

## 8. Ağır sorgular ve raporlar: önce native SQL, her zaman projection

Bir rapor veya ağır bir sorgu önce native SQL olarak yazılır ve iyileştirilir (`EXPLAIN ANALYZE` ile kontrol edilir); sonra JPQL'e taşınıp taşınmayacağına karar verilir. Sadece senaryonun ihtiyaç duyduğu kolonları içeren bir projection dönün; asla tam entity ve asla `SELECT *` dönmeyin.

**Neden:** SQL'den başlamak veritabanının gerçekte ne yaptığını gösterir. Projection daha az kolon okur, index'ten karşılanabilir, dirty checking'e girmez ve biri tabloya büyük bir kolon eklediğinde bozulmaz.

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

## 9. Döngüde save() yerine bulk operation

Çok sayıda satırı tek tek `save()` ile güncellemek veya eklemek her satır için ayrı bir statement gönderir, her entity'yi persistence context'e yükler ve hepsinde dirty checking çalıştırır. Bulk statement veya JDBC batching kullanın.

```java
// ❌ loads 50,000 entities and sends 50,000 UPDATEs
expired.forEach(o -> { o.setStatus(Status.EXPIRED); orderRepository.save(o); });

// ✅ one statement
@Modifying(clearAutomatically = true)
@Query("update Order o set o.status = :to where o.status = :from and o.createdAt < :before")
int bulkUpdateStatus(@Param("from") Status from, @Param("to") Status to, @Param("before") Instant before);
```

Bulk `update`/`delete` persistence context'i atlar: `@Version`'ı artırmaz, entity callback'lerini ve auditing'i çalıştırmaz, yüklenmiş entity'leri bayat bırakır (`clearAutomatically` bu yüzden var). Bu kolonlar önemliyse statement içinde kendiniz set edin. Bulk insert için batching'i açın (`spring.jpa.properties.hibernate.jdbc.batch_size=50`, `order_inserts=true`); `IDENTITY` ID üretimi insert batching'i kapatır, sequence kapatmaz. Çok büyük bulk işler parçalara bölünür ve her parça kendi transaction'ında işlenir.

## 10. Concurrency: @Version veya unique constraint

Aynı kaydı düzenleyen iki kullanıcı birbirinin değişikliğini sessizce ezmemelidir. İki araçtan birini kullanın:

- **Optimistic locking**, "bu kaydı düzenle" için: bir `@Version` kolonu ekleyin. Eski versiyonla gelen güncelleme `OptimisticLockException` ile başarısız olur ve `412`'ye çevrilir (`ETag`/`If-Match` ile API tarafı [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nin 10. bölümündedir).
- **Unique constraint**, "bu sadece bir kez var olmalı" için (ders başına bir rapor, öğrenci ve ders başına bir kayıt). Veritabanı bunu instance'lar arasında bile garanti eder; ihlali yakalayın ve "zaten yapılmış" olarak ele alın.

```mermaid
sequenceDiagram
    participant A as Kullanıcı A
    participant B as Kullanıcı B
    participant S as Service
    participant DB as Veritabanı
    A->>S: Order'ı oku
    S-->>A: version 1
    B->>S: Order'ı oku
    S-->>B: version 1
    A->>S: değişiklikleri kaydet
    S->>DB: UPDATE ... WHERE id = ? AND version = 1
    DB-->>S: 1 satır, version 2 olur
    B->>S: değişiklikleri kaydet (hâlâ version 1)
    S->>DB: UPDATE ... WHERE id = ? AND version = 1
    DB-->>S: 0 satır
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

Constraint olmadan yapılan kontrol-sonra-ekle (`if (!exists) save()`) bir yarış durumudur: iki istek de "yok" görür ve ikisi de ekler. Stok veya kota gibi paylaşılan kaynaklar için pessimistic locking (`SELECT ... FOR UPDATE`) kullanın; bu da REST rehberinde anlatılır.

## 11. Soft delete ve audit trail

Mümkünse satırı silmek yerine işaretleyin (`deleted_at`) ve kritik veride audit trail tutun.

- Soft delete yanlışlıkla yapılan bir silmeyi geri alınabilir tutar ve diğer tablolardan gelen referansları geçerli bırakır. Sorgular silinmiş satırları filtrelemelidir; unique constraint'ler de genelde kısmi hale gelir (`... WHERE deleted_at IS NULL`).
- `@EnableJpaAuditing` ile `@CreatedDate`, `@LastModifiedDate` (ve `@CreatedBy`, `@LastModifiedBy`) her satırda kimin neyi ne zaman değiştirdiğini kaydeder.
- Kritik veride (para, yetkiler, sözleşmeler) Hibernate Envers her değişikliğin tam geçmişini audit tablolarında tutar.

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

## 12. İşlemeden önce null ve boş kontrolü

Girdi kontrol edilmeden işleme başlamayın. `null` veya boş girdide, bir sorguya veya döngüye ulaşmasına izin vermek yerine erken dönün.

```java
public List<OrderSummary> findSummaries(List<Long> ids) {
    if (ids == null || ids.isEmpty()) return List.of();   // no query with "in ()"
    return orderRepository.findSummariesByIdIn(ids);
}
```

Boş bir `IN` listesi bazı kurulumlarda geçersiz SQL ya da beklenmedik bir tam sonuç üretir. Bir service'e sızan `null` ise çok sonra, sebebinden uzak bir yerde `NullPointerException` olarak ortaya çıkar. Hiçbir şey bulamayabilecek repository method'ları `Optional` döner ve "bulunamadı"nın ne anlama geldiğine çağıran taraf açıkça karar verir.

## 13. Immutable listeler: List.of() ve Stream.toList()

`List.of()`, `Stream.toList()` ve `Collections.unmodifiableList()` immutable liste döner. Bunlar üzerinde `add` veya `remove` çağırmak derleme zamanında değil, çalışma zamanında `UnsupportedOperationException` fırlatır. (`Collectors.toList()` bugün bir `ArrayList` dönüyor, ama değiştirilebilir olması garanti değildir.)

```java
List<String> tags = request.tags().stream().map(String::trim).toList();
tags.add("imported");                                   // ❌ UnsupportedOperationException

List<String> tags = new ArrayList<>(request.tags().stream().map(String::trim).toList());
tags.add("imported");                                   // ✅ copy first, then modify
```

Aynısı entity koleksiyonları için de geçerlidir: bir `@OneToMany` alanına asla `List.of()` atamayın. `new ArrayList<>()` ile başlatın; yoksa ilk `addItem` çağrısı (ya da Hibernate'in kendisi) hata verir.

> **Sahadan:** Bu hata, listenin sadece okunduğu bütün testlerden geçer; sonra production'da listeye eleman ekleyen tek akışta patlar. Bir listeye ekleme yapacaksanız önce kopyalayın.

## 14. Connection pool boyutu

Connection pool'u (Spring Boot'ta HikariCP) bilinçli boyutlandırın. Büyük pool daha hızlı değildir: veritabanı sınırlı sayıda sorguyu paralel çalıştırabilir ve fazla connection her sorguyu yavaşlatır.

```yaml
spring:
  datasource:
    hikari:
      maximum-pool-size: 10        # per instance; instances x pool size < DB max_connections
      minimum-idle: 10
      connection-timeout: 3000     # ms; fail fast instead of queuing forever
      max-lifetime: 1800000        # ms; below any DB or proxy idle timeout
```

- Toplam connection sayısı `instance sayısı × maximum-pool-size`'dır; bunu migration'lara ve admin araçlarına pay bırakarak veritabanının `max_connections` değerinin altında tutun.
- Transaction'ları kısa tutun. Yavaş işler (dış çağrılar, dosya işleme, ağır hesaplama) transaction dışında çalışır; yoksa bütün süre boyunca bir connection tutar ve pool tükenir (bkz. [Asenkron İşler, Scheduler ve Mesajlaşma](async-jobs-and-messaging.tr.md)).
- Go'da pgx ile aynı ayar `pgxpool.Config.MaxConns`'tur.

## İlgili dokümanlar

- [Veritabanı Tasarım Rehberi](../database/design/database-design.tr.md): şema seviyesinde isimlendirme, tipler, kısıtlar, index'ler ve migration'lar
- [Kod Yapısı ve Katmanlar](code-structure.tr.md)
- [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md): pagination (bölüm 7), concurrency ve `If-Match` (bölüm 10)
- [Injection ve Girdi İşleme](../security/injection-and-input.tr.md): bind parametreleri, sıralama allowlist'leri
- [Veritabanı seçimi](../architecture/technology-selection/database.tr.md)
- [Konfigürasyon ve Deployment](configuration-and-deployment.tr.md): geriye uyumlu migration'lar
- [Observability](observability.tr.md): N+1 ve yavaş sorguları yakalamak
- [Backend Testleri](../testing/backend-testing.tr.md): gerçek veritabanıyla Testcontainers
