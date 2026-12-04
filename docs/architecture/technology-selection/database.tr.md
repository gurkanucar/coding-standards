# Veritabanı

[🇬🇧 English](database.md) | 🇹🇷 Türkçe

Bu doküman, yeni bir projenin hangi veritabanını kullanacağını belirler. **Varsayılan PostgreSQL'dir.** Basit, küçük projeler bunun yerine **WAL modunda SQLite** kullanabilir. NoSQL veritabanları varsayılan değildir; sadece kanıtlanmış özel bir ihtiyaç için eklenir. Cache ve arama motorları ayrı bir karardır: bkz. [cache-and-search.tr.md](cache-and-search.tr.md).

## Ölçeğe göre özet

| Ölçek | Seçim | Neden (tek satır) |
| --- | --- | --- |
| Küçük, basit | SQLite (WAL modu) | Çalıştırılacak sunucu yok, yedeklenecek tek dosya; tek sunucu ve az yazma için yeterince hızlı |
| Küçük, diğer durumlar | PostgreSQL | Varsayılan; sonradan migration gerekmez |
| Orta | PostgreSQL | Concurrent yazma, çok sayıda uygulama instance'ı, zengin özellikler, standart araçlar |
| Büyük | PostgreSQL (gerektikçe replica, pooling, partitioning ile) | Aynı motorla çok ileri ölçeklenir; NoSQL sadece yanında ve kanıtlanmış özel ihtiyaç için |

## Varsayılan seçim ve nedeni

- **Varsayılan PostgreSQL'dir.** Güçlü transaction'lara, okuma ve yazmada gerçek concurrency'ye sahip olgun bir ilişkisel veritabanıdır. Erken dönemde ek sistem ihtiyacını ortadan kaldıran özellikler sunar: yarı yapısal veri için `JSONB`, full-text search, materialized view'lar, `LISTEN/NOTIFY` ve veritabanı tabanlı queue için `SELECT ... FOR UPDATE SKIP LOCKED` (bkz. [messaging.tr.md](messaging.tr.md)). PostGIS ve pgvector gibi eklentiler coğrafi ve vektör aramayı karşılar. [backend.tr.md](backend.tr.md) içindeki her backend stack'inin birinci sınıf driver'ı vardır.
- **Basit, küçük projeler için SQLite + WAL.** Uygulamanın tamamı tek sunucuda çalışıyorsa dosya tabanlı bir veritabanı; bir container'ı, bir ağ geçişini, bir parolayı ve bir yedekleme işini ortadan kaldırır. WAL modunda okuyucular yazanı, yazan da okuyucuları bloklamaz; bu çoğu küçük uygulama için yeterlidir.
- **NoSQL varsayılan değildir.** Doküman, key-value veya wide-column veritabanı sadece PostgreSQL'in makul bir eforla karşılayamadığı ölçülmüş bir ihtiyaç varsa eklenir. PostgreSQL'in yerine değil, yanına eklenir.
- **Önce ilişkisel model.** Hem SQLite'ta hem PostgreSQL'de tablolar, foreign key'ler, constraint'ler ve versiyonlu migration'lar kullanılır. `JSONB` gerçekten sabit şekli olmayan veri içindir; şema tasarımını atlamanın yolu değildir.

## Seçenekler

### SQLite (WAL modu)

- **Ne zaman seçilir:** tek sunucuda tek uygulama instance'ı olarak çalışan basit, küçük bir proje: MVP, iç araç, yan proje, cihaz veya edge uygulaması.
- **Uygun olduğunun sinyalleri:** tek sunucu; yazan tek bir uygulama process'i (veya aynı makinede birkaç tane); kısa yazma transaction'larıyla az sayıda concurrent yazma; sunucu diskine rahatça sığan veri boyutu; yedeklemenin "tek veritabanını güvenli şekilde object storage'a kopyala" olabilmesi.
- **Ödünleşimler:** aynı anda sadece bir yazan olabilir; concurrent yazanlar bekler ve `SQLITE_BUSY` alabilir. Ağ erişimi yoktur: veritabanı dosyası yerel diskte olmalıdır, asla NFS veya başka bir ağ dosya sisteminde olmaz. `FOR UPDATE SKIP LOCKED`, `LISTEN/NOTIFY`, row-level security ve yerleşik replikasyon yoktur. Tablolar `STRICT` tanımlanmadıkça tip kontrolü gevşektir.
- **İşletme maliyeti:** neredeyse sıfır. Sunucu process'i yoktur. Yedekleme `VACUUM INTO` veya online backup API'si (`sqlite3 app.db ".backup ..."`) ile yapılır; Litestream gibi bir araçla object storage'a sürekli replikasyon mümkündür. Uygulama çalışırken `.db` dosyası tek başına kopyalanmaz: son commit'ler `-wal` dosyasındadır.

Her bağlantıda önerilen ayarlar:

```sql
PRAGMA journal_mode = WAL;     -- kalıcıdır, yine de açılışta ayarlanır
PRAGMA busy_timeout = 5000;    -- kilitte hemen hata vermek yerine bekler
PRAGMA foreign_keys = ON;      -- SQLite'ta varsayılan olarak kapalıdır
PRAGMA synchronous = NORMAL;   -- WAL ile yaygın ve güvenli seçim
```

Yazma transaction'ları `BEGIN IMMEDIATE` ile başlatılır; böylece önce okuyup sonra yazan bir transaction lock yükseltmesinde yarı yolda hata vermez.

### PostgreSQL

- **Ne zaman seçilir:** yukarıdaki SQLite durumuna açıkça uymayan her proje; her orta ve büyük proje.
- **Uygun olduğunun sinyalleri:** birden fazla uygulama instance'ı; çok sayıda kullanıcıdan veya worker'dan concurrent yazma; veritabanı tabanlı queue veya outbox; sıkı izolasyon gerektiren multi-tenant veri; transactional trafiğin yanında raporlama sorguları.
- **Ödünleşimler:** çalıştırılacak, güncellenecek, izlenecek ve yedeklenecek bir sunucu vardır. Her bağlantı bir process'tir; bağlantı sayısı yönetilmelidir; uygulama instance'ları çoğalınca bir pooler (ör. PgBouncer) gerekir. Veri büyüdükçe vacuum ve index bakımı biraz ilgi ister.
- **İşletme maliyeti:** Docker Compose'ta bir container veya Dokploy'un yönettiği bir veritabanı (bkz. [deployment.tr.md](deployment.tr.md)). Günlük mantıksal yedek (`pg_dump`) asgari şarttır; point-in-time recovery için pgBackRest veya WAL-G gibi bir araçla WAL arşivleme eklenir. Geri yükleme düzenli olarak test edilir.

### NoSQL (sadece kanıtlanmış özel ihtiyaç için)

- **Ne zaman seçilir:** PostgreSQL denenip ölçüldükten sonra iyi karşılayamadığı belirli bir iş yükü: basit kayıtlarda çok yüksek yazma hacmi, ölçekte gerçekten şemasız bir veri modeli veya platformun zorunlu kıldığı yönetilen bir servis.
- **Sinyaller:** gerçek veriyle yapılan ölçümler PostgreSQL'in (doğru index, partitioning ve `JSONB` ile) ihtiyacı karşılayamadığını gösteriyor; erişim deseni join veya kayıtlar arası transaction içermeyen basit key tabanlı okumalar.
- **Ödünleşimler:** çalıştırılacak, yedeklenecek ve güvenliği sağlanacak ikinci bir veritabanı; daha zayıf veya farklı tutarlılık garantileri; iki sisteme dağılan veri senkronizasyon ister (outbox veya CDC). Kaynak kayıt sistemi olarak PostgreSQL'in yerini almaz.
- **İşletme maliyeti:** tamamen ek bir operasyon yığını. Cache olarak Redis farklı bir karardır; bkz. [cache-and-search.tr.md](cache-and-search.tr.md).

## Örnek senaryolar

Bunlar kararların nasıl uygulandığını gösteren örnek senaryolardır. Gerçek projeler değildir.

| Senaryo | Ölçek | Kısıtlar | Seçim | Neden |
| --- | --- | --- | --- | --- |
| İki kişinin kullandığı kişisel harcama takibi | Küçük | Tek VPS, dakikada birkaç yazma, ucuz yedekleme | **SQLite (WAL)** | Tek sunucu, az yazma; yedek tek bir güvenli dosya kopyası |
| Gece çalışan import job'ı olan iç envanter aracı | Küçük | Tek sunucu, tek uygulama instance'ı, kısa import'lar | **SQLite (WAL)** | Import tek yazandır; okuyucular bu sırada çalışmaya devam eder |
| Birden fazla uygulama instance'ı ve background worker'ları olan B2B SaaS | Orta | Concurrent yazma, outbox, job queue'su | **PostgreSQL** | Çok sayıda yazan ve `SKIP LOCKED` queue'lar sunucu tabanlı veritabanı ister |
| Takip geçmişi ve raporlaması olan lojistik platformu | Büyük | Yüksek yazma hacmi, büyük tablolar, birden fazla ekip | Partitioning, read replica ve PgBouncer ile **PostgreSQL** | Aynı motor ölçeklenir; raporlama replica'lara taşınır |

## Bir sonraki seviyeye ne zaman geçilir

Aşağıdakilerden biri ortaya çıktığında **SQLite → PostgreSQL**:

- Uygulamanın birden fazla sunucuda veya yazan birden fazla instance olarak çalışması gerekiyor.
- Kısa transaction'lara ve ayarlı `busy_timeout`'a rağmen normal yükte loglarda `SQLITE_BUSY` hataları veya lock beklemeleri görülüyor.
- Yazma transaction'larının uzun olması gerekiyor (büyük import'lar, batch güncellemeler) ve kullanıcıları blokluyor.
- Bir özellik `SKIP LOCKED` queue, `LISTEN/NOTIFY`, row-level security veya replikasyon gerektiriyor.
- Kurtarma ihtiyacı "son yedeği geri yükle"nin ötesine geçiyor (point-in-time recovery, hot standby).

Geçiş yolu: SQL ilk günden taşınabilir tutulur (standart tipler, açık constraint'ler, SQLite'a özgü numara yok); şema projenin migration aracıyla PostgreSQL'de yeniden oluşturulur; veri kopyalanır (pgloader gibi bir araç SQLite'ı doğrudan okuyabilir); test suite PostgreSQL'e karşı çalıştırılır; ardından kısa bir bakım penceresinde bağlantı adresi değiştirilir.

**Tek PostgreSQL → ölçeklenmiş PostgreSQL** bu sırayla ve her adım sadece ölçüldüğünde:

1. Sorgular ve index'ler düzeltilir (`EXPLAIN ANALYZE`, `pg_stat_statements`).
2. Sınır sorgu süresi değil bağlantı sayısıysa bir connection pooler eklenir.
3. Sınır primary üzerindeki okuma yüküyse ve okumalar küçük bir gecikmeyi tolere edebiliyorsa read replica eklenir.
4. Çok büyük, zamana dayalı tablolar partition'lanır.
5. Bir modüle kendi veritabanı ancak modül ayrı bir servis olduğunda verilir (bkz. [architecture-style.tr.md](architecture-style.tr.md)).

## Anti-pattern'ler

- "Şema değişebilir" diye NoSQL veritabanı seçmek; şema değişikliğini migration'lar karşılar.
- SQLite'ı ağ dosya sisteminde kullanmak veya tek bir SQLite dosyasını sunucular arasında paylaşmak.
- Çalışan bir SQLite dosyasını `-wal` dosyası olmadan veya backup API'si kullanmadan kopyalamak.
- SQLite'ta `foreign_keys`'i kapalı bırakmak.
- Tablo tasarlamamak için her şeyi `JSONB` kolonlarında saklamak.
- Pool olmadan her istekte yeni bir PostgreSQL bağlantısı açmak.
- Index'ler ve sorgular kontrol edilmeden read replica, sharding veya ikinci bir veritabanı eklemek.
- Geri yüklemesi test edilmemiş PostgreSQL çalıştırmak.
