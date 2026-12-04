# API Zafiyetleri

[🇬🇧 English](api-vulnerabilities.md) | 🇹🇷 Türkçe

Bu doküman, OWASP API Security Top 10 (2023) listesine dayanarak gerçek projelerin en sık canlıya çıkardığı API hatalarını anlatır: eksik sahiplik ve tenant kontrolleri, mass assignment, gereğinden fazla veri dönen cevaplar, eksik fonksiyon seviyesi yetki kontrolleri, sınırsız kaynak kullanımı, kötüye kullanılabilen iş akışları, SSRF, unutulmuş endpoint'ler ve üçüncü parti API'lere körü körüne güven. Bu hatalar her fonksiyonel testten geçer, çünkü normal akış çalışır; ancak birisi arayüzün asla göndermeyeceği bir istek gönderdiğinde ortaya çıkar. Bozuk authentication (API2) [authentication-and-sessions](authentication-and-sessions.tr.md) dokümanında, güvenlik konfigürasyon hataları (API8) ise [secrets-and-configuration](secrets-and-configuration.tr.md) ve [infrastructure-and-deployment](infrastructure-and-deployment.tr.md) dokümanlarında anlatılır. Genel API kuralları (doğrulama, status kodları, rate limit header'ları) için [REST API tasarım rehberinin](../api/rest/rest-api-design.tr.md) 9. ve 13. bölümlerine bakın.

## Hızlı kontrol listesi

- [ ] Bir kaydı ID ile yükleyen her sorgu, sahibine veya çağıranın yetkilerine göre de filtreler.
- [ ] Tenant ID'si token'dan gelir ve her sorgu veri erişim katmanında tenant'a göre sınırlanır (helper veya row-level security).
- [ ] Request body'ler, izin verilen alanları açıkça listeleyen DTO'lara bağlanır; bilinmeyen alanlar reddedilir.
- [ ] Cevaplar açık response tiplerinden üretilir; entity veya veritabanı satırı doğrudan serialize edilmez.
- [ ] Authorization varsayılan olarak reddeder; admin ve iç işlemlerin sunucuda açık bir rol kontrolü vardır.
- [ ] Her listenin en büyük sayfa boyutu, her body'nin boyut limiti, her isteğin timeout'u ve rate limit'i vardır.
- [ ] Hassas akışlarda (OTP, kayıt, kupon, ödeme) hesap başına limit ve veritabanı seviyesinde tekillik vardır.
- [ ] Kullanıcının verdiği URL'lere sunucudan yapılan istekler iç adresleri engeller ve sadece `https`'e izin verir.
- [ ] Her API versiyonu ve ortamı listelidir, aynı auth middleware'inden geçer ve bir sahibi vardır.
- [ ] Üçüncü parti API cevapları doğrulanır, süreyle sınırlanır ve kullanıcı girdisinden daha güvenilir sayılmaz.

## Nesne seviyesinde bozuk authorization (BOLA / IDOR)

**Hata:** Endpoint, çağıranın giriş yapmış olduğunu kontrol eder, sonra kaydı URL'deki ID ile yükler ama kaydın çağırana ait olup olmadığına bakmaz.

**Neden tehlikeli:** Bu API1'dir ve en yaygın API zafiyetidir. ID'ler URL'de, cevaplarda ve tarayıcının network sekmesinde görünür. Giriş yapmış bir kullanıcı `/orders/1042` adresini `/orders/1041` yaparak başkasının verisini okur, değiştirir veya siler. Rastgele UUID'ler tahmini zorlaştırır ama çözüm değildir: ID'ler paylaşılan linklerden, loglardan ve başka cevaplardan sızar.

```ts
// ❌ Authenticated, but any user can read any order
app.get('/orders/:id', async (c) => {
  const [order] = await sql`select * from orders where id = ${c.req.param('id')}`;
  if (!order) return c.json({ code: 'ORDER_NOT_FOUND' }, 404);
  return c.json(order);
});
```

```ts
// ✅ Ownership is part of the query; another user's order looks like "not found"
app.get('/orders/:id', async (c) => {
  const { sub: userId } = c.get('jwtPayload');
  const [order] = await sql`
    select id, status, total_amount, created_at
    from orders
    where id = ${c.req.param('id')} and customer_id = ${userId}`;
  if (!order) return c.json({ code: 'ORDER_NOT_FOUND' }, 404);
  return c.json(toOrderResponse(order));
});
```

Aynı kural güncelleme, silme, iç içe kaynaklar (`/orders/42/items/7`: hem ebeveyn hem çocuk eşleşmeli) ve dosya indirme için de geçerlidir. Kural "sadece sahibi"nden fazlaysa (takım üyeleri, paylaşılan kayıtlar), `canAccessOrder(user, order)` gibi tek bir fonksiyona koyun ve her yerde onu çağırın.

**Nasıl yakalanır:** Review'da `:id` içeren her route için `where` koşulunu bulun ve "çağıran bu sorgunun neresinde?" diye sorun. Her kaynak için bir entegrasyon testi ekleyin: A kullanıcısı kayıt oluşturur, B kullanıcısı onu ister ve 404 almalıdır.

## Eksik tenant filtresi (multi-tenant veri sızıntısı)

**Hata:** Multi-tenant bir sistemde her sorgu `where tenant_id = ?` koşulunu elle hatırlamak zorundadır ve bir sorgu (rapor, arama, export, arka plan işi) bunu unutur.

**Neden tehlikeli:** Tek bir eksik filtre, A şirketinin faturalarını B şirketine gösterir. Genellikle bir liste veya arama endpoint'idir; bu yüzden sızan şey tek bir kayıt değil, tablonun tamamıdır. Üstelik çoğu zaman sonradan eklenen kodda olur: yeni bir admin raporu, bir CSV export'u, mail gönderen bir job.

```go
// ❌ Lists invoices of every tenant with this status
func (s *Store) ListInvoices(ctx context.Context, status string) ([]Invoice, error) {
	rows, err := s.pool.Query(ctx,
		`SELECT id, number, total FROM invoices WHERE status = $1`, status)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByName[Invoice])
}
```

Çözümün iki katmanı var: tenant yalnızca doğrulanmış token'dan gelir ve row-level security, filtreyi unutan bir sorguyu bile süzer:

```mermaid
flowchart LR
    T["Doğrulanmış token"] --> M["Auth middleware<br/>auth.TenantID(ctx)"]
    M --> W["withTenant<br/>set_config('app.tenant_id')"]
    W --> Q["SELECT ... FROM invoices"]
    Q --> P["RLS policy tenant_isolation"]
    P --> R["Yalnızca çağıranın tenant'ına ait satırlar"]
    X["URL veya body'deki tenantId"] -. "asla kullanılmaz" .-x M
```

```go
// ✅ Tenant comes from the auth middleware (token), never from the request,
// and PostgreSQL row-level security enforces it even if a query forgets.
func (s *Store) ListInvoices(ctx context.Context, status string) ([]Invoice, error) {
	tenantID := auth.TenantID(ctx) // set by middleware from the verified token
	return withTenant(ctx, s.pool, tenantID, func(tx pgx.Tx) ([]Invoice, error) {
		rows, err := tx.Query(ctx,
			`SELECT id, number, total FROM invoices WHERE status = $1`, status)
		if err != nil {
			return nil, err
		}
		return pgx.CollectRows(rows, pgx.RowToStructByName[Invoice])
	})
}

// withTenant begins a transaction, runs
//   SELECT set_config('app.tenant_id', $1, true)  -- true: only for this transaction
// then calls fn(tx) and commits.
```

```sql
-- ✅ Row-level security as a safety net
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON invoices
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

Uygulama, superuser olmayan ve `BYPASSRLS` yetkisi olmayan bir rolle bağlanmalıdır; bu roller policy'leri atlar. Migration'lar ayrı bir sahip rolü kullanabilir. RLS kullanmıyorsanız filtreyi her sorguda değil, tek bir yerde zorunlu kılın (repository base sınıfı, Hibernate filter, query helper).

**Nasıl yakalanır:** Entegrasyon testlerinde iki tenant oluşturun ve her liste, arama ve export endpoint'inin sadece çağıranın tenant'ını döndüğünü doğrulayın. Tenant'a ait tablolarda `tenant_id` içermeyen sorguları grep ile arayın. `tenantId`'yi asla URL'den veya body'den kabul etmeyin (REST rehberi, bölüm 13).

## Mass assignment

**Hata:** Request body doğrudan entity'ye bağlanır veya olduğu gibi `update(...)`'e verilir; böylece istemci, arayüzün hiç göstermediği alanlar dahil her alanı değiştirebilir.

**Neden tehlikeli:** Bu API3'ün yarısıdır. Kullanıcı profil güncellemesine `"role": "ADMIN"`, `"emailVerified": true`, `"balance": 99999` veya `"tenantId": "<other>"` ekler ve sunucu bunu kaydeder. Arayüzde saldırıyı ima eden hiçbir şey yoktur; saldırganın sadece alan adlarını tahmin etmesi yeter, ki bunları genellikle API'nin kendi cevapları ele verir.

```java
// ❌ Every field of the entity is writable by the client
@PatchMapping("/users/me")
public User updateMe(@AuthenticationPrincipal Jwt jwt, @RequestBody User body) {
    body.setId(UUID.fromString(jwt.getSubject()));
    return userRepository.save(body); // role, emailVerified, ... all come from the client
}
```

```java
// ✅ A DTO lists exactly what the client may change
public record UpdateProfileRequest(
        @NotBlank @Size(max = 100) String displayName,
        @Size(max = 500) String bio) {}

@PatchMapping("/users/me")
public ProfileResponse updateMe(@AuthenticationPrincipal Jwt jwt,
                                @Valid @RequestBody UpdateProfileRequest req) {
    User user = userService.get(UUID.fromString(jwt.getSubject()));
    user.setDisplayName(req.displayName());
    user.setBio(req.bio());
    return ProfileResponse.from(userRepository.save(user));
}
```

Bilinmeyen alanları sessizce yok saymak yerine hata yapın: Spring'de `spring.jackson.deserialization.fail-on-unknown-properties=true`, zod'da `z.object({...}).strict()`, Go'da `json.Decoder.DisallowUnknownFields()` kullanın. Reddetmek, deneme yapan istekleri loglarda görünür kılar.

**Nasıl yakalanır:** `@RequestBody` olarak entity sınıfı veya `Map` alan her controller'ı, her `update(table).set(body)` kullanımını işaretleyin. Test: `role` veya `tenantId` içeren bir body gönderin; 400/422 döndüğünü ve kayıtlı değerin değişmediğini doğrulayın.

## Gereğinden fazla veri döndürme

**Hata:** Endpoint, entity'nin veya veritabanı satırının tamamını serialize eder ve sadece bazı alanları göstermeyi frontend'e bırakır.

**Neden tehlikeli:** Bu API3'ün diğer yarısıdır. Tarayıcının network sekmesi her şeyi gösterir: parola hash'leri, iç notlar, başka kullanıcıların e-postaları, feature flag'ler, maliyet fiyatları. Bir alanı arayüzde gizlemek erişim kontrolü değildir; herkes API'yi doğrudan çağırabilir.

```ts
// ❌ Sends password_hash, mfa_secret, internal notes...
app.get('/users/:id/public-profile', async (c) => {
  const [user] = await sql`select * from users where id = ${c.req.param('id')}`;
  return c.json(user);
});
```

```ts
// ✅ Select and return only what this endpoint is for
app.get('/users/:id/public-profile', async (c) => {
  const [user] = await sql`
    select id, display_name, avatar_url from users where id = ${c.req.param('id')}`;
  if (!user) return c.json({ code: 'USER_NOT_FOUND' }, 404);
  return c.json({ id: user.id, displayName: user.display_name, avatarUrl: user.avatar_url });
});
```

Her kullanım için ayrı bir response tipi tanımlayın (`PublicProfile`, `MyProfile`, `AdminUserView`); alanları "bazen" dolan tek bir tip kullanmayın. Hatalar da buna dahildir: hata body'sindeki stack trace ve SQL mesajları da veri sızıntısıdır.

**Nasıl yakalanır:** Handler'larda `select *` kullanımını ve controller'lardan entity döndürmeyi yasaklayın (Spring'de bir ArchUnit kuralı iyi çalışır). Response body'leri için snapshot testi yazın; böylece yeni bir kolon API'ye fark edilmeden çıkmaz.

## Fonksiyon seviyesinde bozuk authorization

**Hata:** Admin veya iç işlemler sadece arayüzde gizlenerek korunur ya da bir yoldaki HTTP metotlarının sadece bazılarında rol kontrolü vardır.

**Neden tehlikeli:** Bu API5'tir. JavaScript bundle'ında `/api/admin/users` yolunu bulan ya da sadece `GET` izni olan bir yolda `DELETE` deneyen normal bir kullanıcı admin yetkisi kazanır. Admin route'larını bulmak kolaydır: frontend kodunda, OpenAPI dokümanında ve tahmin edilebilir yollarda dururlar.

```java
// ❌ Any authenticated user can call every endpoint, including admin ones
http.authorizeHttpRequests(auth -> auth
        .requestMatchers("/api/public/**").permitAll()
        .anyRequest().authenticated());

@DeleteMapping("/api/users/{id}")   // meant for admins only, "the button is hidden"
public void deleteUser(@PathVariable UUID id) { userService.delete(id); }
```

```java
// ✅ Deny by default at the URL level, plus method security on the operation
@Configuration
@EnableMethodSecurity
class SecurityConfig {
    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        http.authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/public/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers("/api/**").authenticated()
                .anyRequest().denyAll());
        return http.build();
    }
}

@DeleteMapping("/api/admin/users/{id}")
@PreAuthorize("hasRole('ADMIN')")
public void deleteUser(@PathVariable UUID id) { userService.delete(id); }
```

Rol kontrollerini (bu tür kullanıcı bunu yapabilir mi?) nesne kontrollerinden (bu kullanıcı bu kayda dokunabilir mi?) ayrı tutun; ikisi de gerekir. Bir SSO sağlayıcısı (Keycloak, Logto, authentik) kullanıyorsanız rollerini tek bir yerde authority'lere eşleyin ve bu eşlemeyi test edin. Bkz. [authentication-and-sessions](authentication-and-sessions.tr.md).

**Nasıl yakalanır:** Route-rol matrisi tutun ve bunu teste çevirin: her route'u normal kullanıcı token'ıyla çağırın ve admin route'larının 403 döndüğünü doğrulayın. Spring'de `@WebMvcTest` ile `@WithMockUser(roles = "USER")` kullanın.

## Sınırsız kaynak tüketimi

**Hata:** API her sayfa boyutunu, her body boyutunu, batch'te her sayıda öğeyi ve dakikada her sayıda isteği kabul eder.

**Neden tehlikeli:** Bu API4'tür. `?size=1000000` veritabanına ve JSON serializer'ına devasa iş yaptırır; büyük bir upload belleği veya diski doldurur; SMS gönderen ya da ücretli bir API'yi çağıran bir endpoint fatura şişirir. Tek bir istemci, hiçbir "hack" yapmadan küçük bir VPS'i herkes için çökertebilir.

```ts
// ❌ No upper bounds
app.get('/products', async (c) => {
  const size = Number(c.req.query('size') ?? 20);
  const rows = await sql`select id, name, price from products limit ${size}`;
  return c.json(rows);
});
```

```ts
// ✅ Bounded query parameters, body limit and timeout
import { bodyLimit } from 'hono/body-limit';
import { timeout } from 'hono/timeout';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';

app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024 })); // 1 MB for JSON
app.use('/api/*', timeout(10_000));

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
});

app.get('/api/products', zValidator('query', pageQuery), async (c) => {
  const { page, size } = c.req.valid('query');
  const rows = await sql`
    select id, name, price from products
    order by id limit ${size} offset ${(page - 1) * size}`;
  return c.json({ data: rows });
});
```

Kullanıcı veya API key başına rate limit ekleyin; pahalı işlemler (export, rapor, AI çağrıları, SMS) için daha düşük bir kota koyun. Go'da `github.com/go-chi/httprate` chi middleware'i sağlar; Spring'de Bucket4j ile bir filter yaygındır; uygulamanın önündeki reverse proxy'de bir limit de iyi bir ek katmandır. Ayrıca veritabanında statement timeout ayarlayın ve GraphQL kullanıyorsanız derinliği sınırlayın.

**Nasıl yakalanır:** Her endpoint için tek bir isteğin yol açabileceği en fazla işi yazın. Her `limit`, upload ve batch'in kesin bir üst sınırı olduğunu review'da kontrol edin. Pahalı endpoint'lere canlıya çıkmadan önce yük testi yapın.

## Hassas iş akışlarına sınırsız erişim

**Hata:** İş değeri olan bir akış (sınırlı stok satın alma, kupon kullanma, OTP gönderme, kayıt olma, yorum yazma) teknik olarak korunur ama otomatikleştirilmeye veya tekrarlanmaya karşı korunmaz.

**Neden tehlikeli:** Bu API6'dır. Kodda "bozuk" bir şey yoktur; yine de bir script bütün biletleri alır, binlerce deneme hesabı açar, paralel istekler göndererek tek kullanımlık bir kuponu yüz kez kullanır ya da sizin masrafınıza premium numaralara SMS gönderir. Zarar finansal ve itibar kaybıdır.

```go
// ❌ Check-then-insert: parallel requests all pass the check
func (s *Store) Redeem(ctx context.Context, userID, couponID string) error {
	var used bool
	err := s.pool.QueryRow(ctx,
		`SELECT EXISTS(SELECT 1 FROM redemptions WHERE user_id = $1 AND coupon_id = $2)`,
		userID, couponID).Scan(&used)
	if err != nil {
		return err
	}
	if used {
		return ErrAlreadyRedeemed
	}
	_, err = s.pool.Exec(ctx,
		`INSERT INTO redemptions (user_id, coupon_id) VALUES ($1, $2)`, userID, couponID)
	return err
}
```

```go
// ✅ The database enforces "once per user":
//    CREATE UNIQUE INDEX redemptions_once ON redemptions (user_id, coupon_id);
func (s *Store) Redeem(ctx context.Context, userID, couponID string) error {
	tag, err := s.pool.Exec(ctx,
		`INSERT INTO redemptions (user_id, coupon_id) VALUES ($1, $2)
		 ON CONFLICT (user_id, coupon_id) DO NOTHING`, userID, couponID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrAlreadyRedeemed
	}
	return nil
}
```

Her hassas akış için iş limitini (hesap, telefon numarası, kart veya gün başına) belirleyin ve sunucuda zorunlu kılın. Bunu rate limit, OTP gönderimleri arasında bekleme süresi, anonim akışlarda CAPTCHA veya proof-of-work ve olağandışı hacim için alarmlarla birleştirin.

**Nasıl yakalanır:** Para harcatan veya değer veren akışları listeleyin ve "bir script bunu 10.000 kez ya da paralel olarak 50 kez yaparsa ne olur?" diye sorun. Sadece sıralı değil, concurrent isteklerle de test edin.

## Sunucu taraflı istek sahteciliği (SSRF)

**Hata:** Sunucu, kullanıcının verdiği bir URL'i (webhook hedefi, görsel içe aktarma, link önizleme, HTML'den PDF) nereye bağlanabileceğini sınırlamadan çeker.

**Neden tehlikeli:** Bu API7'dir. İstek ağınızın içinden çıkar; bu yüzden saldırganın erişemediği yerlere ulaşabilir: bulut metadata endpoint'i (kimlik bilgileri), veritabanı yönetim paneli, Docker veya Dokploy API'leri, RabbitMQ management, iç ağdaki diğer container'lar. Redirect'ler ve DNS hileleri basit bir hostname kontrolünü işe yaramaz hale getirir.

```go
// ❌ Fetches anything, including http://127.0.0.1 and internal service names
func importImage(w http.ResponseWriter, r *http.Request) {
	resp, err := http.Get(r.URL.Query().Get("url"))
	// ...
}
```

Güvenli client, her redirect adımı dahil her bağlantıyı kontrol eder:

```mermaid
flowchart TD
    U["Kullanıcının verdiği url"] --> S{"https ve<br/>hostname var mı?"}
    S -- hayır --> E1["422 invalid url"]
    S -- evet --> D["Bağlantı: çözümlenen IP'yi kontrol et<br/>(denyInternal)"]
    D --> I{"loopback, private,<br/>link-local, multicast<br/>veya unspecified mı?"}
    I -- evet --> E2["destination not allowed"]
    I -- hayır --> F["İsteği yap (10 sn timeout)"]
    F --> R{"redirect var mı?"}
    R -- "https, 3'ten az" --> D
    R -- "aksi halde" --> E3["redirect not allowed"]
    R -- hayır --> OK["Status ve Content-Type'ı kontrol et,<br/>en fazla N byte oku"]
```

```go
// ✅ Only https, check the resolved IP at connect time (covers redirects and DNS tricks)
func denyInternal(network, address string, _ syscall.RawConn) error {
	ap, err := netip.ParseAddrPort(address)
	if err != nil {
		return err
	}
	ip := ap.Addr().Unmap()
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return errors.New("destination not allowed")
	}
	return nil
}

var outbound = &http.Client{
	Timeout: 10 * time.Second,
	Transport: &http.Transport{
		Proxy:       nil, // a proxy would bypass the dial check
		DialContext: (&net.Dialer{Timeout: 5 * time.Second, Control: denyInternal}).DialContext,
	},
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if req.URL.Scheme != "https" || len(via) >= 3 {
			return errors.New("redirect not allowed")
		}
		return nil
	},
}

func importImage(w http.ResponseWriter, r *http.Request) {
	u, err := url.Parse(r.URL.Query().Get("url"))
	if err != nil || u.Scheme != "https" || u.Hostname() == "" {
		http.Error(w, "invalid url", http.StatusUnprocessableEntity)
		return
	}
	resp, err := outbound.Get(u.String())
	// ... check status and Content-Type, read at most N bytes with io.LimitReader
}
```

Yukarıdaki helper'lar her özel aralığı kapsamaz (örneğin `100.64.0.0/10`); ağınızın kullandığı aralıkları ekleyin. Hedefler biliniyorsa (bir partner listesi), bunun yerine hostname allowlist'i kullanın. Çekilen ham body'yi veya hatayı asla istemciye döndürmeyin.

**Nasıl yakalanır:** URL'i istek verisinden veya veritabanından gelen HTTP client'ları arayın. `localhost`, bir iç servis adı ve iç bir adrese redirect eden bir URL ile test edin; hepsi başarısız olmalıdır. Bkz. [OWASP SSRF cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Yetersiz envanter yönetimi

**Hata:** Eski API versiyonları, debug route'ları, staging ortamları ve API dokümanları herkes onları unuttuktan sonra da erişilebilir kalır ve güncel versiyonun aldığı düzeltmeleri almaz.

**Neden tehlikeli:** Bu API9'dur. Saldırgan sağlamlaştırılmış `/v2`'yi atlar ve hâlâ eski BOLA hatasını taşıyan, rate limit'i olmayan `/v1`'i ya da üretim verisinin bir kopyasına bağlı `staging.` subdomain'ini kullanır. Var olduğunu bilmediğiniz endpoint'leri koruyamazsınız.

```go
// ❌ v1 is still mounted, outside the auth group
r := chi.NewRouter()
r.Mount("/v1", legacyRouter()) // "nobody uses it anymore"
r.Group(func(r chi.Router) {
	r.Use(auth.Middleware)
	r.Mount("/v2", v2Router())
})
r.Mount("/debug", middleware.Profiler())
```

```go
// ✅ Every version goes through the same middleware; v1 announces its end; no debug in prod
r := chi.NewRouter()
r.Group(func(r chi.Router) {
	r.Use(auth.Middleware)
	r.With(sunset("Sat, 01 May 2027 00:00:00 GMT")).Mount("/v1", legacyRouter())
	r.Mount("/v2", v2Router())
})
if cfg.Env == "development" {
	r.Mount("/debug", middleware.Profiler())
}

// sunset(date) is a one-line middleware that sets the Sunset header (RFC 8594)
```

Her API'nin, versiyonun, ortamın ve host'un bir listesini; sahibi ve emeklilik tarihiyle birlikte tutun. Üretimde API dokümanlarını kapatın veya koruyun (springdoc için prod profilinde `springdoc.api-docs.enabled=false` ve `springdoc.swagger-ui.enabled=false`). Staging gerçek kişisel veri barındırmamalıdır.

**Nasıl yakalanır:** Route listesini CI'da üretin (Go'da `chi.Walk`, Spring'de testler sırasında actuator `mappings` endpoint'i) ve OpenAPI sözleşmesiyle karşılaştırın; bilinmeyen route build'i kırar. DNS'i ve reverse proxy'yi unutulmuş host'lar için düzenli olarak kontrol edin.

## Üçüncü parti API'lerin güvensiz tüketimi

**Hata:** Bir partnerden, ödeme sağlayıcısından veya başka bir iç servisten gelen veriye körü körüne güvenilir: timeout yok, status kontrolü yok, şema doğrulaması yok ve değerler sorgulara, HTML'e veya iş kararlarına akar.

**Neden tehlikeli:** Bu API10'dur. Üçüncü taraf ele geçirilmiş, yanlış konfigüre edilmiş ya da sadece yavaşsa, sorun API'nize geçer: "güvenilir" alanlar üzerinden injection, kilitlenen bir istek havuzu, bir alan eksik olduğu için ödenmiş sayılan bir ödeme ya da API key'inizi başka bir host'a gönderen bir redirect.

```ts
// ❌ No timeout, no status check, no validation
const res = await fetch(`${PARTNER_URL}/rates?currency=${currency}`);
const data = await res.json();
await sql`update prices set rate = ${data.rate} where currency = ${currency}`;
```

```ts
// ✅ Time-limited, status-checked, validated like user input
const RateResponse = z.object({
  currency: z.string().length(3),
  rate: z.number().positive().finite(),
});

const res = await fetch(`${PARTNER_URL}/rates?currency=${encodeURIComponent(currency)}`, {
  headers: { Authorization: `Bearer ${PARTNER_TOKEN}` },
  signal: AbortSignal.timeout(5_000),
  redirect: 'error',
});
if (!res.ok) throw new PartnerError(`rates failed: ${res.status}`);
const data = RateResponse.parse(await res.json());
if (data.currency !== currency) throw new PartnerError('unexpected currency');
await sql`update prices set rate = ${data.rate} where currency = ${currency}`;
```

Üçüncü partileri sadece HTTPS üzerinden çağırın, payload'u kullanmadan önce webhook imzalarını doğrulayın ve bağımlı olduğunuz sağlayıcılar için circuit breaker veya fallback ekleyin. Başka bir takımın sahibi olduğu kendi servislerinizden gelen cevaplara da aynı şekilde davranın.

**Nasıl yakalanır:** Review'da her dış çağrının bir timeout'u, status kontrolü ve şeması olmalıdır. Hata yollarını bir mock sunucuyla test edin: yavaş cevap, 500, bozuk JSON, eksik alanlar.

## Kaynaklar

- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [OWASP Insecure Direct Object Reference Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html)
- [OWASP Mass Assignment Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Mass_Assignment_Cheat_Sheet.html)
- [OWASP Server-Side Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [PostgreSQL: Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [Spring Security: Method Security](https://docs.spring.io/spring-security/reference/servlet/authorization/method-security.html)
- [Hono: Body Limit Middleware](https://hono.dev/docs/middleware/builtin/body-limit)
- [RFC 8594: The Sunset HTTP Header Field](https://www.rfc-editor.org/rfc/rfc8594)
