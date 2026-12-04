# Konfigürasyon ve Deployment

[🇬🇧 English](configuration-and-deployment.md) | 🇹🇷 Türkçe

Bu doküman her tür konfigürasyonun nerede tutulduğunu, ortamların nasıl ayrıldığını ve yeni bir sürümün istekleri düşürmeden, veritabanını bozmadan production'a nasıl çıktığını anlatır. Örnekler Spring Boot'tur ama kurallar her backend için geçerlidir. Deployment platformunun kendisi (varsayılan: Dokploy ile yönetilen Docker Compose) [../architecture/technology-selection/deployment.tr.md](../architecture/technology-selection/deployment.tr.md) içinde seçilir; secret yönetimi ve production sıkılaştırması [../security/secrets-and-configuration.tr.md](../security/secrets-and-configuration.tr.md) ve [../security/infrastructure-and-deployment.tr.md](../security/infrastructure-and-deployment.tr.md) içinde anlatılır. Bu doküman onları tekrar etmez.

## Hızlı kontrol listesi

- [ ] Bootstrap config (DB URL, port'lar) ortamdan gelir; secret'lar vault'tan veya platformun secret store'undan gelir, asla veritabanından ya da git'ten gelmez.
- [ ] Çalışırken ayarlanabilen değerler (feature flag, eşikler) veritabanında tutulabilir, güvenli varsayılanlarıyla.
- [ ] Konfigürasyon açılışta doğrulanır; zorunlu bir değer eksikse uygulama başlamaz.
- [ ] Dört ortam vardır: dev, test, uat, prod. Alt ortamlar prod'a olabildiğince benzer.
- [ ] Servis stateless'tır ve log'larını stdout'a yazar.
- [ ] Graceful shutdown açıktır ve platformun durdurma süresi uygulamanın shutdown süresinden uzundur.
- [ ] Deploy'lar rolling ya da blue/green yapılır, readiness kontrolüyle.
- [ ] Uygulama, sunucu, Docker ve DB bağlantısı UTC'de çalışır; zaman UTC saklanır, sadece sınırlarda çevrilir.
- [ ] Migration'lar geriye uyumludur: önce genişlet, deploy et, temizliği sonraki sürümde yap.
- [ ] Her migration'dan (ve elle çalıştırılan her SQL'den) sonra PK, FK, unique constraint ve index'ler doğrulanır.
- [ ] SQLite veritabanları bir scheduled job ile, WAL'a uygun bir yöntemle yedeklenir.

## Üç tür konfigürasyon

Her ayar aynı yere ait değildir. Soru şudur: kim değiştirir, ne sıklıkla değiştirir ve sızarsa ne olur?

| Tür | Örnekler | Nerede durur | Kim değiştirir |
| --- | --- | --- | --- |
| Bootstrap config | DB URL, sunucu port'u, broker host'u, pool boyutu | Environment variable'lar (Compose / Dokploy) | Bir deploy |
| Secret'lar | DB parolası, API key'leri, signing key'ler | Vault (HashiCorp Vault, AWS Secrets Manager) ya da platformun secret store'u, environment variable olarak verilir | Rotation; asla kodda elle değil |
| Runtime config | Feature flag'ler, eşikler, limitler, job'ları açıp kapatan anahtarlar | Veritabanı tablosu, varsayılanı kodda | Bir admin, deploy olmadan |

**Runtime config veritabanında durabilir.** Sistem çalışırken operasyon ya da ürün tarafının değiştirmesi gereken değerler (bir feature flag, rapor kotası, retry limiti) bir tabloda tutulur ve kısa bir TTL ile cache'lenir. Bir flag'i değiştirmek için restart gerekmemelidir.

**Bootstrap config ve secret'lar asla veritabanında durmaz.** Uygulama veritabanına ulaşmak için zaten DB URL'ine ve parolasına ihtiyaç duyar; bunlar oradan gelemez. Tablodaki secret'ları da DB dump'ı ya da read-only bir DB kullanıcısı olan herkes okuyabilir; yerleri vault'tur.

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

Her runtime ayarının kodda bir varsayılanı vardır. Satır yoksa ya da tabloya ulaşılamıyorsa uygulama bilinen bir davranışla çalışmaya devam eder.

## 12-factor temelleri

12-factor kurallarından pratikte en önemli üçü:

- **Config ortamdan gelir.** Aynı image her ortamda çalışır; sadece environment variable'lar değişir. Gerçek host ve parolaların image'a gömüldüğü bir `application-prod.yml` olmaz.
- **Servis stateless'tır.** Kullanıcı session'ı, yüklenen dosya ya da job durumu lokal bellekte veya lokal diskte tutulmaz. Session'lar DB'ye ya da Redis'e, dosyalar S3'e gider. Her instance her an kapatılabilir ya da eklenebilir; rolling deploy'u ve ölçeklemeyi mümkün kılan budur.
- **Log'lar stdout'a gider.** Uygulama log dosyası ya da rotation yönetmez. Docker stdout'u toplar, platform taşır. Log formatı ve içeriği [observability.tr.md](observability.tr.md) içinde anlatılır.

## Ortamlar

Her birinin kendi veritabanı, kimlik bilgileri ve config'i olan dört ortam vardır:

| Ortam | Amaç | Veri |
| --- | --- | --- |
| dev | Geliştiricilerin ortak entegrasyon ortamı | Sentetik, her an sıfırlanabilir |
| test | QA ve otomatik uçtan uca testler | Sentetik, script'lerle doldurulur |
| uat | İş birimi sürümü prod'dan önce kabul eder | Prod'a benzer, anonimleştirilmiş |
| prod | Gerçek kullanıcılar | Gerçek |

**Alt ortamlar prod'a benzemelidir.** Aynı veritabanı motoru ve ana sürümü, aynı broker, aynı container image'ı, aynı timezone, aynı reverse proxy. Sadece prod'da çıkan bir bug genelde ortamlar arasında kimsenin yazmadığı bir farktır. "Test'te çalışıyor" cümlesi ancak test prod gibi kurulduysa bir anlam taşır.

Kimlik bilgileri ortamlar arasında paylaşılmaz. Prod veritabanına yazabilen bir test ortamı aslında bir prod ortamıdır.

## Graceful shutdown

Yeni bir sürüm deploy edilirken eski container `SIGTERM` alır. Graceful shutdown yoksa o an işlenen her istek hata alır ve çalışan job yarıda kesilir.

Graceful shutdown ile uygulama:

1. "Hazır değilim" der; proxy yeni trafik göndermeyi bırakır.
2. Yeni istek kabul etmez, devam eden istekleri bir timeout'a kadar bitirir.
3. Scheduler'ları ve consumer'ları durdurur; çalışan job'ları bitirir ya da geri bırakır (ack'lenmemiş mesajlar broker'a döner).
4. Connection pool'u kapatır ve çıkar.

```mermaid
sequenceDiagram
    participant P as Platform
    participant A as App
    participant X as Proxy
    participant B as Broker
    P->>A: SIGTERM
    A-->>X: readiness hazır değil der
    X->>X: yeni trafik göndermeyi bırakır
    A->>A: devam eden istekleri bitirir (timeout-per-shutdown-phase 30s)
    A->>A: scheduler'ları ve consumer'ları durdurur
    A-->>B: ack'lenmemiş mesajlar geri döner
    A->>A: connection pool'u kapatır ve çıkar
    Note over P,A: stop_grace_period (40s) önce biterse Docker SIGKILL gönderir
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

`stop_grace_period` uygulamanın timeout'undan kısaysa Docker önce `SIGKILL` gönderir ve graceful shutdown hiç bitmez. Docker'ın varsayılanı 10 saniyedir.

Go'da da aynısı geçerlidir: `SIGTERM`'i `signal.NotifyContext` ile yakala ve `http.Server.Shutdown(ctx)` çağır; yeni bağlantı kabul etmeyi bırakır ve aktif istekleri bekler.

Shutdown penceresinden uzun süren job'lar kesilmeye dayanıklı olmalıdır: durumları veritabanındadır ve yeniden başlayan bir instance onları devralır. Bkz. [async-jobs-and-messaging.tr.md](async-jobs-and-messaging.tr.md).

## Rolling ve blue/green deployment

Bir deploy asla bütün sistemi kapatmaz. İki strateji kabul edilir:

- **Rolling:** instance'lar tek tek değiştirilir. Kısa bir süre eski ve yeni sürüm aynı anda trafik alır.
- **Blue/green:** yeni sürüm (green) eskisinin (blue) yanında başlatılır, kontrol edilir ve trafik tek adımda çevrilir. Geri dönmek de aynı hızdadır.

İkisi de iki şeye dayanır:

- **Readiness kontrolü.** Trafik yeni instance'a ancak o hazır olduğunu söyledikten sonra gider (DB'ye ulaşılıyor, migration'lar uygulandı, cache'ler ısındı). Liveness ve readiness ayrı probe'lardır; bkz. [observability.tr.md](observability.tr.md).
- **Eski ve yeni sürümün aynı şemayla çalışabilmesi.** Rolling deploy'da iki sürüm aynı anda çalışır; blue/green'de blue, geçişe kadar çalışmaya devam etmelidir. Migration'ların geriye uyumlu olması bu yüzden şarttır (aşağıya bakın).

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

Platform seçenekleri, proxy arkasında birden fazla replica ve daha büyük bir kuruluma ne zaman geçileceği [../architecture/technology-selection/deployment.tr.md](../architecture/technology-selection/deployment.tr.md) içinde anlatılır.

## Zaman ve timezone

> **Sahadan:** Timezone uyumsuzlukları en sinsi bug kaynaklarından biridir. Bir rapor dünün verisini gösterir, bir scheduled job bir saat kayık çalışır, "bugün oluşturulanlar" filtresi kayıt kaçırır. Geliştiricinin bilgisayarında her şey çalışır, sunucuda bozulur; çünkü laptop, container ve veritabanı üç farklı timezone'dadır.

**Kural: UTC sakla, sınırlarda çevir.** Her katman (uygulama, sunucu işletim sistemi, Docker container'ı, veritabanı sunucusu ve DB bağlantısı) UTC'de çalışır. Zaman damgaları UTC anlar olarak saklanır ve taşınır. Yerel saate çevirme sadece sınırlarda olur: istemci değeri gösterirken ya da bir iş kuralı açıkça yerel bir zaman diliminde tanımlıysa.

Somut ayarlar:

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

Kodda:

- Zaman noktaları için `Instant` (ya da UTC'de `OffsetDateTime`) kullan. Event zamanı olan hiçbir şey için `LocalDateTime` kullanma; zaman dilimi yoktur ve sessizce sunucununkini alır.
- PostgreSQL'de `timestamp` değil `timestamptz` kullan.
- Go'da saklamadan ya da karşılaştırmadan önce `.UTC()` çağır, container'da `TZ=UTC` ver.
- API, REST rehberinde [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) tanımlandığı gibi `Z` ile ISO 8601 UTC gönderir (`"2026-11-20T09:30:00Z"`). Yerel saate istemci çevirir.
- Bir kural doğası gereği yerelse ("günlük raporu İstanbul saatiyle 09:00'da gönder", "kullanıcının günü"), zaman dilimi ID'sini (`Europe/Istanbul`) verinin yanında sakla ve açıkça çevir. Sunucunun zaman dilimine güvenme.

## Geriye uyumlu migration'lar (expand ve contract)

Rolling ya da blue/green deploy sırasında eski sürüm yeni şema üzerinde çalışmaya devam eder. Eski sürümün hâlâ kullandığı bir kolonu yeniden adlandıran ya da silen bir migration, onu deploy'un ortasında bozar. Kural: **her migration kodun hem şimdiki hem önceki sürümüyle çalışmalıdır.**

Kırıcı değişiklikler sürümlere yayılan adımlara bölünür:

1. **Expand (genişlet):** hiçbir şey silmeden yeni yapıyı ekle. Yeni kolonlar nullable'dır ya da bir varsayılanı vardır.
2. **Deploy:** ikisine birden (ya da yenisine) yazan ve yenisini okuyan, gerektiğinde eskisine düşen kodu çıkar. Mevcut veriyi doldur (backfill).
3. **Contract (daralt):** sonraki bir sürümde, çalışan hiçbir sürüm eski yapıyı kullanmadığında onu sil ve son constraint'leri ekle.

Örnek: `customers.full_name` kolonunu `display_name` olarak yeniden adlandırmak.

```mermaid
flowchart LR
    subgraph RN["Release N"]
        direction TB
        V12["V12 expand<br/>ADD COLUMN display_name (nullable)"] --> V13["V13 backfill<br/>display_name = full_name"]
        V13 --> CODE["kod ikisine ya da yenisine yazar,<br/>display_name'i okur"]
    end
    subgraph RN1["Release N+1"]
        V14["V14 contract<br/>display_name SET NOT NULL<br/>DROP COLUMN full_name"]
    end
    RN -->|"çalışan hiçbir sürüm full_name okumuyor"| RN1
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

Dikkat edilecekler:

- Bir kolon, onu kullanmayı bırakan sürümle aynı sürümde yeniden adlandırılmaz ya da silinmez.
- `NOT NULL` ancak backfill'den sonra, contract adımında eklenir.
- Yoğun bir tablodaki büyük bir index PostgreSQL'de `CREATE INDEX CONCURRENTLY` ile oluşturulur. Transaction içinde çalışamaz; migration aracının bunu nasıl ele aldığını kontrol et.
- Migration'lar Flyway ya da Liquibase'in (veya stack'in karşılığının) çalıştırdığı versiyonlu dosyalardır; prod'da asla elle SQL çalıştırılmaz.

## Her migration'dan sonra constraint'leri doğrula

> **Sahadan:** Bir migration'dan sonra, özellikle de elle çalıştırılan her SQL'den sonra primary key'lerin, foreign key'lerin, unique constraint'lerin ve index'lerin gerçekten yerinde olduğunu kontrol et. Eksik bir unique constraint hiçbir testi kırmaz; aylar sonra çift kayıt olarak ortaya çıkar. Eksik bir index de production'da yavaş bir sayfa olarak ortaya çıkar.

Sistemin pek çok garantisi (idempotent consumer'lar, ders başına tek rapor, tekrarlanmayan e-postalar) koda değil bir unique constraint'e dayanır. Bunları deploy'un parçası olarak doğrula ve bu sorguları runbook'ta tut:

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

`convalidated = false`, bir constraint'in `NOT VALID` ile eklendiğini ve hâlâ `VALIDATE CONSTRAINT` beklediğini gösterir. Bunu otomatikleştirmenin ucuz yolu, tüm migration'ları temiz bir veritabanında çalıştırıp beklenen constraint'lerin var olduğunu doğrulayan bir entegrasyon testidir; bkz. [../testing/backend-testing.tr.md](../testing/backend-testing.tr.md). Şema tasarımının kendisi [persistence-and-queries.tr.md](persistence-and-queries.tr.md) içinde anlatılır.

## SQLite yedekleri

SQLite küçük servisler için uygundur ama yedeği dikkat ister. WAL modunda son commit edilen değişiklikler, bir checkpoint onları ana dosyaya taşıyana kadar `-wal` dosyasında durur. Uygulama çalışırken sadece `app.db`'yi kopyalamak eksik ya da tutarsız bir yedek verir.

**Kural: SQLite'ı bir scheduled job ile ve WAL'a uygun bir yöntemle yedekle.** Online backup API'sini ya da `VACUUM INTO`'yu kullan; ikisi de veritabanı kullanımdayken tutarlı tek bir dosya üretir:

```bash
# Consistent copy through SQLite's online backup API
sqlite3 /data/app.db ".backup '/backups/app-$(date -u +%Y%m%dT%H%M%SZ).db'"

# Or, from SQL (SQLite 3.27+)
sqlite3 /data/app.db "VACUUM INTO '/backups/app-$(date -u +%Y%m%dT%H%M%SZ).db'"
```

Bunu bir scheduler'dan çalıştır (host'ta cron, Dokploy'da bir scheduled task ya da lock'lu bir uygulama içi scheduled job). Yedekler sunucu dışına çıkar, şifrelenir ve geri yükleme testi yapılır; bu kurallar [../security/infrastructure-and-deployment.tr.md](../security/infrastructure-and-deployment.tr.md) içindedir.

## Sürüm versiyonlama

Deploy edilen her build'in semantik bir versiyonu vardır ve versiyon Conventional Commits'ten türetilir. Kurallar [../git/versioning-and-commits.tr.md](../git/versioning-and-commits.tr.md) içindedir.

## İlgili dokümanlar

- [../architecture/technology-selection/deployment.tr.md](../architecture/technology-selection/deployment.tr.md): Docker Compose ve Dokploy, ölçek seviyeleri
- [../security/secrets-and-configuration.tr.md](../security/secrets-and-configuration.tr.md): secret'lar, `.env` dosyaları, production hata çıktısı
- [../security/infrastructure-and-deployment.tr.md](../security/infrastructure-and-deployment.tr.md): port'lar, TLS, yedekler, kaynak limitleri
- [observability.tr.md](observability.tr.md): log'lar, health probe'ları, metrikler
- [async-jobs-and-messaging.tr.md](async-jobs-and-messaging.tr.md): shutdown sırasında job'lar ve consumer'lar
