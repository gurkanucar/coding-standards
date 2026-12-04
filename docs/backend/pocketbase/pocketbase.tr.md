# PocketBase Backend Standartları

[🇬🇧 English](pocketbase.md) | 🇹🇷 Türkçe

Tüm PocketBase projelerimde geçerli kurallar. Önceki projelerde (canlıda yaşanan hatalar ve geçici PocketBase'e karşı yazılan testler) öğrenilenlerden derlendi. Bölümler iki türlüdür:

- **Standart:** her projede uygulanır (sürüm, yapı, hook kuralları, ayarlar, log, e-posta, güvenlik, deployment, yedek, test).
- **Katalog:** yalnızca özellik gerekiyorsa uygulanır (senkron, realtime, roller, mesajlaşma, moderasyon, sosyal akışlar). Yetki, kota ve saklama politikası tanımlanmadan bu özellikleri açma.

Metinde `<app>` proje kısa adıdır (`policygen`, `flowly` …).

---

## 1. Sürüm politikası: her zaman en son kararlı sürüm

### Kaynak adresler (GitHub'dan taşındı)

PocketBase **GitHub'dan ayrıldı**. `github.com/pocketbase/pocketbase` 26 Ekim 2026'da arşivlendi (salt okunur). GitHub'daki son sürüm **v0.40.6**; sonraki sürümler (0.41+) **yalnızca yeni adreste** yayınlanır. GitHub releases API'si veya `github.com/.../releases/download/...` ile sürüm çeken script, Dockerfile ve CI eski sürümde takılı kalır; bunlar güncellenmeli.

| Ne | Adres |
| --- | --- |
| Repository | https://ganigeorgiev.com/pocketbase/pocketbase |
| Sürümler | https://ganigeorgiev.com/pocketbase/pocketbase/releases |
| Sürüm akışı (Atom) | https://ganigeorgiev.com/meta/pocketbase/pocketbase/releases.atom |
| İkili indirme | `https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v<V>/pocketbase_<V>_<os>_<arch>.zip` |
| Soru/hata bildirimi | Repository'deki **Discussions**; GitHub issue/PR artık kullanılmıyor |
| Dokümantasyon | https://pocketbase.io/docs/ (değişmedi) |

Bu belge yazılırken (Aralık 2026) en son sürüm **v0.43.0** (30 Kasım 2026). Dokümanın kendi uyarısı: PocketBase 1.0'a kadar "production critical" uygulamalar için önerilmez. Kritik veride yedek (§10) ve sürüm disiplini bu yüzden zorunludur.

### Kurallar

- **Yeni proje** her zaman PocketBase'in **en son kararlı sürümüyle** başlar. Başlamadan kontrol et:
  ```sh
  curl -s https://ganigeorgiev.com/meta/pocketbase/pocketbase/releases.atom \
    | grep -oE '<title>v[0-9.]+' | head -1 | sed 's/<title>v//'
  ```
- **Mevcut projeler** en son sürüme yükseltilir; ama yükseltme her zaman **ayrı bir değişiklik** (ayrı commit/PR) olur. PocketBase henüz 1.0 değil ve ara sürümlerde kırıcı değişiklik gelir. Önce sürüm notlarındaki ⚠️ maddelerini oku (sürümler sayfası veya Atom akışı), sonra testleri (bkz. §13) yeni sürümle çalıştır. Çok sürüm atlanıyorsa aradaki her sürümün notunu oku.
- "Latest" kullanmak, sürümü **yüzer bırakmak** değildir. Dockerfile'da en son sürümün **tam numarası** sabitlenir; böylece aynı commit her zaman aynı imajı üretir, yükseltme bilinçli yapılır:
  ```dockerfile
  ARG PB_VERSION=0.43.0   # yazarken en son kararlı sürüm; yükseltmede güncelle
  ARG TARGETARCH          # varsayılan VERME: BuildKit platformu doldurur
  RUN apk add --no-cache ca-certificates tzdata wget unzip \
   && wget -q -O /tmp/pb.zip \
        "https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip" \
   && unzip /tmp/pb.zip -d /pb && rm /tmp/pb.zip
  ```
- `ARG TARGETARCH`'a varsayılan değer (`=amd64`) yazma: BuildKit'in otomatik platform değerini ezer, ARM sunucuya amd64 ikilisi iner ve emülasyonla yavaş çalışır (Docker testinde yakalandı). Kontrol: `docker exec <c> od -An -tx1 -j18 -N2 /pb/pocketbase` → `b7` arm64, `3e` amd64.
- `./pocketbase update` komutu yalnızca container'sız (systemd) kurulum içindir. Docker'da çalışan container'ı yerinde güncelleme; `PB_VERSION`'ı değiştirip imajı yeniden derle.
- Yerel testlerde kullanılan ikili ile Dockerfile'daki sürüm **aynı** olmalı. JS SDK (`pocketbase` npm) ve Dart SDK da en son sürümde tutulur ve sunucu sürümüyle birlikte yükseltilir.
- Aynı kural yan bileşenler için de geçerli: nginx, Mailpit, Flutter, Node, base imajlar en son kararlı sürümün **sabit etiketiyle** kullanılır (`stable`/`latest` gibi hareketli etiket değil). Ör. Flutter'ı `git clone --depth 1 --branch <son-sürüm>` ile kur; `ghcr.io/cirruslabs/flutter` her sürüm etiketini barındırmayabilir.

## 2. Proje yapısı ve isimlendirme

Çalışır şablon: [`examples/pocketbase/`](https://github.com/gurkanucar/engineering-handbook/tree/main/examples/pocketbase). İçinde `docker-compose.yml`, `docker-compose.local.yml`, `.env.example`, backend Dockerfile, `entrypoint.sh`, saat dilimi ve SMTP ayarlı `main.pb.js` + `lib/mail.js`, az-log migration'ı ve nginx bulunur. Yeni projede kopyala ve `myapp` yer tutucusunu proje adıyla değiştir: `grep -rl myapp . | xargs sed -i '' 's/myapp/<app>/g'` (Linux'ta `sed -i`). Şablon Docker'da uçtan uca denendi (PocketBase 0.43.0, aynı ortak ağda iki proje): projeler arası izolasyon, Mailpit, realtime/SSE, kişi başı rate limit, restart/redeploy, backend kesintisinde 503 ve İstanbul saat dilimi.

```
backend/
  Dockerfile               # PB_VERSION sabit, çok aşamalı derleme
  entrypoint.sh            # migrate up → superuser upsert → serve
  pb_migrations/           # şema + ilk varsayılanlar (commit edilir)
  pb_hooks/
    main.pb.js             # yalnızca route/hook bağlantıları
    lib/                   # iş kuralları: settings.js, mail.js, ...
  tests/                   # geçici PocketBase'e karşı çalışan testler
docker-compose.yml         # prod/test (ports: yok)
docker-compose.local.yml   # yerel port yayınlama
.env.example               # tüm env anahtarları, değersiz
```

- Özel route'lar `/api/<app>/...` altında. Hata cevaplarında makine okunur `code` alanı (`registration_disabled`, `plan_required`, `user_quota_reached`).
- Tek kayıtlık ayar kaydı: koleksiyon `app_settings`, kimlik `<app>config...` (**en az 15 karakter**, ör. `flowlyconfig001`).
- **Docker adları her projede ayrı.** Compose servisleri, ağ alias'ları, ağlar ve volume'ler proje önekiyle adlandırılır. `pb`, `web`, `backend`, `mailpit` gibi genel adlar kullanılmaz.

  | Tür | Ad |
  | --- | --- |
  | Servisler | `<app>-pb`, `<app>-web`, `<app>-mailpit` |
  | nginx'in kullandığı backend alias'ı | `<app>-backend` (yalnızca özel ağda) |
  | Özel ağ | `<app>-net` |
  | Volume | `<app>_pb_data` |

  Neden: aynı Docker host'undaki bütün projeler ortak proxy ağına (`dokploy-network`) bağlanır ve servis adları orada DNS adı olur. İki projede de `pb` varsa nginx'in `pb`'si rastgele birine çözülür; istekler aralıklı olarak **başka projenin veritabanına** gider.
- `container_name` ve ağ/volume için sabit `name:` **verilmez**. Aynı projenin test ve prod'u aynı host'ta çakışır. Compose bunları zaten proje adıyla önekler.
- Aynı projenin test ve prod'u servis adlarını paylaşır. Ayrımı, nginx'in backend'e **yalnızca özel ağdaki** alias üzerinden gitmesi sağlar; bkz. §11.

## 3. Hook ve migration kuralları

- Şema ve ilk varsayılanlar `pb_migrations`; iş kuralları `pb_hooks/lib`; HTTP ve model hook bağlantıları `main.pb.js`.
- **Uygulanmış migration'ı düzenleme.** Canlıya çıkmış şemayı değiştirmek için yeni migration ekle (`col.fields.add(new Field({type: "bool", name: "..."}))`).
- **Automigrate:** hazır ikilide `--automigrate` varsayılan olarak açıktır; panelden yapılan her koleksiyon değişikliği `pb_migrations` içine dosya üretir. Bu yüzden şemayı **yerelde** panelden değiştir, oluşan dosyayı gözden geçirip commit et. Prod'da panelden şema değişikliği yapma: dosya container'da kalır, repoya girmez, sonraki deploy'da kaybolur ve şema sapar. Prod'da `meta.hideControls=true` ayarla (koleksiyon oluşturma/düzenleme kontrollerini panelde gizler).
- Migration'lar yönetici tercihlerini her çalışmada varsayılanla **ezmez**; yalnızca kayıt/alan yoksa oluşturur.
- **Migration'ı Docker olmadan doğrula:** aynı sürümün yerel ikilisini geçici `--dir`, `--migrationsDir`, `--hooksDir` ile çalıştır. Hata ilk açılışta görünür.
- **Callback'ler izoledir.** Her `routerAdd` / hook callback'i ayrı VM'de çalışır; dosya düzeyindeki `const`/`let`/yardımcı fonksiyonlar callback içinde **görünmez**. Sonuç çoğunlukla log'da iz bırakmayan genel `400 "Something went wrong"` olur. Her callback kendi `require(`${__hooks}/lib/x.js`)` çağrısını yapar; sabitler modülün içinde tanımlanır (modülde üst düzey sabit sorun değildir).
- `e.json(...)` yararlı bir değer döndürmez. Hata cevabını yazan yardımcı "cevabı yazdım" bilgisini boolean döndürsün; aksi halde iki cevap art arda yazılır.
- Yalnızca başarılı commit sonrası yapılacak işler (e-posta, dış HTTP, realtime sinyali) `onRecordAfterCreateSuccess` / `onRecordAfterUpdateSuccess` veya transaction sonrası kodda olur. Transaction içinde network/SMTP bekleme.
- İşlem başına `e.app` veya transaction app kullan; transaction içinden global `$app` ile yazma. Yazma işlemleri `$app.runInTransaction` içinde.
- Request hook ile model hook aynı kapsamda değildir: `app.save()` kullanan seed/custom route istemci request hook'una uğramaz. Değişmez kuralları model/DB katmanına koy; superuser istisnasını açıkça kodla.
- `findFirstRecordByFilter` kayıt yoksa **fırlatır**; `try/catch` ile ele al.
- Handler içinde `setTimeout`/`setInterval` yok (concurrent çalıştırma desteklenmez). `require()` ile yüklenen modüller ortak kayıt kullanır; modül düzeyindeki durumu **değiştirme** (cache/sayaç tutma).
- Uzun sürebilecek DB işlemine süre sınırı (v0.43+): `$app.withContext(new TimeoutContext(10)).save(record)`. Go tarafındaki `SaveWithContext` gibi metotlar 0.43'te kaldırıldı; Go eklentisi olan projelerde `app.WithContext(ctx).Save(m)` kullan.
- Genel JSON payload'u için `json` alanı yerine `text` + `JSON.stringify/parse` kullan; goja'da `record.get("jsonField")` ham tür döner.
- **`required` sayı alanında 0 boş sayılır.** 0 geçerli bir değerse (`max_users=0` = sınırsız) alanı `required` yapma; minimumu ≥1 olan sayı alanlarını ise `required` yap.
- Filtre değişkenlerini `{:param}` / `$dbx` ile bağla; girdiyi SQL veya filter ifadesine birleştirme.

## 4. Canlı uygulama ayarları (`app_settings`)

Her projede yeniden başlatma gerektirmeyen operasyonel ayarlar için tek kayıtlı `app_settings` koleksiyonu bulunur. Bütün API kuralları `null` (yalnızca superuser); ekleme/silme engellenir. Panelden `/_/` → Collections → `app_settings` ile düzenlenir.

**Her projede bulunan temel alanlar:**

| Alan | Varsayılan | Davranış |
| --- | --- | --- |
| `registration_enabled` | `true` | E-posta kaydı ve yeni kullanıcı oluşturan OAuth girişini aç/kapat. Mevcut kullanıcılar giriş yapmaya devam eder. |
| `max_users` | `0` | Toplam kullanıcı üst sınırı; **0 = sınırsız**. Mevcut kullanıcılara dokunmaz. |
| `<özellik>_enabled` | ürüne göre | Ana pahalı işlemi duraklatma bayrağı (ör. `generation_enabled`); kapalıyken 503 + `code`. |

**E-posta queue'su varsa:** `mail_queue_enabled` (`true`), `mail_batch_size` (`100`, 1–500), `mail_max_attempts` (`5`, 1–10), `mail_sent_retention_days` (`3`, 1–90), `mail_failed_retention_days` (`7`, 1–90).

Kurallar:

- `lib/settings.js` her işlemde DB'den okur; modül düzeyinde snapshot veya süresiz cache yok. İstek ayarları bir sonraki istekte, cron ayarları bir sonraki çalışmada uygulanır.
- Kayıt kapatma ve kota **sunucuda**: `onRecordCreateRequest(..., "users")` içinde `ForbiddenError("registration_disabled")` / `user_quota_reached`. Arayüzde gizlemek koruma değildir; yeni OAuth kullanıcısı da kontrol edilir.
- `max_users` ayrıca SQLite `BEFORE INSERT` trigger'ıyla korunur; paralel kayıtlar kotayı aşamaz. Superuser'ın doğrudan eklemesi `registration_enabled`'dan muaftır, `max_users`'tan değildir.
- Ayar okuma hatasını sessizce "açık" varsayımına çevirme; işlemi hata ile durdur.
- İstemciye yalnızca gereken kısım açılır: `GET /api/<app>/config` → `registration.enabled/open/reason`, özellik bayrakları, uygulama URL'si, ödeme sağlayıcısının **public** token'ı; `Cache-Control: no-store`. Kullanıcı sayısı, queue ayarları ve secret'lar asla dönmez.
- Yeni ayar eklerken birlikte eklenir: aralık doğrulaması, sunucu kontrolü, superuser-only erişim, güvenli varsayılan, canlı değişiklik testi.
- Log ayarlarının kopyası `app_settings`'e konmaz; tek kaynak PocketBase Settings'tir (§5).

## 5. Log, retention ve disk — varsayılan: az

Performans ve disk için **varsayılan minimum log**dur. Sorun ayıklarken geçici olarak açılır, iş bitince varsayılana döner. Her proje ilk migration'da bunları uygular; panelden yapılan sonraki değişiklikleri bootstrap geri almaz.

| Katman | Varsayılan | Gerekirse |
| --- | --- | --- |
| PocketBase request logları (`/_/` → Settings → Logs) | `minLevel=4` (**WARN**), `maxDays=3`, `logIP=false`, `logAuthId=false` | Geçici `minLevel=0` (INFO) / `-4` (DEBUG); `maxDays=0` log saklamayı tamamen kapatır |
| PocketBase süreci | `serve` **`--dev` olmadan** (dev modu tüm SQL'i stdout'a yazar) | Yalnızca yerelde `--dev` |
| Docker stdout/stderr | `local` driver, `max-size: 10m`, `max-file: 3` | — |
| Nginx | `access_log off`, `error_log ... warn` | Geçici access log |
| E-posta queue'su | gönderilmiş 3 gün, başarısız 7 gün; `pending/sending` silinmez | `app_settings` |
| Uygulama kodu | `logger().warn/error` yalnızca gerçek sorun için; döngü içinde/başarılı yolda INFO yazma | — |

```js
// pb_migrations/xxxx_log_defaults.js
migrate((app) => {
  const s = app.settings()
  s.logs.minLevel = 4
  s.logs.maxDays = 3
  s.logs.logIP = false
  s.logs.logAuthId = false
  s.rateLimits.enabled = true
  s.batch.enabled = false
  app.save(s)
}, () => {})
```

```yaml
# docker-compose.yml — her servis
logging:
  driver: local
  options: { max-size: "10m", max-file: "3" }
```

- Seviyeler: DEBUG=-4, INFO=0, WARN=4, ERROR=8. Loglar ayrı `auxiliary.db` dosyasına batch halinde yazılır; v0.42+ büyük log silmelerinden sonra `auxiliary.db`'yi otomatik `VACUUM` eder. Zararsız ağ kopmaları INFO'dadır, WARN varsayılanında görünmez.
- Log'a asla yazılmaz: parola, token, dosya token'ı/URL'si, e-posta body'si, mesaj içeriği, alıcı adresi. SMTP hatasında queue kimliği + deneme sayısı yazılır; ayrıntı admin'e özel `last_error` alanındadır.
- **İş verisi log değildir:** ödeme idempotency kayıtları, yayın geçmişi, onay (consent) kayıtları, audit kayıtları genel log temizliğine girmez; her biri için ayrı saklama kararı verilir.
- Retention satırları siler ama SQLite dosyası hemen küçülmez (boş sayfalar yeniden kullanılır). Canlı `.db`/WAL dosyasını elle silme; fiziksel küçültme gerekiyorsa doğrulanmış yedek + planlı bakımda `VACUUM`. Docker log ayarı eski container'ların büyümüş loglarını geriye dönük düzeltmez; yeni deploy'da geçerli olur.

## 6. E-posta: gerçek SMTP veya Mailpit (`APP_ENV`)

SMTP ayarı panelden değil **env'den** yapılır; `onBootstrap` her başlangıçta PocketBase Settings'e yazar (`lib/mail.js` → `applyFromEnv`). Panelden elle yapılan Mail değişikliği sonraki açılışta ezilir.

| `APP_ENV` | Davranış |
| --- | --- |
| `test` | **Tüm** e-postalar Mailpit'e (`MAILPIT_HOST`, varsayılan `<app>-mailpit:1025`, auth/TLS yok). Gerçek alıcıya hiçbir şey gitmez. Arayüz `8025`. |
| diğer | `SMTP_HOST` doluysa gerçek SMTP: `SMTP_PORT` (587), `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS` (`true` = 465 örtük TLS). Boşsa SMTP kapalı; gönderim yapılmaz, talepler kaydedilir. |

Gönderen: `MAIL_FROM_ADDRESS` / `MAIL_FROM_NAME`.

```js
// main.pb.js
onBootstrap((e) => {
  e.next()
  try { require(`${__hooks}/lib/mail.js`).applyFromEnv(e.app) }
  catch (err) { e.app.logger().error("SMTP setup failed", "error", String(err)) }
})
```

- Mailpit servisi `profiles: ["test"]`; **`APP_ENV=test` ve `COMPOSE_PROFILES=test` birlikte** ayarlanır.
- Mailpit'e projeye özgü alias ver; gelen kutusu domain'ini herkese açık bırakma (basic-auth). Yerelde `8025:8025`.
- Gönderim yardımcıları SMTP kapalı/başarısızken **fırlatmaz**: `sendText(app, to, subject, text, replyTo)` boolean döner, `logger().warn` yazar. İstek içi bildirim isteği asla düşürmez.
- Birden fazla veya retry edilmesi gereken gönderim: transaction'da `mail_queue`'ya yaz, cron (dakikada bir, çalışma başına ~50 sn bütçe) teslim etsin. SMTP sonrası durum yazılamazsa tekrar teslim olabilir; sistemi "exactly once" diye tanımlama.
- Test modunda alıcısı boş olabilen bildirimde sabit `inbox@test.local` kullan.
- Doğrulama: `APP_ENV=test` ile kaldır, e-posta üret, `curl -s localhost:8025/api/v1/messages` ile `total` ve alıcıyı kontrol et.

## 7. Erişim ve güvenlik

- `null` API kuralı = yalnızca superuser; `""` = herkese açık. Her yeni koleksiyonun **beş kuralını** bilinçli yaz; varsayılan `null`'dur, gerektikçe aç.
- `owner`, `role`, `plan`, subscription kimlikleri, sayaçlar, yayın snapshot'ları ve durum alanları istemciden yazılamaz. Ör. `users.plan`: `createRule = "@request.body.plan:isset = false"`, `updateRule = "id = @request.auth.id && @request.body.plan:isset = false"`. Kuralı geçemeyen güncelleme **404** döner. Seçenek alanının varsayılanı yoktur; boşu `free` say.
- Karmaşık işlemler custom route'ta (`$apis.requireAuth("users")`); sahiplik/kapsam route içinde sunucuda belirlenir. Yönetici tetikleyicileri `$apis.requireSuperuserAuth()`. UI'da buton gizlemek authorization değildir.
- Girdi sınırları her route'ta: boyut, batch adedi (ör. 200 değişiklik, 8000 karakter); hepsini doğrulamadan hiçbir şey yazma.
- **Rate limit:** yerleşik rate limiter'ı aç (`rateLimits.enabled`, Settings → Application). Başlangıç kuralları: `*:auth` 2 istek/3 sn, `*:create` 20/5 sn, `/api/batch` 3/1 sn, `/api/` 300/10 sn. Pahalı custom route'lara ayrı kural ekle.
- **Gerçek istemci IP'si:** `trustedProxy.headers` varsayılanda boştur. Bu haliyle PocketBase bütün kullanıcıları nginx'in IP'si olarak görür ve **rate limit herkese ortak** uygulanır: bir kişi 2 hatalı giriş yapınca herkes 429 alır (Docker testinde yakalandı). Zincir şöyle kurulur:
  1. nginx, Traefik'ten gelen `X-Forwarded-For`'a yalnızca Docker iç ağlarından güvenir: `set_real_ip_from 10.0.0.0/8; 172.16.0.0/12; 192.168.0.0/16`, `real_ip_header X-Forwarded-For`, `real_ip_recursive on`.
  2. nginx `proxy_set_header X-Real-IP $remote_addr` yazar.
  3. PocketBase migration'da `trustedProxy.headers = ["X-Real-IP"]`, `useLeftmostIP = false`.

  Testte istemci A limiti aşınca 429 aldı, B etkilenmedi; `X-Forwarded-For`'un soluna sahte IP eklemek limiti aşmaya yetmedi. Bu güven yalnızca PocketBase'e **sadece nginx üzerinden** ulaşıldığında geçerlidir. Ayrı API domain'iyle doğrudan açılırsa istemci `X-Real-IP` header'ını kendisi gönderebilir.
- **Superuser IP kısıtı** (v0.38+, şiddetle önerilir): `superuserIPs` içine yönetim IP/CIDR'ları. Kilitlenirsen konsoldan `./pocketbase superuser ips` ile sıfırlanır.
- **Superuser MFA:** `_superusers` koleksiyonunda MFA + OTP aç.
- **Settings şifreleme:** SMTP parolası ve S3 key'leri varsayılanda düz JSON saklanır. 32 karakterlik rastgele `PB_ENCRYPTION_KEY` üret, `serve --encryptionEnv=PB_ENCRYPTION_KEY` ile başlat. Key kaybolursa ayarlar okunamaz; key'i secret manager'da sakla.
- **Batch API** (`batch.enabled`) gerekmiyorsa kapalı kalsın; açılırsa `maxRequests`, `timeout`, `maxBodySize` sınırlarını ver.
- Auth: e-posta doğrulama ve OAuth redirect URL'lerini prod domain'ine göre ayarla; token sürelerini gereksiz uzun tutma.
- **v0.42+ davranışı:** bilinmeyen veya süresi dolmuş `Authorization` token'ı olan **her** istek 401 döner (eskiden sessizce yok sayılıyordu). İstemci her 401'de auth store'u temizleyip girişe yönlendirmeli; geçersiz token taşıyan "herkese açık" istekler de artık 401 alır.
- Secret'lar env veya korunan Settings'te; repo, ekran görüntüsü ve log'a girmez. Demo formları gerçek veri/gönderim üretmez.
- Ödeme webhook'ları imza doğrulamalı ve **event kimliğiyle idempotent** (unique index'li event tablosu). Para/kayıt/silme/yayınlama POST'larını istemcide körlemesine tekrar etme.

## 8. Performans ve ölçek

- Sık filtrelenen/sıralanan alanlara (sahip, kapsam, `created`) index; benzersizlik kuralları DB'de unique index.
- Büyüyen koleksiyonlarda pagination; sınırsız `getFullList` / `findRecordsByFilter` yok. Listeleme sorgularında `skipTotal=1` (toplam sayıya ihtiyaç yoksa) — `COUNT` büyük tablolarda pahalıdır.
- N+1 yok: ilişkili veriyi `expand` veya batch sorguyla getir.
- Dosyalar: `maxSize` ve `mimeTypes` sınırı; çok dosya/büyük hacimde S3 uyumlu storage; thumbnail boyutlarını yalnızca kullanılanlarla sınırla.
- Uzun işler istek içinde değil cron/queue'da; cron işleri batch ve zaman bütçesiyle çalışır.
- Log varsayılanları (§5) performans ayarıdır: request log yazımı her istekte ek SQLite yazması demektir.

## 9. Cron ve scheduled job'lar

- `cronAdd` ile tanımla. PocketBase cron'u **varsayılan olarak UTC**'dir (container'ın `TZ` değişkeni cron'u etkilemez). Standart: tüm projeler **Türkiye saati** (`Europe/Istanbul`) kullanır:
  ```js
  onBootstrap((e) => {
    e.next()
    e.app.cron().setTimezone(new Timezone("Europe/Istanbul"))
  })
  ```
  0.43.0 ile denendi: UTC 08 iken `* 11 * * *` ifadesi tetiklendi. Bu ayar sistem cron'larını da (log temizliği, yedek) Türkiye saatine çeker.
- `new Timezone(...)` saat dilimini bulamazsa **sessizce UTC'ye döner**. Alpine imajında `tzdata` paketi kurulu olmalı; container'a ayrıca `TZ=Europe/Istanbul` verilir (log ve `date` saatleri için).
- Kayıtlardaki tarih alanları (`created`, `updated`, date alanları) PocketBase'de her zaman **UTC** saklanır. Bunu değiştirme; Türkiye saatine çevirme istemcide veya gösterimde yapılır. "Bugün" gibi gün sınırlı sorgularda sınırı İstanbul saatine göre hesaplayıp UTC'ye çevir.
- Sistem cron'ları (`__pbLogsCleanup__` vb.) ve kendi cron'ların panelde Settings → Crons altında görünür; oradan elle de tetiklenebilir.
- Dış istek: `$http.send({url, method, timeout})`, cevap `res.json`. Önce doğrula, sonra yaz; başarısız çekim önceki veriyi bozmaz.
- Günlük işe ek olarak kaçırılan çalışmayı telafi eden, en fazla saatte bir deneyen hafif **bekçi cron'u**; ilk kurulumda ilk veriyi de o doldurur.
- Dış adres testte env ile değiştirilebilir (ör. `FX_API_BASE`) ve fake HTTP sunucusuyla denenir.
- Yöneticiye elle tetikleme ucu: `$apis.requireSuperuserAuth()`.

## 10. Yedekleme

- PocketBase yerleşik yedeklemesi açık olur: Settings → Backups → günlük cron (ör. `0 3 * * *`), `cronMaxKeep=7`, mümkünse **S3 uyumlu harici storage** (yedek aynı diskte kalırsa disk kaybında yedek de gider).
- Yedekler kişisel veri içerir: erişimi sınırla, saklama süresini belirle.
- Doküman 5 GB+ `pb_data` için farklı bir strateji önerir (yerleşik yedek tüm klasörü zipler). Büyüyen projede SQLite'a uygun sürekli/anlık görüntü yedeğini (ör. Litestream veya volume snapshot) değerlendir.
- Yedek, **geri yükleme denenmeden** yedek sayılmaz: periyodik olarak geçici bir PocketBase'e restore edip açılışı ve örnek veriyi kontrol et.
- Büyük şema migration'ı ve sürüm yükseltmesinden önce elle yedek al.

Yedeklerle ilgili genel kurallar: [Altyapı ve Deployment](../../security/infrastructure-and-deployment.tr.md).

## 11. Deployment (Docker / Compose / Dokploy)

Genel Docker Compose + Dokploy düzeni: [Deployment](../../architecture/technology-selection/deployment.tr.md).

Aşağıdaki kurallarda anlatılan, tek bir uygulamanın istek yolu:

```mermaid
flowchart LR
  U["Tarayıcı"] --> T["Traefik (Dokploy)"]
  T -->|"uygulama domain'i"| N["nginx / web :80"]
  N -->|"/api, /_/"| B["#lt;app#gt;-net üzerindeki #lt;app#gt;-backend alias'ı"]
  B --> PB["PocketBase :8090"]
  PB --> V[("pb_data (kalıcı volume)")]
  T -.->|"ayrı API domain'i (opsiyonel)"| PB
```

- **entrypoint:** `migrate up` → (env varsa) superuser upsert → `serve`:
  ```sh
  ENC=""
  [ -n "$PB_ENCRYPTION_KEY" ] && ENC="--encryptionEnv=PB_ENCRYPTION_KEY"
  COMMON="--dir=/pb/pb_data $ENC"
  /pb/pocketbase migrate up $COMMON --migrationsDir=/pb/pb_migrations
  if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
    /pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" $COMMON
  fi
  exec /pb/pocketbase serve --http=0.0.0.0:8090 $COMMON \
    --migrationsDir=/pb/pb_migrations --hooksDir=/pb/pb_hooks
  ```
  **`--encryptionEnv` her komuta verilir**, yalnızca `serve`'e değil. İlk açılışta `serve` ayarları şifreler. Sonraki başlangıçta `migrate up` key'siz çalışırsa `invalid settings db data or missing encryption key` hatasıyla çıkar ve container sonsuz yeniden başlatma döngüsüne girer. İlk deploy çalışır, **ikinci deploy veya restart patlar** (Docker testinde yakalandı).
  `PB_ADMIN_*` `.env.example`'da değersiz; gerçek değer Dokploy Environment'ta.
- **Healthcheck:** `wget -qO- http://127.0.0.1:8090/api/health || exit 1`. Health=200 tüm iş akışlarının çalıştığı anlamına gelmez; deploy sonrası ana akışı da dene.
- `pb_data` kalıcı volume'de; volume ve ağlara ortamlar arası ortak sabit `name:` verme.
- **Kaynak sınırları:** `GOMEMLIMIT` (ör. container limitinin ~%80'i, `GOMEMLIMIT=400MiB`) yumuşak bellek sınırıdır ve OOM'u azaltır. Açık dosya limiti en az 4096 (`ulimits: nofile: 4096`); "Too many open files" hatası bunun işaretidir.
- **PocketBase'in resmi Docker imajı yok;** kendi Dockerfile'ımızı (§1) kullanırız.
- **Tek uygulama, tek domain:** domain yalnızca kullanıcıya bakan servise (nginx/web, port 80) verilir; nginx `/api` ve `/_/`'ı PocketBase'e yönlendirir (webhook'lar dahil). Ayrı API domain'i gerekirse PocketBase servisi, container portu **8090** (yanlış port → her istek 502). Compose'ta `ports:` yayınlama; yerel için `docker-compose.local.yml`.
- **Ağ izolasyonu:** farklı projeler veya aynı projenin test ve prod'u aynı host'ta çalışırken servis adları ortak proxy ağında çakışabilir; istekler aralıklı olarak yanlış veritabanına gider. İki önlem birlikte uygulanır:
  1. Bütün adlar proje önekli olur (§2).
  2. nginx upstream'i yalnızca projenin özel `<app>-net` ağında tanımlı `<app>-backend` alias'ını kullanır, servis adını değil.

  Bu sorun healthcheck veya `start-first` ile çözülmez.
- **nginx:**
  - `resolver 127.0.0.11` + değişkenli `proxy_pass`: backend yokken de açılır, sonra toparlar; backend kesintisinde `/api` 503 JSON + `Retry-After: 5`.
  - `/api/` için `proxy_http_version 1.1`, `proxy_set_header Connection ""`, `proxy_buffering off`, `proxy_read_timeout 1h` (realtime/SSE için gerekli).
  - `client_max_body_size` PocketBase dosya sınırıyla uyumlu.
  - SPA dosyaları (`main.dart.js`, wasm, `assets/`) içerik hash'li değilse uzun `expires` verme: `no-cache` + ETag ve URL'ye içerik hash'i (`?v=`). Aksi halde kullanıcı deploy sonrası eski sürümde kalır.
- **Derleme çıktısı imajda üretilir.** Git'te olmayan `build/` klasörünü `COPY` etme; CI/Dokploy temiz klondan derler. Çok aşamalı Dockerfile kullan.
- Compose deploy'u container'ı yeniden oluşturur; arada Traefik router'ı kaybolup kısa süre **404** verebilir. SQLite volume'ünü iki backend arasında paylaşarak zero-downtime deneme; `start-first` yalnızca stateless frontend/gateway için. Bu düzen zero-downtime iddiası değildir.

## 12. Environment variable'lar (standart set)

| Değişken | Amaç |
| --- | --- |
| `APP_ENV` | `test` → Mailpit; diğer → gerçek SMTP |
| `COMPOSE_PROFILES` | `test` ise Mailpit servisini kaldırır |
| `APP_URL` | E-posta linkleri, OAuth redirect, config yanıtı |
| `APP_NAME` | E-postalarda görünen uygulama adı (`meta.appName`; boşsa "Acme" görünür) |
| `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD` | Superuser upsert |
| `PB_ENCRYPTION_KEY` | Settings şifreleme (32 karakter), `--encryptionEnv` ile |
| `GOMEMLIMIT` | Go yumuşak bellek sınırı |
| `TZ` | `Europe/Istanbul` (log/`date`; cron için ayrıca `setTimezone`, §9) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_TLS` | Gerçek SMTP |
| `MAILPIT_HOST` | Test e-posta hedefi |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | Gönderen |
| Sağlayıcıya özel secret'lar | Ödeme/API key'leri; yalnızca Dokploy Environment |

Secret'ların saklanması: [Secret'lar ve Konfigürasyon](../../security/secrets-and-configuration.tr.md); ortamlar ve konfigürasyon: [Konfigürasyon ve Deployment](../configuration-and-deployment.tr.md).

## 13. Test ve doğrulama standardı

- Her projede `backend/tests/` altında, **Dockerfile'daki sürümün aynısı** olan PocketBase ikilisini geçici veri klasörüyle başlatıp HTTP üzerinden deneyen testler bulunur (`python3 backend/tests/<x>.py /path/to/pocketbase`). Test sonunda yalnızca kendi geçici verisini temizler; dışarıya e-posta göndermez.
- Asgari kapsam:
  - Migration'ın temiz DB'de ve **ikinci kez** çalışması; yönetici tercihlerinin korunması.
  - Kayıt kapatma/açma, `max_users` ile paralel kayıtlarda (ör. 12 concurrent) kesin kota.
  - Normal kullanıcının korumalı alanlara (`role`, `plan`, `owner`) yazamaması; başka kullanıcının verisine erişememesi.
  - Özellik bayrakları, queue duraklatma/batch/retry/retention, log ayarı değişikliği.
  - Her custom route'un en az bir kez çağrılması (callback izolasyonu hataları yalnızca çalışırken görünür).
- Gerçek OAuth ve ödeme akışları sağlayıcının test/sandbox ortamında ayrıca sınanır.
- Sürüm yükseltmesinde tüm testler yeni ikiliyle tekrar çalışır.
- Deploy sonrası: `/api/health` + ana iş akışı + (varsa) e-posta teslimi.

Genel backend test kuralları: [Backend Testleri](../../testing/backend-testing.tr.md).

---

## Katalog: ihtiyaç halinde uygulanacak tasarımlar

### K1. Offline-first genel senkron deposu

Tek `sync_records` koleksiyonu: `scope` (`u:<kullanıcı>`, `w:<çalışma alanı>`), `tbl`, `cid` (istemci kimliği), `payload` (text/JSON), `client_updated` (ms), `deleted`, `rev`; `UNIQUE (scope, tbl, cid)` ve `(scope, rev)` indeksi. Tüm API kuralları `null`; yalnızca `/api/<app>/sync` route'ları okur/yazar.

- `rev`, transaction içinde `MAX(rev)+1` ile atanır; çekme imleci budur. `updated` ms çakışabileceği için imleç yapılmaz.
- Çakışma: kayıt başına son yazan kazanır, eşitlikte sunucu kalır; kaybeden yazmada kazanan kayıt cevapla döner.
- Plan kilidi `app_settings` bayrağıdır (ör. `sync_requires_pro`); açıkken sunucu 403 `plan_required`.
- Çalışma alanı eklenince imleç **kapsam başına** tutulmalı; genel sayaç sonradan katılınan alanın eski kayıtlarını imlecin gerisinde bırakır.

### K2. Kural-kilitli veride realtime sinyali (SSE)

Kuralları `null` olan koleksiyona istemci subscribe olamaz; polling ise 30–60 sn gecikir. Çözüm: **veri taşımayan özel topic**. Sunucu yalnızca "şu kapsam şu `rev`'e kadar değişti" der; istemci izin kontrollü sync ucundan çeker.

```mermaid
sequenceDiagram
  participant A as Yazan istemci
  participant S as PocketBase /api/#lt;app#gt;/sync
  participant B as Subscribe olmuş istemci
  B->>S: pb.realtime.subscribe('#lt;app#gt;/sync')
  A->>S: kayıtları gönder
  S->>S: transaction içinde rev = MAX(rev)+1
  S-->>B: commit sonrası: sadece scope ve rev, veri yok
  alt kendi kapsamı ve rev > cursor
    B->>S: izin kontrollü sync ucundan çek
    S-->>B: değişen kayıtlar
  end
  Note over S,B: her yeniden bağlanmada (PB_CONNECT) istemci bir kez sync çalıştırır
```

- **İstemci:** `pb.realtime.subscribe('<app>/sync', cb)`; mesaj `{scope, rev}`; kendi kapsamı ve `rev > imleç` ise sync. Çıkışta unsubscribe. Yedek olarak seyrek polling (ör. 3 dk).
- v0.38.2+ realtime bağlantıları boşta olsun olmasın en fazla **30 dk** yaşar; SDK yeniden bağlanır ve `clientId` değişir. Her yeniden bağlanmada (`PB_CONNECT`) bir kez sync çalıştır, böylece aradaki sinyaller kaçmaz.
- **Sunucu:** transaction bittikten ve en az bir kayıt kabul edildikten sonra alıcıları hesapla, yalnızca onların client'larına gönder:
  ```js
  const msg = new SubscriptionMessage({ name: "<app>/sync", data: JSON.stringify({ scope, rev }) });
  const clients = $app.subscriptionsBroker().clients();
  for (const id in clients) {
    const c = clients[id];
    if (!c.hasSubscription("<app>/sync")) continue;
    const auth = c.get("auth");
    if (auth && users.indexOf(auth.id) >= 0) c.send(msg);
  }
  ```
- Herkese publish edip istemcide filtrelemek kapsam bilgisini sızdırır. Bildirim hatası sync'i düşürmez (`try/catch` + `warn`). Stale push sinyal üretmez.
- Maliyet O(bağlı client); çok büyük ölçekte kullanıcı-id → client indeksi gerekir. Proxy ayarları §11.
- Test: `GET /api/realtime` → `PB_CONNECT`'ten `clientId`; `POST /api/realtime {clientId, subscriptions}` (204); başka kullanıcıyla push edip akışı oku. Kendi cihazı alır, yabancı almaz, stale push sinyal üretmez.

### K3. Roller, yetkiler ve tenant sınırları

Rol, işlemlerin kısa bir grubudur; son karar **işlem yetkisi + kayıt kapsamı + güncel kullanıcı durumu** üzerinden sunucuda verilir (`reports.review`, `content.hide`, `users.suspend`, `roles.manage`, `messages.review_reported` …).

| Kimlik / rol | Sınır |
| --- | --- |
| Session'sız | Açıkça herkese açık veri ve kayıt/giriş. |
| Üye | Kendi kayıtları ve aktif üyesi olduğu kaynaklar; hassas alanlara yazamaz. |
| Moderatör | Yetkili olduğu kapsamda şikâyet inceleme ve tanımlı aksiyonlar; rol/ödeme/altyapı yönetmez. |
| Uygulama admin'i | Açıkça verilen yönetim yetkileri; özel mesaj okuma ayrı yetki ve kapsam kararıdır. |
| Tenant/grup sahibi | Kendi tenant/grubunda üyelik ve sahiplik; platform admin'i değildir. |
| PocketBase superuser | Altyapı yönetimi; uygulama rollerinden ayrıdır, frontend'e verilmez. |

- Tek tenant: `users.role`; çoklu tenant: `(tenant, user, role, status)` üyelik kaydı. Global rol ile tenant rolünü aynı alanda birleştirme.
- `role`, `banned`, `owner`, `tenant`, onay ve sayaç alanları istemciye kapalı (alan kuralı + route doğrulaması birlikte).
- İstemciden gelen `tenant_id`, `user_id`, `conversation_id` güvenilir değildir; hedefi sunucuda yükleyip ilişkiyi ve alt kaydın aynı tenant'a ait olduğunu doğrula.
- Rol değiştirme ayrı yönetim işlemidir: aktör yetkisi, atanabilir roller, kapsam, kendi yetkisini yükseltme sınırı. Son sahip/admin kaldırılamaz.
- 401 = auth yok; 403 = yetki yok; varlığı gizlenmesi gereken özel kayıtta tutarlı 404.
- Menü gizleme, route guard, rastgele ID ve imzalı URL tek başına yetki değildir. Liste, detay, export, dosya, realtime ve batch yollarında aynı kapsam.

### K4. Ban, askıya alma ve engelleme

- `banned`, `suspended_until`, `muted_until` farklı anlamlardır; okuma/yazma/giriş/session davranışı ayrı tanımlanır.
- JWT süresi dolmadı diye banlanan kişi yetkisini sürdüremez; hassas işlemlerde güncel durum kontrol edilir.
- Yalnızca GET dışını engellemek özel okumayı durdurmaz; tam yasakta okuma ve realtime da kapsamda.
- Engel; mesaj, bildirim, feed, arama ve eşleşmede sunucuda, birebirde iki yönlü uygulanır.
- Üyelik/rol iptalinde realtime subscription'ları, dosya yetkileri ve istemci cache'i yeniden doğrulanır.
- Yaptırımın nedeni, süresi ve aktörü kaydedilir.

### K5. Mesajlaşma veri modeli

| Koleksiyon | Sorumluluk / indeks |
| --- | --- |
| `conversations` | `type=dm/group`, başlık, sahip, `only_admins_post`, son aktivite; DM için sıralı kullanıcı çiftine unique. |
| `conversation_members` | Konuşma, kullanıcı, grup rolü, durum, okuma imleci; `(conversation, user)` unique. |
| `messages` | Konuşma, sunucunun atadığı gönderen, içerik/tür, düzenlenme/silinme; `(conversation, created, id)`. |
| `message_votes` | `(message, user)` unique. |
| `message_reactions` | Ürün kuralına göre unique key. |

- DM ve grupta aynı üyelik kontrolü. Gönderme/düzenleme/silme/okundu custom route'ta; doğrudan koleksiyon yazımı kapalı, okuma aktif üyelik ister.
- Gönderimde: session, güncel üyelik, ban/engel, `messages_enabled`, grup yazma yetkisi, boyut ve hız limiti. Gönderen ve son mesaj özeti sunucuda atanır.
- Düzenleme/silme gönderen + süre penceresine bağlı. Soft delete, fiziksel silme ve kanıt saklama ayrı işlemlerdir.
- Okundu imleci geri gidemez; eşit zaman için `(created, id)`.
- Retry için `(sender, client_message_id)` unique; tekrar ikinci mesaj/bildirim üretmez.
- Pagination: cursor/keyset; offset kullanılırsa UI'da tekrarları ayıkla.

### K6. Özel dosyalar, anket ve tepkiler

- Ekler `protected` dosya alanı + üyeliğe bağlı okuma kuralı; rastgele ad gizlilik değildir, test et.
- Dosya token'ı kısa ömürlü; token/URL/içerik log'a girmez. Thumbnail istekleri de yetki kontrollü.
- `mimeTypes`, boyut/adet ve toplam boyut sınırı; içerik doğrulaması. Sahipsiz yüklemeler için temizlik işi.
- JSON ve multipart ayrı; üyelik kontrolünden önce pahalı dosya işleme yok.
- Oy ve tepkiler ayrı kayıt + unique index; seçenek/emoji izin listesi sunucuda. Batch sorgu, N+1 yok.

### K7. Şikâyet ve moderasyon

- `reports`: `reporter`, `target_type`, `target_id`, `reason`, sınırlı `note`, sunucunun atadığı `status`, `assigned_to`, `handled_by`, `resolved_at`.
- Hedef tipi/neden izin listesi, not uzunluğu, `(reporter, target_type, target_id)` tekrar politikası + unique, günlük kota (canlı ayar; kesin kota gerekiyorsa yarışa karşı DB koruması).
- Hedefin var ve şikâyet edene erişilebilir olduğu doğrulanır (DM ve grupta üyelik).
- Geçişler açık: `open → in_review → resolved/dismissed`; kapatılmış rapor tekrar işlenmez, concurrent ikinci aksiyon reddedilir.
- `dismiss`, `hide`, `delete`, `mute`, `suspend`, `ban` ayrı işlemlerdir. Şikâyet sayısı tek başına otomatik ban sebebi değildir.
- Çözümde yetki, kapsam, aksiyon ve güncel durum yeniden doğrulanır; durum + audit/outbox aynı transaction'da, bildirim commit sonrası queue'dan. Bulk kapatma idempotent.
- Kullanıcı yalnızca kendi şikâyetinin durumunu görür.

### K8. Admin incelemesi normal okumadan ayrıdır

- `/api/admin/reports/{id}/context` gibi route'lar; her çağrıda auth, yetki ve rapor/tenant kapsamı.
- Varsayılan erişim şikâyet + gerekli bağlamla sınırlı; geniş inceleme ayrı, gerekçeli ve denetlenen yetki.
- İnceleme üyelik, `read_at`, unread, typing/online veya okundu bildirimini **değiştirmez**.
- Cevapta `can_post=false` gibi açık kabiliyetler; mutation route'ları kendi kontrolünü sürdürür.
- Eski hedef mesajın sayfasını sunucu bulur; `conversation` ve `message` eşleşmesi doğrulanır.
- İnceleme için otomatik realtime subscription'ı açılmaz; açık yenileme kullanılır.

### K9. Yönetici audit kaydı

- Rol, ban, gizleme, rapor çözme ve özel içerik incelemesi için: aktör, yetki/kapsam, aksiyon, hedef, gerekçe, zaman, işlem kimliği.
- Audit normal kullanıcıya kapalı, sunucuda oluşturulur. Şifre, token, tam mesaj geçmişi kopyalanmaz.
- Audit retention'ı teknik log retention'ından ayrıdır; WARN/3 gün log ayarı audit'i silmez.
- Okuma audit'i hacim kontrollüdür; sınırsız request log'una dönüşmez.

### K10. Bildirim, realtime ve sosyal akışlar

- Bildirimi sunucu üretir (tetikleyici/outbox); kullanıcı yalnızca kendininkini okur/işaretler/siler. Hedef, tenant ve engel kontrolü önce; `dedupe` key'iyle tekrar önlenir.
- Özel topic'lerde kimlik/kapsam doğrulanır; payload yalnızca yetkili client'lara (bkz. K2).
- Yoğun akışta satır bazlı subscription yerine kullanıcı/konuşma/sayaç topic'leri; yükü projede ölç.
- Event'lerde kimlik/sürüm; reconnect sonrası snapshot ile senkron.
- Unique kurallar: beğeni `(user, target)`, takip `(follower, followed)`, normalize kullanıcı adı, eşleşmede sıralı çift.
- Sayaçlar ve son aktivite özetleri create/edit/delete/üyelik değişiminde doğru kalır; istemciden gelen sayaç kaydedilmez; gerekirse uzlaştırma işi.
- Seed verisi idempotent, gerçek kullanıcılara dokunmaz, bildirim yan etkisi üretmez; şema hatası genel `catch` ile yutulmaz.

### K11. Katalog özellikleri için canlı ayar adları

| Ayar | Davranış |
| --- | --- |
| `messages_enabled`, `group_messages_enabled` | Yeni mesaj/grup işlemini duraklatma. |
| `max_message_length`, `max_attachments`, `max_attachment_mb` | Metin ve yükleme sınırları. |
| `reports_enabled`, `max_reports_per_day` | Şikâyet kabulü ve kota. |
| `comments_enabled`, `likes_enabled`, `replies_enabled` | Sosyal etkileşim. |
| `notifications_enabled`, `push_enabled` | Bildirim teslimi. |
| `max_posts_per_day`, `max_groups_per_user`, `max_group_members` | Spam/kaynak sınırları. |
| `moderation_review_enabled`, `message_edit_window_minutes` | İnceleme ve düzenleme politikası. |
| `audit_retention_days`, `report_evidence_retention_days` | Loglardan ayrı saklama. |

### K12. Katalog özellikleri için testler

- Yetki matrisi: session'sız, üye, başka tenant üyesi, grup yöneticisi, moderatör, admin, yetkisi sonradan kaldırılmış kullanıcı.
- Rol/ban/tenant/sender alanı enjeksiyonu; liste, detay, dosya, realtime, export, batch üzerinden çapraz erişim.
- Mesajda üyelik, engel, mute, bayrak, ek boyutu, concurrent limit/idempotency.
- Şikâyette kendi içerik, üye olunmayan konuşma, tekrar, kota, yanlış hedef tipi, uyuşmazlık, geçersiz geçiş.
- İnceleme öncesi/sonrası üyelik, read watermark, unread ve bildirimin değişmemesi; audit'in oluşması.
- Eşit zaman damgalı mesajlar, eski hedef mesajın sayfası, silinmiş hedef, iki moderatörün concurrent çözümü.
- Seed ve yük testleri atılabilir yerel DB'de; gerçek SMTP/bildirim tetiklenmez.
