# Frontend Güvenliği

[🇬🇧 English](frontend-security.md) | 🇹🇷 Türkçe

Bu doküman React + Vite SPA'larında ve Next.js sitelerinde en sık production'a çıkan güvenlik hatalarını anlatır. Tarayıcı sizin sunduğunuz kodu; CDN'lerden, analitik sağlayıcılarından gelen kodla ve render ettiğiniz kullanıcı içeriğiyle birlikte çalıştırır. Araya sızmış tek bir script, kullanıcının görebildiği her şeyi okuyabilir ve kullanıcının çağırabildiği her API'yi çağırabilir. Frontend veri için bir güvenlik sınırı değildir; ama bir saldırganın kullanıcı **adına** hareket etmesinin ne kadar kolay olacağını belirler.

## Hızlı kontrol listesi

- [ ] Güvenilmeyen HTML, sanitize edilmeden (DOMPurify) `dangerouslySetInnerHTML` ile basılmaz; kullanıcıdan gelen URL'ler `http:`/`https:`/`mailto:` ile sınırlıdır.
- [ ] Arayüzün gizlediği her yetki backend'de de kontrol edilir.
- [ ] Refresh token `localStorage`'da değil, `HttpOnly; Secure; SameSite` bir cookie'dedir; access token bellekte tutulur.
- [ ] Cookie ile doğrulanan, durum değiştiren istekler CSRF'e karşı korunur (SameSite + Origin kontrolü veya CSRF token).
- [ ] Bir Content-Security-Policy set edilir; en az `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`.
- [ ] `<script>` tag'lerine gömülen veri (JSON-LD, başlangıç state'i) escape edilir; server component'ler sadece istemcinin ihtiyaç duyduğu alanları geçirir.
- [ ] Production build'leri public source map sunmaz, secret içermez, token veya kişisel veri loglamaz.
- [ ] URL'den gelen redirect hedeflerinin (`?returnUrl=`) aynı origin'e ait olduğu kontrol edilir.
- [ ] Üçüncü taraf script'ler az, gözden geçirilmiş ve CDN'den geliyorsa Subresource Integrity ile yüklenir.
- [ ] `frame-ancestors 'none'` (veya sıkı bir izin listesi) clickjacking'i engeller.

## Güvenilmeyen HTML ve URL render etmek (XSS)

**Hata:** Kullanıcı içeriği (yorum, zengin metin, markdown çıktısı, CMS verisi) `dangerouslySetInnerHTML` ile basılır ya da kullanıcının verdiği bir link doğrudan `href`'e konur.

**Neden tehlikeli:** React `{}` içindeki metni otomatik escape eder; bu yüzden geliştiriciler React uygulamalarının XSS'e karşı güvenli olduğunu varsayar. `dangerouslySetInnerHTML` bu korumayı kapatır. Enjekte edilen HTML'deki `onerror` gibi inline event handler'lar sizin origin'inizde script olarak çalışır. `href`'teki bir `javascript:` URL'i kullanıcı tıkladığında çalışır. Script bir kez çalıştığında bellekteki token'ı okuyabilir, kullanıcı adına API çağırabilir ve sayfanın gösterdiğini değiştirebilir (örneğin sahte bir login formu).

```tsx
// ❌ raw HTML and raw URL from the API
<div dangerouslySetInnerHTML={{ __html: comment.bodyHtml }} />
<a href={profile.website}>Website</a>
```

```tsx
// ✅ sanitize HTML and allow only safe URL schemes
import DOMPurify from 'dompurify';

function safeHref(value: string): string | undefined {
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

<div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(comment.bodyHtml) }} />
<a href={safeHref(profile.website)} rel="noopener noreferrer" target="_blank">Website</a>
```

Mümkünse hiç HTML render etmeyin: markdown saklayın ve raw HTML'e izin vermeyen bir kütüphaneyle render edin. Güncel React versiyonları `javascript:` URL'leri için uyarı verir, ama bunları engellemesi için framework'e güvenmeyin. Sunucu tarafı girdi doğrulaması [Injection ve Girdi](injection-and-input.tr.md) dokümanında anlatılır.

**Nasıl yakalanır:** `react/no-danger` (eslint-plugin-react) kuralını açın; her kullanım gerekçeli, açık bir disable gerektirsin. Review'da API'den veya URL'den veri alan her `href`, `src` ve `window.location` atamasını kontrol edin.

## Authorization'ı sadece arayüzde yapmak

**Hata:** "Sil" butonu admin olmayanlardan gizlenir ve admin route'u router'da korunur; ama arkadaki API endpoint'i sadece kullanıcının login olup olmadığına bakar.

**Neden tehlikeli:** Gizli butonlar güvenlik değildir. Herkes DevTools'u açıp bundle'daki API çağrılarını okuyabilir ve isteği kendi geçerli token'ıyla curl üzerinden gönderebilir. React'teki route guard'lar ve rol kontrolleri sadece kullanıcı deneyimi içindir; kararı her seferinde sunucu verir.

```ts
// ❌ React hides the button, but the API only checks authentication
// UI: {user.role === 'ADMIN' && <DeleteOrderButton id={order.id} />}
app.delete('/orders/:id', authMiddleware, async (c) => {
  await orderRepo.delete(c.req.param('id'));
  return c.body(null, 204);
});
```

```ts
// ✅ the server checks the role (and ownership/tenant) on every request
import { createMiddleware } from 'hono/factory';

const requireRole = (role: string) =>
  createMiddleware(async (c, next) => {
    if (c.get('user')?.role !== role) return c.json({ code: 'FORBIDDEN' }, 403);
    await next();
  });

app.delete('/orders/:id', authMiddleware, requireRole('ADMIN'), async (c) => {
  await orderRepo.deleteForTenant(c.req.param('id'), c.get('user').tenantId);
  return c.body(null, 204);
});
```

Nesne ve fonksiyon seviyesinde authorization [API Zafiyetleri](api-vulnerabilities.tr.md) dokümanında anlatılır.

**Nasıl yakalanır:** Rol ile korunan her ekran için, endpoint'i daha düşük yetkili bir token'la çağırıp 403 veya 404 bekleyen bir API testi yazın. Review'da sunucu tarafında karşılığı olmayan bir arayüz yetki kontrolü merge'ü engeller.

## Token'ları `localStorage`'da saklamak

**Hata:** Kullanıcı sayfa yenilendiğinde login kalsın diye access ve refresh token `localStorage`'a (veya persist edilen bir Zustand store'una) yazılır.

**Neden tehlikeli:** Sayfada çalışan her script `localStorage`'ı okuyabilir; tek bir XSS hatası veya ele geçirilmiş tek bir üçüncü taraf script uzun ömürlü refresh token'ı çalar ve saldırgan hesabı kendi makinesinden kullanmaya devam eder. `HttpOnly` bir cookie JavaScript tarafından okunamaz; XSS sayfa açıkken yine istek atabilir ama token'ı alıp götüremez.

```ts
// ❌ long-lived refresh token readable by any script on the page
localStorage.setItem('accessToken', data.accessToken);
localStorage.setItem('refreshToken', data.refreshToken);
```

```ts
// ✅ server: refresh token in an HttpOnly cookie, scoped to the refresh path
import { setCookie } from 'hono/cookie';

setCookie(c, 'refresh_token', refreshToken, {
  httpOnly: true,
  secure: true,
  sameSite: 'Strict',
  path: '/auth/refresh',
  maxAge: 60 * 60 * 24 * 14,
});
return c.json({ accessToken }); // client keeps this in memory only (non-persisted store)
```

Ödünleşimler: bellek + `HttpOnly` cookie yaklaşımı sayfa açılışında sessiz bir refresh çağrısı gerektirir ve CSRF'i kapsama alır (sonraki bölüm). `localStorage` daha basittir ve CSRF riski yoktur, ama her XSS'i hesap ele geçirmeye dönüştürür. SSO ile (Logto, Keycloak, authentik) sağlayıcının SDK'sını authorization code + PKCE ile kullanın ya da token'ları sunucu tarafında tutan bir backend-for-frontend kurun. Detaylar: [Authentication ve Session](authentication-and-sessions.tr.md) ve [Auth Seçimi](../architecture/technology-selection/auth.tr.md).

**Nasıl yakalanır:** Token ile ilgili isimlerin yanında `localStorage.setItem` ve `persist(` arayın. Login'den sonra DevTools → Application sekmesini açıp JavaScript'e görünen bir refresh token olmadığını kontrol edin.

## Cookie kullanırken CSRF korumasının olmaması

**Hata:** Uygulama cookie tabanlı auth'a geçer ama durum değiştiren endpoint'ler cookie'yi taşıyan her isteği kabul eder ya da session'lar cookie tabanlıyken Spring Security'nin CSRF koruması `csrf.disable()` ile kapatılır.

**Neden tehlikeli:** Tarayıcı, isteği başka bir site tetiklese bile cookie'leri isteğe ekler. Kötü niyetli bir sayfa API'nize form gönderebilir ve istek kurbanın session'ıyla çalışır (e-posta değiştirme, transfer, silme). `SameSite=Lax` çoğu cross-site POST'u engeller; ama aynı sitenin başka bir subdomain'inden gelen istekleri ve yan etkisi olan GET endpoint'lerini engellemez.

```mermaid
sequenceDiagram
    participant E as Kötü niyetli sayfa
    participant B as Kurbanın tarayıcısı
    participant API as API
    E->>B: POST /account/email'e otomatik gönderilen form
    B->>API: POST /account/email + session cookie (yabancı Origin)
    alt CSRF koruması yok
        API-->>B: e-posta kurbanın session'ıyla değişir
    else Origin allowlist'i ile csrf()
        API-->>B: 403
    end
```

```ts
// ❌ cookie auth, no origin check, GET with side effects
app.get('/account/delete', sessionAuth, deleteAccountHandler);
app.post('/account/email', sessionAuth, changeEmailHandler);
```

```ts
// ✅ SameSite cookies + Origin check + no side effects on GET
import { csrf } from 'hono/csrf';

app.use('*', csrf({ origin: ['https://app.example.com'] }));
app.delete('/account', sessionAuth, deleteAccountHandler);
app.post('/account/email', sessionAuth, changeEmailHandler);
```

Hono'nun `csrf()` middleware'i, `Origin`'i izinli olmayan form tipi istekleri reddeder; başka origin'lerden gelen JSON istekleri zaten CORS preflight gerektirir, bu yüzden sıkı bir CORS izin listesi önemlidir ([Secret'lar ve Konfigürasyon](secrets-and-configuration.tr.md) dokümanına bakın). Spring Security'de cookie session'ları için CSRF'i açık tutun ve JavaScript uygulamaları için olan rehberini izleyin (token cookie'de, geri header'da gönderilir). `Authorization` header'ındaki bearer token'lar otomatik gönderilmez, bu yüzden CSRF'e açık değildir.

**Nasıl yakalanır:** Backend'in set ettiği her cookie'de `SameSite`, `Secure`, `HttpOnly` olduğunu review'da kontrol edin. Yabancı bir `Origin` ile POST atıp 403 bekleyen bir test ekleyin. `csrf.disable()` ve veri yazan GET route'larını arayın.

## Content-Security-Policy'nin olmaması

**Hata:** Hiç CSP header'ı gönderilmez ya da policy script'ler için `'unsafe-inline'` ve `'unsafe-eval'` içerir; bu da değerinin çoğunu yok eder.

**Neden tehlikeli:** CSP, bir XSS hatası gözden kaçtığında ikinci savunma hattıdır: tarayıcıya hangi script kaynaklarının çalışabileceğini söyler. CSP yoksa enjekte edilen inline script veya herhangi bir domain'den gelen script serbestçe çalışır. Sıkı bir policy ile hata var olsa bile birçok injection başarısız olur.

```nginx
# ❌ no CSP; or a policy that allows everything
add_header Content-Security-Policy "default-src * 'unsafe-inline' 'unsafe-eval'";
```

```nginx
# ✅ Vite SPA served by nginx: scripts only from the same origin
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.example.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" always;
```

Vite production build'i harici script dosyaları üretir; bu yüzden `script-src 'self'` genelde değişiklik gerektirmeden çalışır. Next.js script'leri inline basar ve middleware'de set edilen nonce tabanlı bir policy gerektirir; Next.js CSP rehberini izleyin. Önce `Content-Security-Policy-Report-Only` ile yayına alın, ihlalleri düzeltin, sonra zorunlu hale getirin. nginx kurulumu [Docker ve Nginx Deployment](../frontend/react/docker-nginx-deployment.tr.md) dokümanındadır.

**Nasıl yakalanır:** Deploy sonrası kontrolde production URL'ine `curl -sI` atın. Staging'de tarayıcı konsolunda CSP ihlallerini takip edin.

## `<script>` içine veri enjekte etmek (Next.js)

**Hata:** Sunucu verisi `JSON.stringify` ile bir `<script>` tag'ine yazılır (SEO için JSON-LD, başlangıç state'i) ya da bir server component veritabanı kaydının tamamını bir client component'e geçirir.

**Neden tehlikeli:** `JSON.stringify` `<` karakterini escape etmez. Herhangi bir metin `</script>` içeriyorsa tarayıcı script bloğunu orada bitirir ve kalanını HTML olarak işler; böylece bir ürün adı veya kullanıcı biyografisi XSS'e dönüşür. Ayrıca client component'e geçirilen her prop sayfaya serialize edilir; kullanıcı satırının tamamını geçirmek, şifre hash'i veya iç flag'ler gibi alanları tarayıcıya gönderir.

```tsx
// ❌ unescaped JSON in a script tag; full DB record sent to the client
<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
<ProfileCard user={userRow} />
```

```tsx
// ✅ escape "<" in embedded JSON; pass only the fields the client needs
<script
  type="application/ld+json"
  dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
/>
<ProfileCard user={{ name: userRow.name, avatarUrl: userRow.avatarUrl }} />
```

**Nasıl yakalanır:** `<script>` içinde `dangerouslySetInnerHTML` arayın. Client component prop'larında entity'nin tamamı geçiyor mu diye review yapın; açık DTO tipleri kullanın. Next.js `server-only` paketi ve deneysel taint API'leri, sunucuya özel veriyi işaretlemeye yardım eder.

## Bundle, source map ve loglar üzerinden veri sızdırmak

**Hata:** Production deploy'ları `.map` dosyalarını yayınlar, bundle `VITE_*` değişkenlerinden gelen secret'ları içerir ya da `console.log` token'ları ve API cevaplarını basar.

**Neden tehlikeli:** Public source map'ler herkese orijinal kaynak kodunuzu, yorumları ve iç endpoint adlarını verir; bu da hata bulmayı çok kolaylaştırır. Bundle'a giren her şey public'tir ([Secret'lar ve Konfigürasyon](secrets-and-configuration.tr.md) dokümanına bakın). Konsol çıktısı tarayıcı eklentilerine, paylaşılan ekranlara ve destek ekran görüntülerine açıktır.

```ts
// ❌ vite.config.ts: source maps served publicly; tokens logged
export default defineConfig({ build: { sourcemap: true } });
console.log('login ok', response.data);
```

```ts
// ✅ hidden source maps (uploaded to the error tracker, then deleted from dist); no sensitive logs
export default defineConfig({ build: { sourcemap: 'hidden' } });
if (import.meta.env.DEV) console.debug('login ok');
```

**Nasıl yakalanır:** `vite build` sonrası deploy edilen `dist/` içinde `.map` dosyası ve `sourceMappingURL` yorumu olmadığını kontrol edin. Production kodunda `no-console` gibi bir lint kuralı kullanın (`warn`/`error`'a izin vererek).

## Open redirect

**Hata:** Login'den sonra uygulama kullanıcıyı, nereyi gösterdiğini kontrol etmeden `?returnUrl=` (veya `next`, `redirect`) adresine gönderir.

**Neden tehlikeli:** Saldırgan, `returnUrl`'i kendi sitesini gösteren, sizin gerçek login sayfanıza ait bir link gönderir. Kullanıcı sizin domain'inizi görür, login olur ve ardından şifreyi tekrar veya ödeme bilgilerini isteyen benzer bir sayfaya redirect edilir. OAuth akışlarında open redirect, authorization code veya token sızdırmaya da yol açabilir.

```ts
// ❌ redirect to whatever the URL says
const returnUrl = searchParams.get('returnUrl') ?? '/';
window.location.href = returnUrl;
```

```ts
// ✅ only same-origin paths are allowed
function safeReturnUrl(value: string | null): string {
  if (!value) return '/';
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return '/';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/';
  }
}

navigate(safeReturnUrl(searchParams.get('returnUrl')), { replace: true });
```

`URL` ile parse edip origin'leri karşılaştırmak, basit `startsWith('/')` kontrollerinin kaçırdığı `//evil.example` ve `/\evil.example` gibi yanıltıcı girdileri de yakalar. Sunucu tarafı redirect'ler de aynı kontrolü gerektirir.

**Nasıl yakalanır:** Yardımcı fonksiyonu absolute URL'ler, protocol-relative URL'ler ve `javascript:` değerleriyle unit test edin. Review'da search param'lardan değer alan `window.location` ve `navigate(` kullanımlarını arayın.

## Güvenilmeyen üçüncü taraf script'ler

**Hata:** Analitik, chat widget'ları ve kütüphaneler CDN'den düz `<script src>` ile yüklenir; tag manager üzerinden review'sız yeni tag'ler eklenir.

**Neden tehlikeli:** Üçüncü taraf bir script, sizin kodunuzla aynı güce sahiptir: DOM'u, form girdilerini ve bellekteki token'ları okuyabilir. CDN veya sağlayıcı ele geçirilirse sitenizin her kullanıcısı saldırganın kodunu çalıştırır. Bu, tarayıcıdaki bir supply chain riskidir; [Dependency'ler ve Supply Chain](dependencies-and-supply-chain.tr.md) dokümanına bakın.

```html
<!-- ❌ CDN script without integrity -->
<script src="https://cdn.example.com/lib@1.2.3/lib.min.js"></script>
```

```html
<!-- ✅ pinned version with Subresource Integrity -->
<script
  src="https://cdn.example.com/lib@1.2.3/lib.min.js"
  integrity="sha384-<base64-hash-of-the-file>"
  crossorigin="anonymous"></script>
```

Kütüphaneleri mümkünse npm ile kurun; böylece bundle'a girer ve versiyonu kilitlenir. SRI sadece sabitlenmiş dosyalara uyar; tasarımı gereği değişen script'leri (analitik yükleyicileri) CSP ile sınırlayın, login ve ödeme gibi hassas sayfalardan uzak tutun ve sağlayıcıyı değerlendirin.

**Nasıl yakalanır:** Review'da her harici `<script>`'i ve tag manager tag'ini listeleyin. Hash'i `openssl dgst -sha384 -binary lib.min.js | openssl base64 -A` ile üretin.

## Clickjacking

**Hata:** `frame-ancestors` / `X-Frame-Options` header'ı set edilmediği için uygulama herhangi bir sitede `<iframe>` içine yüklenebilir.

**Neden tehlikeli:** Saldırgan sayfanızı kendi içeriğinin üstüne görünmez şekilde gömer ve kullanıcıyı başka bir şeye tıkladığını sanırken gerçek bir butona (transferi onayla, hesabı sil, yetki ver) tıklamaya kandırır.

```nginx
# ❌ no framing rules; the location block also drops headers set at server level
location / {
  add_header Cache-Control "no-cache";
  try_files $uri /index.html;
}
```

```nginx
# ✅ deny framing (CSP for modern browsers, X-Frame-Options for old ones)
location / {
  add_header Content-Security-Policy "frame-ancestors 'none'" always;
  add_header X-Frame-Options "DENY" always;
  add_header Cache-Control "no-cache";
  try_files $uri /index.html;
}
```

nginx, `add_header`'ları üst seviyeden sadece blok kendi `add_header`'ını tanımlamıyorsa miras alır; bu yüzden header ekleyen her `location`'da güvenlik header'larını tekrarlayın. Uygulamanın bir iş ortağı tarafından gömülmesi gerekiyorsa `'none'` yerine o origin'i `frame-ancestors`'a yazın.

**Nasıl yakalanır:** Her route tipine (HTML, asset'ler) `curl -sI` atıp header'ları kontrol edin. Staging'de sayfayı başka bir origin'den iframe içinde yüklemeyi deneyin.

## Kaynaklar

- [OWASP Top 10 A03:2021 – Injection](https://owasp.org/Top10/A03_2021-Injection/)
- [OWASP Cross Site Scripting Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)
- [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)
- [OWASP Cross-Site Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP HTML5 Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html)
- [OWASP Unvalidated Redirects and Forwards Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html)
- [OWASP Clickjacking Defense Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html)
- [MDN – Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP)
- [MDN – Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity)
- [MDN – Set-Cookie (SameSite, HttpOnly, Secure)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Set-Cookie)
- [DOMPurify](https://github.com/cure53/DOMPurify)
- [Hono – CSRF Protection middleware](https://hono.dev/docs/middleware/builtin/csrf)
- [Spring Security – Cross Site Request Forgery](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html)
