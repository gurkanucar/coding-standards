# Cache ve Kısa Ömürlü Veri

[🇬🇧 English](caching-and-otp.md) | 🇹🇷 Türkçe

Bu doküman, veriyi nasıl cache'lediğimizi ve sadece kısa bir süre geçerli olan veriyi nasıl sakladığımızı anlatır: OTP kodları, tekrar gönderme bekleme süreleri (cooldown), rate-limit sayaçları ve distributed lock'lar. Örnekler Spring Boot ve Redis ile yazılmıştır ama kurallar her stack için geçerlidir. Redis'e hiç ihtiyaç olup olmadığı ayrı bir karardır: PostgreSQL ile başlanır, Redis ancak bir ölçüm ya da net bir kısa ömürlü veri ihtiyacı gösterdiğinde eklenir (bkz. [cache-and-search](../architecture/technology-selection/cache-and-search.tr.md)). Dokümanın ikinci yarısı somut bir örnektir: aynı OTP primitifi bir kez veritabanı, bir kez Redis üzerinde kurulur.

## Hızlı kontrol listesi

- [ ] Sadece sık okunan ve az değişen veri cache'lenir.
- [ ] Her cache kaydının açık bir TTL'i ve yazılı bir invalidation stratejisi vardır.
- [ ] Cache'lenen veriyi değiştiren her yazma yolu cache'i de günceller ya da temizler.
- [ ] Sıcak key'ler stampede'e karşı korunur; tek bir key devasa bir değer tutmaz.
- [ ] Kısa ömürlü veri (OTP, cooldown, rate-limit sayacı) cleanup job yerine key TTL'i kullanır.
- [ ] Instance'lar arası lock'lar elle yazılmış `SETNX` ile değil, lease süresi olan Redisson ile alınır.
- [ ] OTP doğrulaması sadece IP başına değil, destination başına da rate-limit'lidir.

## 1. Neyi cache'leriz

**Kural:** Sık okunan ve az değişen veri cache'lenir: referans veriler, konfigürasyon, yetki setleri, ürün katalogları. Her cache'in açık bir TTL'i ve ilk satır kod yazılmadan önce kararlaştırılmış bir invalidation stratejisi vardır.

**Neden:** Cache, doğrunun ikinci bir kopyasıdır. Veri ne kadar sık değişirse kopya o kadar sık yanlış olur ve onu doğru tutmak için o kadar çok kod gerekir. Her istekte değişen veri cache'e ait değildir.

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

JPA entity'leri değil, DTO'lar cache'lenir: entity lazy proxy'ler taşır ve bir session'a bağlıdır; cache'lenmiş bir entity, API'nin hiç dönmek istemediği alanları sızdırabilir.

## 2. Her yazma yolunda invalidation

**Kural:** Alttaki veriyi yazan her kod yolu cache kaydını da günceller ya da siler. TTL bir güvenlik ağıdır, invalidation stratejisi değildir.

**Neden:** Cache invalidation, cache'lemenin en zor kısmıdır. Bir şeyi değiştirip on dakika boyunca eski değeri gören kullanıcı bug bildirir ve TTL dolduktan sonra kimse bunu tekrar üretemez.

```mermaid
flowchart LR
    R["listCategories(tenantId)"] --> Q{"product-categories<br/>key = tenantId<br/>cache'te var mı?"}
    Q -->|hit| H["DTO'ları dön"]
    Q -->|miss| DB["categoryRepo.findByTenantId"]
    DB --> P["cache'e yaz, TTL 10m"]
    P --> H
    W["renameCategory(tenantId, ...)"] --> U["satırı güncelle"]
    U --> E["@CacheEvict key = tenantId"]
    O["diğer yazma yolları:<br/>bulk import, admin ekranı, scheduled job"] -->|"onlar da evict etmeli"| E
    E -.->|"sonraki okuma miss olur"| Q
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

> **Sahadan:** Bayat cache bug'ları neredeyse her zaman kimsenin hatırlamadığı ikinci bir yazma yolundan gelir: bulk import, bir admin ekranı, scheduled job ya da production'da elle yapılmış bir SQL düzeltmesi. Cache eklerken o veriyi yazan her yeri listeleyin ve hepsine eviction ekleyin. Elle yapılan SQL güncellemesi elle eviction (ya da kısa bir TTL) gerektirir.

## 3. Cache stampede ve büyük key'ler

**Kural:** Sıcak key'leri stampede'e karşı koruyun ve değerleri küçük tutun.

**Neden:** Popüler bir kaydın süresi dolduğunda, aynı anda miss alan her istek birlikte veritabanına gider (stampede). Bu, veritabanını tam da yükün en yüksek olduğu anda düşürebilir. Büyük değerler (binlerce satırlık bir listenin tek key'de durması) okunurken ya da yazılırken Redis'i bloklar, ağı yorar ve her küçük değişiklikte bütün olarak geçersiz olur.

- Spring'de `@Cacheable(sync = true)`, eksik bir key'i instance başına tek bir thread'in yüklemesini sağlar; diğerleri bekler.
- Aynı anda oluşan kayıtların TTL'ine biraz rastgele sapma (jitter) ekleyin; hepsi birlikte dolmasın.
- Büyük değerleri küçük key'lere bölün (sayfa başına, id başına) ya da id'leri cache'leyip satırları ayrı yükleyin.

```java
@Cacheable(cacheNames = "dashboard-summary", key = "#tenantId", sync = true)
public DashboardSummary summary(UUID tenantId) {
    return reportRepo.computeSummary(tenantId);   // expensive, runs once per instance on a miss
}
```

## 4. Kısa ömürlü veri: işi TTL yapsın

**Kural:** Ömrü olan geçici veri için (OTP kodları, session benzeri token'lar, resend cooldown'ları, rate-limit sayaçları) key TTL'i olan Redis ideal storage'dır. TTL hem süreyi hem temizliği yönetir: süre dolunca key kendiliğinden silinir, ayrı bir cleanup job gerekmez.

**Neden:** Veritabanında aynı veri için bir expiry kolonu, her okumada bir kontrol ve eski satırları silen bir scheduled job (çok instance'lı kurulumda ShedLock ile) gerekir. TTL ile bu üçü tek bir ayardır.

```java
// cooldown marker: exists for 60 seconds, then disappears by itself
Boolean first = redis.opsForValue().setIfAbsent("otpv2:cd:" + destination, "1", Duration.ofSeconds(60));
if (!Boolean.TRUE.equals(first)) {
    throw new OtpCooldownException();   // 429 with Retry-After
}
```

Süreli `setIfAbsent` tek bir `SET key value NX EX 60` komutudur; kontrol ve yazma instance'lar arasında atomiktir.

## 5. Distributed lock'lar

**Kural:** Bir işi aynı anda sadece tek bir instance yapabiliyorsa (ve iş bir scheduled job değilse; orada araç ShedLock'tur, bkz. [asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md)), bekleme süresi ve lease süresi olan Redisson `RLock` kullanılır.

**Neden:** Elle yazılmış bir `SETNX` lock'u genellikle zor kısımlardan birini unutur: lock sahibi çökerse lock'u serbest bırakan lease, sadece kendi lock'unu bırakmak ya da re-entrancy. Redisson bunları çözer.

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

Kural veritabanında ifade edilebiliyorsa (unique constraint, `SELECT ... FOR UPDATE`, optimistic locking) o tercih edilir; bkz. [persistence ve sorgular](persistence-and-queries.tr.md). Redis lock'u, lock'lanacak doğal bir satırı olmayan koordinasyon içindir.

## 6. Örnek: tek OTP primitifi, iki storage seçeneği

**Problem:** Tek bir soruyu cevaplayan bir OTP primitifi gerekiyor: "bu kod, bu (destination, type) için şu an geçerli mi?" Kodu tüketmek dışında yan etkisi olmamalı; tek kullanımlık, süreli ve çok instance'ta tutarlı olmalı. Her akış (hesap doğrulama, parola sıfırlama, 2FA) bunun üzerine kurulur.

**Kilit fikir: storage dışındaki her şey ortak.** Kod üreteci (`SecureRandom`), kanal gönderimi (bir `OtpSender` arayüzü ve dispatcher; SMS ve EMAIL bean'leri otomatik bağlanır), `otp.*` konfigürasyonu, enum'lar, hata kataloğu ve DTO'lar tek yerde durur. Değişen tek şey kodun nerede saklandığıdır.

| | ① Veritabanı (`/otp`) | ② Redis (`/otp/v2`) |
| --- | --- | --- |
| Storage | `otps` tablosunda bir satır | Redis hash, key = `otpv2:{type}:{channel}:{destination}` |
| Süre dolması | `expiry_time` kolonu, verify'da kontrol edilir | key TTL'i; süre dolunca key yok olur |
| "Tek aktif kod" | (destination, type) için bulk `used = true` | yeni kod (type, channel, destination) key'ini ezer |
| Tek kullanım | `used = true` işaretlenir | doğru kod key'i siler |
| Temizlik | `OtpCleanupJob` + ShedLock | yok; TTL key'i düşürür |
| Çok instance | paylaşılan veritabanı | paylaşılan Redis, veritabanı round trip'i yok |

### Redis varyantı

- **Süre = TTL.** `used` statüsü yoktur: doğru kod key'i siler.
- **Cleanup job yok.** Süresi dolan key'leri Redis siler.
- **"Tek aktif kod" kendiliğinden.** Aynı key'e yeni kod yazmak eskisini ezer.
- **Çok instance:** Tek doğruluk kaynağı Redis'tir ve her yazma tek bir atomik işlemdir.
- **Resend cooldown**, kendi TTL'iyle ölen ayrı bir marker key'dir (`otpv2:cd:...`) (bölüm 4).
- Kanal key'in parçası olduğu için `/otp/v2/verify` ayrıca `sendingChannel` ister.

Uçtan uca issue ve verify:

```mermaid
sequenceDiagram
    participant C as Client
    participant O as OTP service
    participant R as Redis
    participant D as OtpSender dispatcher
    C->>O: issue(type, channel, destination)
    O->>R: SET otpv2:cd:... NX, TTL resendCooldown
    alt cooldown key'i zaten var
        O-->>C: OtpCooldownException (429)
    else ilk istek
        O->>R: MULTI/EXEC kodlu hash + EXPIRE ttl
        O->>D: send(channel, destination, code)
    end
    C->>O: verify(type, channel, destination, submitted)
    O->>R: INCR otpv2:rl:destination (rate limit, bölüm 7)
    O->>R: HGET key code
    alt yok, süresi dolmuş ya da yanlış
        O-->>C: OtpInvalidException
    else doğru kod
        O->>R: DEL key
        Note over O,R: sadece DEL ile key'i gerçekten silen çağıran başarılı olur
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

`delete`'in sonucu önemlidir: iki istek doğru kodu aynı anda gönderirse sadece key'i gerçekten silen başarılı olur. Kodu `used` bayrağı olmadan tek kullanımlık yapan budur.

## 7. Deneme sayacı kararı ve gerektirdiği rate limit

**Karar: OTP başına deneme sayacı (attempts) bilinçli olarak kaldırıldı.** OTP başına sayaç, her yanlış denemede state güncellemek demektir: deneme başına fazladan bir yazma ve aksi halde stateless olan bir primitifte daha fazla hareketli parça. Brute-force koruması bunun yerine altyapı katmanına taşındı: endpoint'lerde zaten IP başına rate limit var. Yanlış kod OTP'yi yakmaz; brute-force'u rate limit ve kısa TTL sınırlar.

> **Dikkat:** Tek başına IP başına rate limit, dağıtık bir brute-force'u durdurmaz. 6 haneli bir kodun sadece bir milyon değeri vardır ve çok sayıda IP adresi olan bir saldırgan, tek bir destination için denemelerini hiçbir IP limite takılmayacak şekilde dağıtabilir. Bu yüzden doğrulama **destination başına** da rate-limit'lenir; kendi TTL'i olan ayrı bir Redis sayaç key'iyle (örneğin `otpv2:rl:{destination}`). OTP kaydının kendisi stateless kalır: sayaç rate limiter'a ait ayrı bir key'dir ve kendiliğinden düşer.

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

Burada `INCR` ve `EXPIRE` iki ayrı komuttur; production'da ikisini tek bir Lua script'inde ya da `MULTI/EXEC` içinde çalıştırın ki aradaki bir çökme TTL'siz bir sayaç bırakamasın. Login, OTP ve parola sıfırlama için brute-force korumasının genel kuralları için bkz. [authentication ve session'lar](../security/authentication-and-sessions.tr.md).

## 8. Hangisi ne zaman

- **Veritabanı:** üretilen ve kullanılan kodların kalıcı bir kaydı ya da audit trail'i gerekiyorsa.
- **Redis:** sıfır tablo büyümesi olan, cleanup job gerektirmeyen, istek başı maliyeti düşük, kendiliğinden ölen OTP isteniyorsa ve Redis zaten sistemin parçasıysa (ya da başka nedenlerle gerekçelendirilmişse; bkz. [cache-and-search](../architecture/technology-selection/cache-and-search.tr.md)).

İki varyant da aynı API şeklini sunar; bir servis üstündeki akışları değiştirmeden storage'ı değiştirebilir.

## İlgili dokümanlar

- [Authentication ve session'lar](../security/authentication-and-sessions.tr.md): brute-force koruması, reset token'ları.
- [Cache ve arama](../architecture/technology-selection/cache-and-search.tr.md): Redis'in ne zaman ekleneceği.
- [Asenkron işler ve mesajlaşma](async-jobs-and-messaging.tr.md): veritabanı cleanup job'u için ShedLock.
- [Persistence ve sorgular](persistence-and-queries.tr.md): veritabanı seviyesinde lock ve constraint'ler.
