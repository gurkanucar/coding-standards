# Altyapı ve Deployment

[🇬🇧 English](infrastructure-and-deployment.md) | 🇹🇷 Türkçe

Bu doküman, bir VPS üzerindeki Docker Compose deployment'ını (Dokploy ile ya da onsuz) en sık kolay ele geçirilir
veya kolay kaybedilir hale getiren hataları anlatır: internetten erişilebilen veritabanları ve admin panelleri, zayıf
SSH, host seviyesinde yetkisi olan container'lar, eksik TLS, test edilmemiş yedekler, yamalanmamış sistemler,
sabitlenmemiş image'lar ve kaynak limiti olmaması. Uygulama kodu kusursuz olsa bile tek bir açık port her şeyi açığa
çıkarabilir. Otomatik tarayıcılar açık PostgreSQL, Redis, RabbitMQ ve admin portlarını sunucu yayına çıktıktan
saatler içinde bulur; bu yüzden bu varsayılanlar ilk deploy'dan itibaren önemlidir. Platform seçiminin kendisi
[deployment](../architecture/technology-selection/deployment.tr.md)'da anlatılır.

## Hızlı kontrol listesi

- [ ] Veritabanları, Redis ve RabbitMQ'nun publish edilmiş port'u yoktur ya da `127.0.0.1`'e bağlıdır; dışarıdan kontrol edilmiştir.
- [ ] Firewall kuralları dışarıdan doğrulanır; Docker'ın publish ettiği port'ların `ufw`'yu atladığı bilinir.
- [ ] Admin panellerine (Dokploy, RabbitMQ management, pgAdmin, Grafana) sadece VPN/SSH tüneli ya da IP allowlist ile, varsayılan olmayan bilgilerle erişilir.
- [ ] SSH: sadece key ile giriş, root girişi yok, `sshd -T` ile kontrol edilmiş.
- [ ] Container'lar root olmayan bir kullanıcıyla çalışır, asla `privileged` değildir ve Docker socket'ini mount etmez.
- [ ] Her açık endpoint otomatik yenilenen HTTPS kullanır, HTTP HTTPS'e yönlenir, HSTS açıktır.
- [ ] Yedekler şifrelidir, sunucunun dışında saklanır ve restore düzenli olarak test edilir.
- [ ] OS güvenlik güncellemeleri otomatik kurulur; reboot'lar planlanır.
- [ ] Image'lar bir sürüme (veya digest'e) sabitlenir, review edilen PR'larla güncellenir ve taranır.
- [ ] Her servisin bellek/CPU limiti ve log rotasyonu vardır.
- [ ] Uygulama veritabanına en az yetkiye sahip bir kullanıcıyla bağlanır (superuser yok, DDL yok); migration'lar ayrı bir rol kullanır.
- [ ] CDN veya proxy arkasında origin sadece proxy'den trafik kabul eder ve IP'si sızmamıştır.

## İnternete açılan veritabanları ve broker'lar

**Hata:** PostgreSQL, Redis veya RabbitMQ'ya bir `ports:` satırı eklenir ("laptop'tan bağlanabileyim diye") ve
ekip bunu `ufw`'nun engellediğini varsayar.

**Neden tehlikeli:** `"5432:5432"` portu `0.0.0.0` üzerinde, yani her arayüzde publish eder. Docker publish edilen portlar
için kendi iptables kurallarını yazar ve bu trafik `ufw` kuralları değerlendirilmeden container'a route edilir; yani
`ufw deny 5432` onu engellemez. Ardından tarayıcılar varsayılan ve zayıf şifreleri dener; authentication'ı olmayan
bir Redis tam bir veri sızıntısıdır, çoğu zaman daha fazlasıdır. Aynısı RabbitMQ'nun AMQP portu ve Kafka için de
geçerlidir.

```yaml
# ❌ reachable from the whole internet, ufw or not
services:
  postgres:
    image: postgres:17
    ports:
      - "5432:5432"
  redis:
    image: redis:7
    ports:
      - "6379:6379"   # no password either
```

Düzeltilmiş kurulumda yalnızca uygulamaya erişilebilir; veri servisleri internal bir ağdadır:

```mermaid
flowchart LR
    I["İnternet"] -- "web ağı" --> A["api"]
    A -- "backend ağı" --> PG["postgres"]
    A -- "backend ağı" --> R["redis"]
    I -. "publish edilmiş port yok" .-x PG
    I -. "publish edilmiş port yok" .-x R
```

```yaml
# ✅ no published ports; the app reaches them by service name on a private network
services:
  api:
    networks: [backend, web]
  postgres:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/pg_password
    secrets: [pg_password]
    networks: [backend]
  redis:
    image: redis:7
    command: ["redis-server", "--requirepass", "${REDIS_PASSWORD}"]
    networks: [backend]

networks:
  backend:
    internal: true    # no route to or from the outside
  web: {}

secrets:
  pg_password:
    file: ./secrets/pg_password.txt
```

Yerel araçlar için port gerekiyorsa onu loopback'e bağlayın (`"127.0.0.1:5432:5432"`) ve SSH tüneliyle bağlanın
(`ssh -L 5432:127.0.0.1:5432 deploy@server`). Dokploy'da aynı projedeki servisler onun Docker network'ü üzerinden
konuşur; geçici ve kısıtlı olmadıkça bir veritabanına "external port" eklemeyin. VPS'in önüne sağlayıcı seviyesinde
bir firewall (Hetzner Cloud Firewall, AWS security group ve benzerleri) koyun: Docker'ın kurallarından önce filtreler.
Kimlik bilgisi yönetimi [secrets-and-configuration](secrets-and-configuration.tr.md)'da anlatılır.

**Nasıl yakalanır:** `docker ps --format '{{.Names}} {{.Ports}}'` çalıştırıp `0.0.0.0:` veya `[::]:` arayın. Her
altyapı değişikliğinden sonra kendi sunucunuzu başka bir makineden tarayın (`nmap -Pn <server-ip>`).

## Kısıtlamasız açık admin panelleri

**Hata:** Dokploy dashboard'u, RabbitMQ management (15672), pgAdmin, Grafana, Traefik dashboard'u veya benzeri
araçlar internetten erişilebilir; bazen varsayılan bilgilerle (`guest`/`guest`, `admin`/`admin`).

**Neden tehlikeli:** Bu paneller uzaktan kumandadır. Dokploy sunucuya herhangi bir container deploy edebilir, bu da
host'ta root demektir; pgAdmin'de veritabanı bilgileri vardır; RabbitMQ management mesaj okuyup publish edebilir. Zayıf
ya da varsayılan bir şifre veya panelin kendisindeki bir sonraki açık, saldırganın ihtiyacı olan tek şeydir.

```yaml
# ❌ management UI on every interface with the image's default user
services:
  rabbitmq:
    image: rabbitmq:4-management
    ports:
      - "15672:15672"
```

```yaml
# ✅ management UI only on loopback (reach it via SSH tunnel), real credentials
services:
  rabbitmq:
    image: rabbitmq:4-management
    environment:
      RABBITMQ_DEFAULT_USER: ${RABBITMQ_USER}
      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_PASSWORD}
    ports:
      - "127.0.0.1:15672:15672"
    networks: [backend]
```

Bir panelin domain üzerinde olması gerekiyorsa onu IP allowlist ve SSO (Logto, Keycloak veya authentik ile forward
auth) ile Traefik'in arkasına ya da bir VPN'in (WireGuard, Tailscale) arkasına koyun; araç destekliyorsa 2FA açın.

```yaml
# ✅ Traefik v3 labels: HTTPS only, office/VPN IPs only
labels:
  - traefik.http.routers.grafana.rule=Host(`grafana.example.com`)
  - traefik.http.routers.grafana.entrypoints=websecure
  - traefik.http.routers.grafana.tls.certresolver=letsencrypt
  - traefik.http.middlewares.admin-only.ipallowlist.sourcerange=203.0.113.10/32,100.64.0.0/10
  - traefik.http.routers.grafana.middlewares=admin-only
```

Dokploy dashboard'unun kendisini HTTPS'li bir domain üzerinden sunun, güçlü bir şifre (ve sürümünüz sunuyorsa 2FA)
kullanın ve ham portuna dışarıdan erişilemediğinden emin olun (`ufw` Docker portlarını kapsamadığı için sağlayıcı
firewall'u ile).

**Nasıl yakalanır:** Her admin arayüzünün ve erişim yolunun listesini tutun. Harici bir ağdan her panelin portunu ve
domain'ini deneyin; çoğu panel için login sayfasını görebiliyor olmanız bile fazla açıklıktır.

## Şifreyle veya root ile SSH girişi

**Hata:** VPS sağlayıcının varsayılanlarıyla kalır: root girişi açık, şifreyle authentication açık, bazen ilk
root şifresi hâlâ kullanımda.

**Neden tehlikeli:** Açık her SSH portu sürekli şifre tahmin trafiği alır. Zayıf veya başka yerde kullanılmış tek
bir şifre root shell verir; oradan da sunucudaki her container, secret ve yedek gider.

```text
# ❌ /etc/ssh/sshd_config (or a cloud-init drop-in that still enables passwords)
PermitRootLogin yes
PasswordAuthentication yes
```

```text
# ✅ /etc/ssh/sshd_config.d/00-hardening.conf
# sshd uses the first value it reads, and drop-ins are read in name order, so "00-" wins
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers deploy
```

Önce sudo yetkili ve SSH key'li, root olmayan bir `deploy` kullanıcısı oluşturun; config'i `sudo sshd -t && sudo
systemctl reload ssh` ile uygulayın ve yeni bir giriş çalışana kadar mevcut session'ı açık tutun. Kişi başına bir
ed25519 key kullanın ve ayrılan kişilerin key'lerini silin. İsteğe bağlı olarak 22. portu sağlayıcı firewall'unda
bilinen IP'lere kısıtlayın ya da SSH'a sadece VPN üzerinden ulaşın.

**Nasıl yakalanır:** `sudo sshd -T | grep -Ei 'permitrootlogin|passwordauthentication|kbdinteractive'` geçerli
değerleri gösterir. Dışarıdan `ssh -o PreferredAuthentications=password root@<server-ip>` reddedilmelidir.

## Root, privileged veya Docker socket'li çalışan container'lar

**Hata:** Uygulama container'ları root olarak çalışır (varsayılan budur), bazıları `privileged: true` ile çalışır,
bazıları da "container istatistiklerini okumak için" `/var/run/docker.sock`'u mount eder.

**Neden tehlikeli:** Uygulamadaki bir uzaktan kod çalıştırma açığı container içinde root olarak çalışır; bu da
container'dan kaçmayı ve kurcalamayı çok kolaylaştırır. `privileged: true` izolasyonun çoğunu kaldırır. Docker
socket'ine erişim host'ta root demektir: onunla konuşabilen herkes `/`'yi mount eden bir container başlatabilir.
Tek bir açıklı dependency tüm sunucunun ele geçirilmesine dönüşür.

```yaml
# ❌ root user, full privileges, host control through the socket
services:
  api:
    image: registry.example.com/api:1.4.2
    privileged: true
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
```

```dockerfile
# ✅ Dockerfile: run as an unprivileged user
FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node . .
USER node
CMD ["node", "dist/server.js"]
```

```yaml
# ✅ compose: drop privileges the app does not need
services:
  api:
    image: registry.example.com/api:1.4.2
    user: "1000:1000"
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
```

Dokploy ve Traefik'in kendisi socket'e ihtiyaç duyar; bu platformun bilinen bir bedelidir, bu yüzden onları güncel
tutun ve dashboard'larını kısıtlayın. Uygulama container'larına socket vermeyin. Bir aracın container bilgisini
okuması gerekiyorsa araya sadece ihtiyaç duyduğu endpoint'lere izin veren, salt okunur bir socket proxy koyun.

**Nasıl yakalanır:** Review'da `privileged`, `docker.sock`, `network_mode: host`, `pid: host` ve Dockerfile'da eksik
`USER` yazılı bir gerekçe ister. `docker inspect --format '{{.Name}} {{.Config.User}}' $(docker ps -q)` root olarak
çalışan container'ları (boş user) gösterir.

## Eksik veya yanlış konfigüre edilmiş TLS

**Hata:** Uygulama veya API düz HTTP üzerinden sunulur, HTTP redirect edilmez, sertifikalar elle yenilenir (ve süresi
dolar) ya da servisler sunucular arasında düz bağlantıyla konuşur.

**Neden tehlikeli:** TLS olmadan login istekleri, token'lar ve cookie'ler her ağdan açık metin olarak geçer ve yolda
değiştirilebilir. Süresi dolmuş bir sertifika bir kesintidir ve kullanıcılara uyarıları geçip tıklamayı öğretir.
İnternet üzerinden iki VPS arasındaki TLS'siz bir veritabanı bağlantısı kimlik bilgilerini ve veriyi sızdırır.

```yaml
# ❌ only the HTTP entrypoint; no certificate, no redirect
labels:
  - traefik.http.routers.api.rule=Host(`api.example.com`)
  - traefik.http.routers.api.entrypoints=web
```

```yaml
# ✅ HTTPS with automatic certificates, HTTP redirected, HSTS on
labels:
  - traefik.http.routers.api.rule=Host(`api.example.com`)
  - traefik.http.routers.api.entrypoints=websecure
  - traefik.http.routers.api.tls.certresolver=letsencrypt
  - traefik.http.routers.api.middlewares=hsts
  - traefik.http.middlewares.hsts.headers.stsSeconds=31536000
  - traefik.http.middlewares.hsts.headers.stsIncludeSubdomains=true
  - traefik.http.routers.api-http.rule=Host(`api.example.com`)
  - traefik.http.routers.api-http.entrypoints=web
  - traefik.http.routers.api-http.middlewares=to-https
  - traefik.http.middlewares.to-https.redirectscheme.scheme=https
```

Dokploy'da domain'i HTTPS ve Let's Encrypt sağlayıcısıyla ekleyin, eşdeğer konfigürasyonu o üretir; resolver adı
Traefik kurulumunuzla eşleşmelidir. Host'tan çıkan veritabanı bağlantılarında istemcide TLS zorunlu tutun
(PostgreSQL için `sslmode=verify-full`). Tarayıcı tarafı header'lar (CSP ve diğerleri)
[frontend-security](frontend-security.tr.md)'de anlatılır.

**Nasıl yakalanır:** `curl -I http://api.example.com` redirect etmelidir; `curl -I https://api.example.com`
`strict-transport-security` göstermelidir. Sertifika bitiş tarihlerini izleyin ve kurulum değişikliklerinden sonra
açık endpoint'leri harici bir TLS tarayıcısıyla test edin.

## Şifresiz, test edilmemiş veya aynı sunucudaki yedekler

**Hata:** Bir cron job `pg_dump` dosyalarını aynı VPS'teki bir klasöre şifresiz yazar ve bugüne kadar hiç kimse
birini geri yüklememiştir.

**Neden tehlikeli:** Disk arızası, silinen sunucu, ransomware veya root yetkisi olan bir saldırgan veritabanını ve
yedeklerini birlikte götürür. Bir bucket'a kopyalanan şifresiz dump'lar, bucket veya kimlik bilgileri sızarsa tam bir
veri sızıntısıdır. Hiç geri yüklenmemiş bir yedek bir tahmindir: job sessizce hata veriyor, bir veritabanını atlıyor
ya da yüklenemeyen bir dump üretiyor olabilir.

```bash
# ❌ same disk, plain text, no retention, never verified
pg_dump "$DATABASE_URL" > /var/backups/db.sql
```

Yedek sunucudan şifreli çıkar ve zamanlanmış bir iş geri yüklenebildiğini kanıtlar:

```mermaid
flowchart LR
    subgraph prod["Production sunucusu"]
        D["pg_dump --format=custom"] --> E["age -r (public key)"]
    end
    E --> S3[("S3 bucket<br/>yazabilir, silemez")]
    subgraph test["Zamanlanmış restore testi"]
        X["age -d (key prod'da değil)"] --> R["Geçici veritabanına<br/>pg_restore"]
        R --> Q["Kontrol sorgusu"]
    end
    S3 --> X
```

```bash
# ✅ compressed custom format, encrypted with a public key, streamed off the server
set -euo pipefail
pg_dump --format=custom "$DATABASE_URL" \
  | age -r "$BACKUP_AGE_RECIPIENT" \
  | aws s3 cp - "s3://example-backups/db/$(date -u +%Y%m%dT%H%M%SZ).dump.age"
```

```bash
# ✅ scheduled restore test into a throwaway database, with a sanity query
aws s3 cp "s3://example-backups/db/$LATEST" - \
  | age -d -i /secure/backup-key.txt \
  | pg_restore --no-owner --dbname "$RESTORE_TEST_URL"
psql "$RESTORE_TEST_URL" -c "select count(*) from orders"
```

Şifre çözme key'i production sunucusunda saklanmaz; sunucudaki bucket kimlik bilgileri yazabilir ama silemez (ya
da bucket'ta object lock / versioning açıktır). Dokploy'un S3 hedefine yaptığı dahili veritabanı yedekleri
kullanılabilir; yine de hedefte şifreleme ve restore testi gerekir. Restore adımlarını bir runbook'ta tutun ve bir
restore'un ne kadar sürdüğünü kaydedin.

**Nasıl yakalanır:** En yeni yedek beklenenden eskiyse alarm üretin. Restore testini en az ayda bir çalıştırın ve
başarısız bir restore'u olay (incident) olarak ele alın.

## OS güvenlik güncellemelerinin yapılmaması

**Hata:** VPS bir kez kurulur ve hiç yamalanmaz; kernel, OpenSSH, OpenSSL ve Docker Engine kurulum günündeki
sürümlerinde kalır.

**Neden tehlikeli:** İnternete açık paketlerdeki bilinen açıklar duyurulduktan kısa süre sonra taranmaya başlar.
Yamalanmamış bir OpenSSH veya container runtime'daki bir kaçış açığı küçük bir girişi tam bir ele geçirmeye çevirir;
üstelik düzeltme genellikle haftalardır hazırdır.

```text
# ❌ /etc/apt/apt.conf.d/20auto-upgrades with automatic updates off
APT::Periodic::Update-Package-Lists "0";
APT::Periodic::Unattended-Upgrade "0";
```

```text
# ✅ security updates installed every day by unattended-upgrades
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
```

`sudo apt install unattended-upgrades` ile kurun ve `sudo dpkg-reconfigure --priority=low unattended-upgrades` ile
açın. Kernel güncellemeleri reboot ister: `/var/run/reboot-required` dosyasını kontrol edin ve bir bakım penceresinde
reboot edin. Docker Engine ve Dokploy'u da sürüm notlarını okuyarak planlı şekilde güncelleyin.

**Nasıl yakalanır:** Bekleyen güvenlik güncellemeleri ve gereken reboot için haftalık bir kontrol (veya monitoring
alarmı). Yamalı olması gereken bir sunucuda `apt list --upgradable` kısa olmalıdır.

## Sabitlenmemiş ve güncellenmeyen image'lar

**Hata:** Servisler `:latest` veya sadece major tag kullanır ve hiç yeniden build edilmez; ya da yeniden build
edilir ve sessizce farklı bir image çeker.

**Neden tehlikeli:** `latest` ile bir redeploy, kimse review etmeden yeni bir major sürüm (veriyi veya config'i
bozan) ya da ele geçirilmiş bir upstream image getirebilir. Güncelleme yapılmazsa image bilinen açıklı OS
paketlerini ve runtime'ları aylarca taşır. İkisi de production'da neyin çalıştığını söylemeyi imkânsız kılar.

```yaml
# ❌ what is running depends on the day of the deploy
services:
  postgres:
    image: postgres:latest
  api:
    build: .   # Dockerfile: FROM node
```

```yaml
# ✅ explicit version (optionally a digest), changed only through a reviewed PR
services:
  postgres:
    image: postgres:17-alpine@sha256:<digest>
  api:
    image: registry.example.com/api:1.4.2
```

Image tag'leri ve digest'leri için PR'ları Renovate veya Dependabot açsın, image'ları CI'da tarayın (Trivy, Grype,
Docker Scout) ve base image düzeltmeleri girsin diye kendi image'larınızı düzenli olarak yeniden build edin.
Veritabanlarında major sürüm yükseltmelerini bir migration planıyla, bilinçli yapın. Lockfile, registry ve CI
pipeline riskleri [dependencies-and-supply-chain](dependencies-and-supply-chain.tr.md)'de anlatılır.

**Nasıl yakalanır:** Compose dosyalarında ve Dockerfile'larda `:latest` ve tag'siz `FROM` satırlarını arayın. Image
tarayıcısının kritik bulgularında CI'ı kırın; istisnalar için yazılı bir süreç olsun.

## Kaynak limiti olmaması

**Hata:** Container'ların bellek veya CPU limiti yoktur ve Docker'ın varsayılan `json-file` log driver'ında boyut
limiti yoktur.

**Neden tehlikeli:** Tek bir bellek sızıntısı, ağır bir sorgu ya da ani bir trafik artışı bir container'ın bütün
VPS'i almasına yol açar; kernel'in OOM killer'ı da suçlu yerine PostgreSQL'i veya Dokploy'u öldürebilir. Rotasyonsuz
log'lar diski doldurur ve dolu bir disk veritabanını durdurur. Ucuz bir istek yağdırma saldırısı tam bir kesintiye
dönüşür.

```yaml
# ❌ unlimited memory, CPU and logs
services:
  api:
    image: registry.example.com/api:1.4.2
```

```yaml
# ✅ limits sized from real usage, rotated logs, automatic restart
services:
  api:
    image: registry.example.com/api:1.4.2
    restart: unless-stopped
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

Veritabanı ve OS için pay bırakın; PostgreSQL'in `max_connections` değerini ve uygulamanın pool boyutunu verdiğiniz
belleğe göre ayarlayın. Dokploy'da limitleri her servisin gelişmiş (advanced) ayarlarından verin. İstek seviyesindeki
limitler (rate limit, body boyutu) uygulamaya aittir, bkz. [api-vulnerabilities](api-vulnerabilities.tr.md).

**Nasıl yakalanır:** `docker stats --no-stream` kullanımı limitlerle birlikte gösterir (`LIMIT` host belleğine
eşitse limit yoktur). Disk kullanımı ve bellek baskısı için alarm kurun; bkz.
[logging-and-monitoring](logging-and-monitoring.tr.md).

## Uygulamanın veritabanına superuser olarak bağlanması

**Hata:** API her şey için `postgres` superuser'ını (veya veritabanı sahibini) kullanır: hem migration'ları çalıştırmak hem istekleri karşılamak için.

**Neden tehlikeli:** Herhangi bir SQL injection ya da çalıştırmaması gereken bir sorguyu çalıştıran herhangi bir bug tam yetkiyle çalışır: tablo silebilir, sunucudaki bütün veritabanlarını okuyabilir, rol oluşturabilir ve superuser olarak `COPY ... PROGRAM` ile sunucuda program bile çalıştırabilir. En az yetkiye sahip bir kullanıcı, aynı bug'ı çok daha küçük bir olaya çevirir.

```yaml
# ❌ the app connects as the superuser created by the image
services:
  api:
    environment:
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/app
```

```sql
-- ✅ separate roles: migrations own the schema, the app only reads and writes data
CREATE ROLE app_migrator LOGIN PASSWORD '...';
CREATE ROLE app_user LOGIN PASSWORD '...';

-- run as a superuser (or the database owner)
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO app_migrator;
GRANT USAGE ON SCHEMA public TO app_user;

-- run as app_migrator, so the grants cover the tables it creates in migrations
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
```

Migration aracı (Flyway, Liquibase, goose, Drizzle) ayrı bir adımda `app_migrator` olarak bağlanır; çalışan uygulama DDL yetkisi olmayan `app_user` olarak bağlanır. Raporlama ve analiz araçlarına kendi read-only rolleri verilir.

**Nasıl yakalanır:** Production connection string'indeki kullanıcıya bakın. `psql`'de `\du` uygulamanın rolü için `Superuser` göstermemeli, uygulamanın kullanıcısıyla çalıştırılan `DROP TABLE` başarısız olmalıdır.

## CDN veya proxy'nin etrafından dolaşılarak erişilebilen origin sunucu

**Hata:** Site TLS, cache, WAF ve DDoS koruması için Cloudflare'in (veya başka bir proxy/CDN'in) arkasındadır ama VPS hâlâ 80/443 portlarında her yerden trafik kabul eder ve IP adresi bilinmektedir.

**Neden tehlikeli:** Koruma sadece trafik proxy'den geçerse çalışır. Origin IP'si kolayca sızar: eski DNS kayıtları, DNS geçmişi servisleri, proxy'lenmemiş bir subdomain (`mail.`, `ftp.`, `dokploy.`), doğrudan sunucudan gönderilen e-postalar, certificate transparency logları. IP'yi bulan saldırgan istekleri doğrudan sunucuya gönderir: WAF yok, uçta rate limit yok, DDoS koruması yok; proxy header'larına güvenen IP tabanlı kurallar da kandırılabilir.

```bash
# ✅ allow ports 80/443 only from the proxy's published IP ranges (example: Cloudflare)
for range in $(curl -s https://www.cloudflare.com/ips-v4); do
  ufw allow proto tcp from "$range" to any port 80,443
done
```

IP aralığı listesini güncel tutun (veya sunucunun hiç açık porta ihtiyaç duymaması için proxy'nin tunnel'ını, örneğin Cloudflare Tunnel'ı kullanın). Bütün public subdomain'leri proxy'leyin ya da başka bir sunucuya taşıyın, e-postaları bir mail sağlayıcısı üzerinden gönderin; eski IP public olduysa proxy'nin arkasına geçtikten sonra sunucunun IP'sini değiştirin. İstemci IP'sini proxy header'ından (`CF-Connecting-IP`) sadece istek proxy'nin aralıklarından geliyorsa okuyun. Docker'ın publish edilen portlarının `ufw`'yi atladığını unutmayın; bu dokümanın ilk bölümüne bakın.

**Nasıl yakalanır:** Dışarıdan, sitenin `Host` header'ıyla doğrudan sunucunun IP'sine istek gönderin; timeout'a düşmeli veya reddedilmelidir.

## Kaynaklar

- [OWASP Top 10: A05 Security Misconfiguration](https://owasp.org/Top10/A05_2021-Security_Misconfiguration/)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
- [OWASP Transport Layer Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html)
- [OWASP HTTP Strict Transport Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Strict_Transport_Security_Cheat_Sheet.html)
- [Docker: Packet filtering and firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- [Docker Engine security](https://docs.docker.com/engine/security/)
- [Compose file: deploy (resources)](https://docs.docker.com/reference/compose-file/deploy/)
- [OpenBSD manual: sshd_config](https://man.openbsd.org/sshd_config)
- [Debian Wiki: UnattendedUpgrades](https://wiki.debian.org/UnattendedUpgrades)
- [Dokploy documentation](https://docs.dokploy.com/)
