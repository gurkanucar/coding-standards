# Authentication ve Session

[🇬🇧 English](authentication-and-sessions.md) | 🇹🇷 Türkçe

Bu doküman, gerçek projelerin en sık canlıya taşıdığı authentication hatalarını anlatır: decode edilip doğrulanmayan JWT'ler, hiç ölmeyen refresh token'lar, hızlı hash'le saklanan parolalar, hangi hesabın var olduğunu sızdıran login ve reset akışları, parola değiştikten sonra yaşamaya devam eden session'lar. Authentication her API'nin ön kapısıdır; buradaki tek bir hata diğer bütün kontrolleri (authorization, tenant izolasyonu, audit log) süse çevirir. Hangi auth modelinin seçileceği (framework JWT'si ya da Logto/Keycloak/authentik) [Authentication](../architecture/technology-selection/auth.tr.md) dokümanında anlatılır; bu doküman o modeli açık bırakmadan uygulamakla ilgilidir.

## Hızlı kontrol listesi

- [ ] Her JWT sabitlenmiş bir algoritmayla doğrulanır; `exp`, `iss` ve `aud` kontrol edilir. Doğrulanmamış token'dan claim okunmaz.
- [ ] Signing secret'ı en az 32 rastgele byte'tır, environment variable'dan gelir ve hiçbir yere commit'lenmez.
- [ ] Parolalar Argon2id veya bcrypt ile hash'lenir; MD5/SHA-* kullanılmaz, parola şifrelenmez.
- [ ] Access token dakikalarla yaşar; refresh token opak, hash'lenmiş saklanır, her kullanımda yenilenir ve tekrar kullanımı bütün aileyi iptal eder.
- [ ] Login, register ve forgot-password, hesap var olsa da olmasa da aynı cevabı (ve benzer süreyi) döner.
- [ ] Login ve reset endpoint'leri IP başına ve hesap başına rate limit'lidir.
- [ ] Reset token'ları rastgeledir (≥ 32 byte), hash'lenmiş saklanır, tek kullanımlıktır, dakikalar içinde sona erer ve `Referer` ile sızmaz.
- [ ] Parola değişikliği, parola sıfırlama ve logout refresh token'ları ve diğer session'ları iptal eder.
- [ ] Admin ve backoffice hesapları için MFA zorunludur ve bunu sunucu zorlar; sadece "seçenek olarak sunulması" yetmez.
- [ ] JWT payload'ı sadece authorization'ın ihtiyaç duyduğunu taşır; gizli veya kişisel veri yoktur, çünkü token imzalıdır ama şifreli değildir.

## 1. JWT claim'lerini tam doğrulamadan okumak

**Hata:** Middleware token'ı decode eder ve claim'lere güvenir; ya da imzayı doğrular ama her algoritmayı kabul eder ve `exp`, `iss`, `aud` kontrollerini atlar.

**Neden tehlikeli:** JWT sadece base64'tür; herkes bir tane yazabilir. İmza kontrol edilmezse saldırgan `sub` veya `role` alanını değiştirip istediği kullanıcı olur. Algoritma sabitlenmezse doğrulayıcı `alg: none` kabul etmeye ya da public key'i HMAC secret'ı gibi kullanmaya kandırılabilir (algorithm confusion). `aud` atlanırsa, aynı identity provider'ı paylaşan bir uygulama için üretilmiş token başka bir uygulamaya karşı tekrar kullanılabilir; `exp` atlanırsa çalınan token sonsuza kadar geçerli kalır.

```ts
// ❌ Hono: claims are read, the signature is never checked
import { decode } from 'hono/jwt'

app.use('/api/*', async (c, next) => {
  const token = c.req.header('Authorization')?.replace('Bearer ', '') ?? ''
  const { payload } = decode(token)
  c.set('userId', payload.sub as string)
  await next()
})
```

```ts
// ✅ Hono + jose: signature, algorithm, issuer, audience and expiry are all enforced
import { jwtVerify } from 'jose'

const key = new TextEncoder().encode(process.env.JWT_SECRET)

app.use('/api/*', async (c, next) => {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return c.json({ code: 'UNAUTHENTICATED' }, 401)
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      issuer: 'https://api.example.com',
      audience: 'example-app',
      requiredClaims: ['exp', 'sub'],
      clockTolerance: 30,
    })
    c.set('userId', payload.sub as string)
  } catch {
    return c.json({ code: 'UNAUTHENTICATED' }, 401)
  }
  await next()
})
```

Aynı kural Go'da `golang-jwt/jwt/v5` ile:

```go
// ✅ chi middleware: pin the method and require exp, iss and aud
token, err := jwt.Parse(raw, func(t *jwt.Token) (any, error) { return secret, nil },
	jwt.WithValidMethods([]string{"HS256"}),
	jwt.WithIssuer("https://api.example.com"),
	jwt.WithAudience("example-app"),
	jwt.WithExpirationRequired(),
	jwt.WithLeeway(30*time.Second),
)
if err != nil || !token.Valid {
	http.Error(w, "unauthenticated", http.StatusUnauthorized)
	return
}
```

Logto, Keycloak veya authentik kullanılıyorsa token, sağlayıcının JWKS'ine karşı doğrulanır (örneğin `jose` içindeki `createRemoteJWKSet` ya da Spring Boot'ta `spring.security.oauth2.resourceserver.jwt.issuer-uri`). Bu durumda da `RS256`/`ES256` sabitlenir ve audience kontrol edilir.

**Nasıl yakalanır:** Backend kodunda `decode(`, `jwt-decode`, `ParseUnverified` ve `algorithms` aranır. İmzası yanlış, `alg: none`, `exp`'i geçmiş, `aud`'u ve `iss`'i yabancı token'larla test yazılır; hepsi 401 almalıdır.

## 2. Zayıf veya koda gömülü signing secret'ı

**Hata:** HMAC secret'ı kısa bir kelimedir (`secret`, proje adı) ya da kaynak kodda sabit bir değerdir ve her ortamda aynıdır.

**Neden tehlikeli:** HS256 token'ları offline olarak brute-force edilebilir: elinde tek bir geçerli token olan saldırgan, aday secret'ları kendi makinesinde, hiçbir rate limit olmadan dener. Secret bulunduğu anda istediği kadar admin token'ı üretir. Repository'deki bir secret, koda, CI log'larına veya sızmış bir image'a bir kez erişmiş herkes tarafından okunabilir.

```ts
// ❌ guessable and committed
const JWT_SECRET = 'my-app-secret'
```

```ts
// ✅ random, from the environment, validated at startup
// generate with: openssl rand -base64 48
const JWT_SECRET = process.env.JWT_SECRET
if (!JWT_SECRET || Buffer.from(JWT_SECRET, 'base64').length < 32) {
  throw new Error('JWT_SECRET must be at least 32 random bytes (base64)')
}
```

Her ortamda farklı secret kullanılır ve rotasyon planlanır (`kid` header'ı ve aynı anda iki aktif key). Token'ı birden fazla servis doğruluyorsa asimetrik key (RS256/ES256) tercih edilir; böylece private key sadece token'ı üretende kalır. Saklama ve rotasyon [Secret'lar ve Konfigürasyon](secrets-and-configuration.tr.md) dokümanında anlatılır.

**Nasıl yakalanır:** CI'da bir secret tarayıcı (gitleaks, trufflehog) çalıştırılır. Secret yoksa veya kısaysa uygulama açılışta hata verir. `process.env.JWT_SECRET ?? 'dev'` gibi varsayılan değer asla kullanılmaz.

## 3. Parolaları yavaş bir hash olmadan saklamak

**Hata:** Parolalar düz metin, şifrelenmiş ya da MD5, SHA-1, SHA-256 gibi hızlı bir hash'le (salt'lı veya salt'sız) saklanır.

**Neden tehlikeli:** Veritabanları yedeklerden, SQL injection'dan ve yanlış konfigüre edilmiş dump'lardan sızar. Bir GPU saniyede milyarlarca SHA-256 tahmini dener; gerçek parolaların çoğu saatler içinde çözülür ve kullanıcılar aynı parolayı e-posta ve banka hesaplarında da kullanır. Şifreleme daha da kötüdür: key'i ele geçiren bütün parolaları bir anda ele geçirir.

```go
// ❌ fast hash: cheap to brute-force even with a salt
sum := sha256.Sum256([]byte(salt + password))
user.PasswordHash = hex.EncodeToString(sum[:])
```

```go
// ✅ bcrypt (golang.org/x/crypto/bcrypt): slow, salted, cost is stored in the hash
hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
if err != nil {
	return err // also returned for passwords longer than 72 bytes
}
user.PasswordHash = string(hash)

// on login
if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
	return ErrInvalidCredentials
}
```

Spring Boot'ta `PasswordEncoderFactories.createDelegatingPasswordEncoder()` (varsayılanı bcrypt'tir, algoritmayı hash'in önüne yazar, böylece ileride yükseltilebilir) ya da `Argon2PasswordEncoder` kullanılır. Node/Hono'da Argon2id kullanılır (örneğin `@node-rs/argon2`). Parolaya bir üst uzunluk sınırı konur (bcrypt sadece ilk 72 byte'ı kullanır) ve parolalar başarısız login'lerde bile log'lanmaz.

**Nasıl yakalanır:** `password` kelimesinin yakınında `md5`, `sha1`, `sha256`, `MessageDigest` ve `createHash` aranır. Veritabanındaki hash `$2b$...` ya da `$argon2id$...` gibi görünmelidir.

## 4. Uzun ömürlü access token ve yenilenmeyen refresh token

**Hata:** Access token günlerce veya aylarca yaşar; ya da uzun ömürlü bir refresh token tekrar tekrar kabul edilir ve hiç değişmez.

**Neden tehlikeli:** JWT bir kez üretildikten sonra iptal edilemez; `exp`'e kadar geçerlidir. XSS, bir log satırı, bir proxy ya da kaybolan bir telefon üzerinden çalınan token, bütün ömrü boyunca erişim verir. Hiç yenilenmeyen bir refresh token fiilen kalıcı bir paroladır ve başkasının onu kullandığını fark etmenin bir yolu yoktur.

```ts
// ❌ 30-day access token; the same refresh token is valid forever
const accessToken = await sign({ sub: user.id, exp: nowSec() + 30 * 24 * 3600 }, secret, 'HS256')
return c.json({ accessToken, refreshToken: user.refreshToken })
```

Aşağıdaki refresh endpoint'i token'ı her kullanımda yeniler ve tekrar kullanılan bir token'ı çalınmış sayar:

```mermaid
sequenceDiagram
    participant C as İstemci
    participant A as API
    participant DB as refresh_tokens
    C->>A: POST /auth/refresh (refresh_token cookie)
    A->>DB: findByHash(sha256(raw))
    alt yok veya süresi dolmuş
        A-->>C: 401 UNAUTHENTICATED
    else daha önce kullanılmış veya revoke edilmiş (reuse)
        A->>DB: revokeFamily(familyId)
        A-->>C: 401 UNAUTHENTICATED
    else geçerli
        A->>DB: rotate: kullanıldı işaretle, yeni hash'i kaydet (14 gün)
        A-->>C: accessToken (10 dk) + yeni refresh_token cookie
    end
```

```ts
// ✅ short access token, opaque single-use refresh token, reuse revokes the family
app.post('/auth/refresh', async (c) => {
  const raw = getCookie(c, 'refresh_token')
  if (!raw) return c.json({ code: 'UNAUTHENTICATED' }, 401)

  const stored = await refreshTokens.findByHash(sha256(raw))
  if (!stored || stored.expiresAt < new Date()) return c.json({ code: 'UNAUTHENTICATED' }, 401)
  if (stored.usedAt || stored.revokedAt) {
    await refreshTokens.revokeFamily(stored.familyId) // reuse means the token was stolen
    return c.json({ code: 'UNAUTHENTICATED' }, 401)
  }

  const next = randomToken(32)
  // markUsed must be atomic: UPDATE ... SET used_at = now() WHERE id = $1 AND used_at IS NULL
  await refreshTokens.rotate(stored, { hash: sha256(next), expiresAt: addDays(new Date(), 14) })

  const accessToken = await sign(
    { sub: stored.userId, iss: ISSUER, aud: AUDIENCE, exp: nowSec() + 10 * 60 },
    secret,
    'HS256',
  )
  setCookie(c, 'refresh_token', next, {
    httpOnly: true, secure: true, sameSite: 'Strict', path: '/auth/refresh', maxAge: 14 * 24 * 3600,
  })
  return c.json({ accessToken })
})
```

Web istemcileri refresh token'ı `HttpOnly` cookie'de tutar, asla `localStorage`'da değil; Flutter istemcileri [secure storage](../mobile/flutter/secure-storage.tr.md)'da tutar.

**Nasıl yakalanır:** Konfigürasyondaki token ömürleri gözden geçirilir. Test: aynı refresh token iki kez kullanılır; ikinci çağrı başarısız olmalı ve ilk çağrının ürettiği token da çalışmayı bırakmalıdır.

## 5. Login, register ve reset'te kullanıcı tespiti (user enumeration)

**Hata:** API, hesabın var olup olmamasına göre farklı cevap verir: "kullanıcı bulunamadı" ile "parola yanlış", "bu e-posta zaten kayıtlı", forgot-password'de 404 ya da bilinmeyen e-postalar için gözle görülür şekilde daha hızlı dönen bir login.

**Neden tehlikeli:** Saldırgan bir e-posta listesinden geçerli hesapların listesini çıkarır, sonra password spraying ve phishing'i bu hesaplara yoğunlaştırır. Bazı ürünlerde (sağlık, flört, borç tahsilatı) bir kişinin hesabı olduğunu bilmek bile başlı başına bir gizlilik ihlalidir.

```ts
// ❌ tells the caller which emails exist
app.post('/auth/forgot-password', async (c) => {
  const { email } = await c.req.json()
  const user = await users.findByEmail(email)
  if (!user) return c.json({ code: 'USER_NOT_FOUND' }, 404)
  await sendResetMail(user)
  return c.json({ sent: true })
})
```

```ts
// ✅ same answer either way; the slow work happens off the request path
app.post('/auth/forgot-password', zValidator('json', ForgotPassword), async (c) => {
  const { email } = c.req.valid('json')
  await queue.publish('password-reset.requested', { email }) // worker checks existence and sends mail
  return c.body(null, 202)
})
```

Login'de iki durum için de tek bir genel `INVALID_CREDENTIALS` döner; kullanıcı yoksa da sahte bir hash'e karşı parola karşılaştırması yapılır, böylece süreler benzer olur. Kayıtta "e-postanızı kontrol edin" denir ve 409 dönmek yerine mevcut hesap sahibine "zaten bir hesabınız var" e-postası gönderilir.

**Nasıl yakalanır:** Her auth endpoint'i için var olan ve olmayan bir e-postanın status'u, body'si ve cevap süresi karşılaştırılır. Birbirinden ayırt edilemez olmalıdırlar.

## 6. Brute-force koruması olmaması

**Hata:** Login, OTP doğrulama ve reset endpoint'leri sınırsız deneme kabul eder.

**Neden tehlikeli:** Credential stuffing (başka sitelerden sızmış e-posta/parola çiftlerini denemek), parolasını tekrar kullanan her kullanıcının hesabında başarılı olur. 6 haneli bir OTP'nin sadece bir milyon değeri vardır ve limit yoksa hızla çözülür.

```go
// ❌ unlimited attempts
r.Post("/auth/login", h.Login)
```

```go
// ✅ chi + go-chi/httprate: limit per IP at the route ...
r.With(httprate.LimitByIP(10, time.Minute)).Post("/auth/login", h.Login)

// ... and per account in the service, because attackers rotate IPs
func (s *AuthService) Login(ctx context.Context, email, password string) (*Tokens, error) {
	if s.attempts.Failures(ctx, email, 15*time.Minute) >= 5 {
		return nil, ErrTooManyAttempts // 429 with Retry-After
	}
	user, err := s.verifyCredentials(ctx, email, password)
	if err != nil {
		s.attempts.RecordFailure(ctx, email)
		return nil, ErrInvalidCredentials
	}
	s.attempts.Reset(ctx, email)
	return s.issueTokens(ctx, user)
}
```

Kalıcı kilitleme yerine geçici ve giderek artan bir bekleme süresi tercih edilir (kalıcı kilitleme, herkesin herhangi bir kullanıcıyı kilitlemesine izin verir). Ürün uygunsa birkaç başarısız denemeden sonra CAPTCHA eklenir. Identity provider'larda (Keycloak, authentik, Logto) brute-force tespiti hazır gelir; açık olduğundan emin olunur.

**Nasıl yakalanır:** Bir test 20 yanlış parola gönderir ve 429 bekler. Başarısız login'lerdeki ani artışlar için alarm kurulur ([Loglama ve İzleme](logging-and-monitoring.tr.md)).

## 7. Zayıf parola sıfırlama token'ları

**Hata:** Reset token'ı tahmin edilebilir (sıralı ID, zaman damgası, `Math.random`, kısa kod), düz metin saklanır, tekrar kullanılabilir, hiç sona ermez ya da reset sayfasının `Referer` header'ıyla dışarı sızar.

**Neden tehlikeli:** Reset token'ı parolanın yerine geçer. Tahmin edilebiliyorsa, tekrar kullanılabiliyorsa ya da bir veritabanı dump'ından, bir analytics servisinden veya bir proxy log'undan okunabiliyorsa, hesap parola bilinmeden ele geçirilir.

```ts
// ❌ guessable, stored as-is, no expiry, reusable
const token = Math.random().toString(36).slice(2)
await db.query('UPDATE users SET reset_token = $1 WHERE id = $2', [token, user.id])
```

```ts
// ✅ 32 random bytes, only the hash is stored, 30-minute expiry, single use
import { randomBytes, createHash } from 'node:crypto'

const token = randomBytes(32).toString('base64url')
const hash = createHash('sha256').update(token).digest('hex')
await db.query(
  'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval \'30 minutes\')',
  [user.id, hash],
)

// on use: consume atomically so the same token cannot be used twice
const { rows } = await db.query(
  `UPDATE password_resets SET used_at = now()
    WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
    RETURNING user_id`,
  [createHash('sha256').update(submitted).digest('hex')],
)
```

Reset sayfası `Referrer-Policy: no-referrer` göndermeli ve üçüncü parti script yüklememelidir; böylece URL'deki token başka bir yere gitmez. Başarılı bir sıfırlamadan sonra kullanıcının diğer bütün reset token'ları ve session'ları iptal edilir (bkz. hata 8).

**Nasıl yakalanır:** Token'ın nasıl üretildiği gözden geçirilir (sadece `crypto.randomBytes`, `crypto/rand`, `SecureRandom`). Test: token iki kez kullanılır, süresi dolduktan sonra kullanılır, iki token istenip eskisi kullanılır.

## 8. Parola değişikliği ve logout'ta session'ların iptal edilmemesi

**Hata:** Logout sadece istemcideki token'ı siler; parolayı değiştirmek veya sıfırlamak mevcut refresh token'ları ve session'ları geçerli bırakır.

**Neden tehlikeli:** Kullanıcı parolasını tam da başkasının erişimi olduğundan şüphelendiği için değiştirir. Saldırganın refresh token'ı hâlâ çalışıyorsa parola değişikliği hiçbir işe yaramaz. Sadece istemcide yapılan bir "logout", çalınmış bir kopyada çalışan bir token bırakır.

```go
// ❌ only the hash is updated; every existing session lives on
func (s *UserService) ChangePassword(ctx context.Context, userID, newPassword string) error {
	hash, _ := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	return s.repo.UpdatePasswordHash(ctx, userID, string(hash))
}
```

```go
// ✅ password change and session revocation in one transaction
func (s *UserService) ChangePassword(ctx context.Context, userID, currentSessionID, newPassword string) error {
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2`, string(hash), userID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND session_id <> $2 AND revoked_at IS NULL`, userID, currentSessionID)
		return err
	})
}
```

Logout, refresh token'ı sunucuda iptal eder ve cookie'yi temizler. Access token kısa ömürlü olduğu için kısa sürede biter; bu yetmiyorsa token'a bir `token_version` (veya session ID) konur ve hassas endpoint'lerde kontrol edilir. Identity provider kullanılıyorsa onun end-session/logout endpoint'i çağrılır ve refresh token'ları iptal edilir.

**Nasıl yakalanır:** Test: iki istemcide login olunur, birinde parola değiştirilir, sonra diğerinde refresh yapılır; başarısız olmalıdır.

## 9. Admin ve backoffice hesaplarında MFA olmaması

**Hata:** Admin panelleri, backoffice araçları ve destek konsolları sadece parolayla korunur; ya da MFA "kullanılabilir" ama zorunlu değildir.

**Neden tehlikeli:** Phishing'le alınmış ya da tekrar kullanılmış tek bir admin parolası, bütün müşterilerin verisini ve bütün konfigürasyon ayarlarını açığa çıkarır. Admin hesapları en değerli hedeftir ve tek başına parola phishing'i ya da credential stuffing'i durdurmaz.

```ts
// ❌ any valid token with the admin role is enough
app.use('/admin/*', requireRole('admin'))
```

```ts
// ✅ the server requires that the session was authenticated with a second factor
app.use('/admin/*', requireRole('admin'), async (c, next) => {
  const amr = (c.get('jwtPayload').amr ?? []) as string[]
  // amr values follow RFC 8176; check what your identity provider actually emits
  if (!amr.some((m) => ['mfa', 'otp', 'hwk'].includes(m))) {
    return c.json({ code: 'MFA_REQUIRED' }, 403)
  }
  await next()
})
```

Keycloak, authentik veya Logto'da admin grubu ya da realm'i için MFA (TOTP veya WebAuthn/passkey) sağlayıcı tarafında zorunlu yapılır; ayrıca ortaya çıkan claim (`amr` veya `acr`) API'de de kontrol edilir, böylece yanlış konfigüre edilmiş bir akış bunu atlatamaz. Admin'ler için phishing'e dayanıklı faktörler (WebAuthn) tercih edilir; mümkünse SMS'ten kaçınılır.

**Nasıl yakalanır:** Başka kullanıcıların verisini okuyabilen veya konfigürasyonu değiştirebilen her rol listelenir ve her birinin MFA gerektirdiği doğrulanır. MFA claim'i olmayan bir admin token'ının 403 aldığı test edilir.

## 10. JWT payload'ını gizli sanmak

**Hata:** Token'ın şifreli olduğu varsayılarak JWT payload'ına kişisel veri, iç kimlikler veya secret'lar konur.

**Neden tehlikeli:** Standart bir JWT (JWS) imzalıdır, şifreli değildir. İmza içeriğin değiştirilmediğini kanıtlar; içeriği gizlemez. Payload base64url'dir ve token'ı gören herkes onu decode edebilir: tarayıcı, bir tarayıcı eklentisi, bir proxy logu, hata izleme aracı, kullanıcının kendisi. Token'daki veri, veritabanında değişse bile token'ın süresi dolana kadar orada kalır.

```ts
// ❌ the payload is base64url, not encrypted: anyone holding the token can read this
const token = await sign({
  sub: user.id,
  role: user.role,
  email: user.email,
  nationalId: user.nationalId,
  stripeCustomerId: user.stripeCustomerId,
}, secret)
```

```ts
// ✅ only what the API needs to authorize the request; everything else is looked up on the server
const token = await sign({
  sub: user.id,
  roles: user.roles,
  iat: now,
  exp: now + 15 * 60,
}, secret)
```

Claim'leri en azda tutun (`sub`, roller veya yetkiler, `iat`, `exp`, ayrıca `iss`/`aud`). Bir bilginin gerçekten token içinde taşınması ve gizli kalması gerekiyorsa şifreli token (JWE) kullanın; ama önce sunucunun bu bilgiyi kendisinin bulup bulamayacağını sorun.

**Nasıl yakalanır:** Test ortamından bir token'ı herhangi bir JWT decoder'a yapıştırıp payload'ı okuyun: orada gördüğünüz her şey herkese açıktır.

## Kaynaklar

- [OWASP Top 10 A07:2021 Identification and Authentication Failures](https://owasp.org/Top10/A07_2021-Identification_and_Authentication_Failures/)
- [OWASP API Security Top 10 2023 API2: Broken Authentication](https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP Credential Stuffing Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html)
- [OWASP Multifactor Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)
- [OWASP JSON Web Token for Java Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html)
- [RFC 7519: JSON Web Token](https://www.rfc-editor.org/rfc/rfc7519)
- [RFC 8725: JSON Web Token Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725)
- [RFC 8176: Authentication Method Reference Values](https://www.rfc-editor.org/rfc/rfc8176)
- [RFC 9700: Best Current Practice for OAuth 2.0 Security](https://www.rfc-editor.org/rfc/rfc9700)
- [NIST SP 800-63B: Digital Identity Guidelines, Authentication](https://pages.nist.gov/800-63-3/sp800-63b.html)
- İlgili: [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md) (bölüm 13), [API Açıkları](api-vulnerabilities.tr.md), [Frontend Güvenliği](frontend-security.tr.md), [Mobil Güvenlik](mobile-security.tr.md)
