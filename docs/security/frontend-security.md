# Frontend Security

🇬🇧 English | [🇹🇷 Türkçe](frontend-security.tr.md)

This doc covers the security mistakes that most often ship in React + Vite SPAs and Next.js sites. The browser runs code you serve, together with code from CDNs, analytics vendors and user content you render. One injected script can read everything the user can see and call every API the user can call. The frontend is not a security boundary for data, but it decides how easy it is for an attacker to act **as** the user.

## Quick checklist

- [ ] No `dangerouslySetInnerHTML` with untrusted HTML unless it is sanitized (DOMPurify); user-supplied URLs are limited to `http:`/`https:`/`mailto:`.
- [ ] Every permission the UI hides is also enforced by the backend.
- [ ] Refresh tokens are in an `HttpOnly; Secure; SameSite` cookie, not in `localStorage`; the access token lives in memory.
- [ ] Cookie-authenticated state-changing requests are protected against CSRF (SameSite + Origin check or CSRF token).
- [ ] A Content-Security-Policy is set, at least `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`.
- [ ] Data embedded in `<script>` tags (JSON-LD, initial state) is escaped; server components pass only the fields the client needs.
- [ ] Production builds serve no public source maps, contain no secrets and do not log tokens or personal data.
- [ ] Redirect targets from the URL (`?returnUrl=`) are checked to be same-origin.
- [ ] Third-party scripts are few, reviewed, and loaded with Subresource Integrity when served from a CDN.
- [ ] `frame-ancestors 'none'` (or a strict allowlist) prevents clickjacking.

## Rendering untrusted HTML and URLs (XSS)

**Mistake:** User content (comments, rich text, markdown output, CMS data) is rendered with `dangerouslySetInnerHTML`, or a user-supplied link is put straight into `href`.

**Why it is dangerous:** React escapes text in `{}` automatically, so developers assume React apps are XSS-safe. `dangerouslySetInnerHTML` turns that off. Inline event handlers such as `onerror` in the injected HTML run as script in your origin. A `javascript:` URL in `href` runs when the user clicks it. Once script runs, it can read the in-memory token, call the API as the user and change what the page shows (for example a fake login form).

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

Prefer not to render HTML at all: store markdown and render it with a library that does not allow raw HTML. Recent React versions warn about `javascript:` URLs, but do not rely on the framework to block them. Server-side input validation is covered in [Injection and Input](injection-and-input.md).

**How to catch it:** Lint with `react/no-danger` (eslint-plugin-react) so each use needs an explicit disable with a reason. In review, check every `href`, `src` and `window.location` assignment that takes data from the API or the URL.

## Authorization only in the UI

**Mistake:** The "Delete" button is hidden for non-admins and the admin route is guarded in the router, but the API endpoint behind it checks only that the user is logged in.

**Why it is dangerous:** Hidden buttons are not security. Anyone can open DevTools, read the API calls in the bundle and send the request with curl using their own valid token. Route guards and role checks in React are UX only; the server must decide every time.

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

Object-level and function-level authorization are covered in [API Vulnerabilities](api-vulnerabilities.md).

**How to catch it:** For every role-gated screen, write an API test that calls the endpoint with a lower-privileged token and expects 403 or 404. In review, a UI permission check without a matching server check is a blocker.

## Storing tokens in `localStorage`

**Mistake:** Access and refresh tokens are saved to `localStorage` (or a persisted Zustand store) so the user stays logged in after a reload.

**Why it is dangerous:** Any script running on the page can read `localStorage`, so one XSS bug or one compromised third-party script steals a long-lived refresh token, and the attacker can keep using the account from their own machine. An `HttpOnly` cookie cannot be read by JavaScript; XSS can still make requests while the page is open, but it cannot take the token away.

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

Trade-offs: memory + `HttpOnly` cookie needs a silent refresh call on page load and brings CSRF into scope (next section). `localStorage` is simpler and has no CSRF risk, but turns every XSS into account takeover. With SSO (Logto, Keycloak, authentik), use the provider's SDK with authorization code + PKCE, or a backend-for-frontend that keeps tokens server-side. Details: [Authentication and Sessions](authentication-and-sessions.md) and [Choosing Auth](../architecture/technology-selection/auth.md).

**How to catch it:** Search for `localStorage.setItem` and `persist(` near token-related names. After login, open DevTools → Application and check that no refresh token is visible to JavaScript.

## Missing CSRF protection with cookies

**Mistake:** The app moves to cookie-based auth, but state-changing endpoints accept any request that carries the cookie, or Spring Security's CSRF protection is disabled with `csrf.disable()` while sessions are cookie-based.

**Why it is dangerous:** The browser attaches cookies to requests even when another site triggers them. A malicious page can submit a form to your API, and the request runs with the victim's session (change email, transfer, delete). `SameSite=Lax` blocks most cross-site POSTs, but not requests from another subdomain of the same site, and not unsafe GET endpoints.

```mermaid
sequenceDiagram
    participant E as Malicious page
    participant B as Victim's browser
    participant API as API
    E->>B: auto-submitted form to POST /account/email
    B->>API: POST /account/email + session cookie (foreign Origin)
    alt no CSRF protection
        API-->>B: email changed with the victim's session
    else csrf() with an Origin allowlist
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

Hono's `csrf()` rejects form-style requests whose `Origin` is not allowed; JSON requests from other origins already need a CORS preflight, which is why a strict CORS allowlist matters (see [Secrets and Configuration](secrets-and-configuration.md)). In Spring Security, keep CSRF enabled for cookie sessions and follow its guide for JavaScript applications (token in a cookie, sent back in a header). Bearer tokens in the `Authorization` header are not sent automatically, so they are not exposed to CSRF.

**How to catch it:** Review every cookie set by the backend for `SameSite`, `Secure`, `HttpOnly`. Add a test that sends a POST with a foreign `Origin` and expects 403. Search for `csrf.disable()` and GET routes that write data.

## Missing Content-Security-Policy

**Mistake:** No CSP header is sent, or the policy includes `'unsafe-inline'` and `'unsafe-eval'` for scripts, which removes most of its value.

**Why it is dangerous:** CSP is the second line of defense when an XSS bug slips through: it tells the browser which script sources may run. Without it, an injected inline script or a script from any domain runs freely. With a strict policy, many injections fail even though the bug exists.

```nginx
# ❌ no CSP; or a policy that allows everything
add_header Content-Security-Policy "default-src * 'unsafe-inline' 'unsafe-eval'";
```

```nginx
# ✅ Vite SPA served by nginx: scripts only from the same origin
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.example.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" always;
```

A Vite production build emits external script files, so `script-src 'self'` usually works without changes. Next.js inlines scripts and needs a nonce-based policy set in middleware; follow the Next.js CSP guide. Roll out with `Content-Security-Policy-Report-Only` first, fix violations, then enforce. The nginx setup is in [Docker and Nginx Deployment](../frontend/react/docker-nginx-deployment.md).

**How to catch it:** `curl -sI` the production URL in a post-deploy check. Watch the browser console for CSP violations in staging.

## Injecting data into `<script>` (Next.js)

**Mistake:** Server data is written into a `<script>` tag with `JSON.stringify` (JSON-LD for SEO, initial state), or a server component passes a whole database record to a client component.

**Why it is dangerous:** `JSON.stringify` does not escape `<`. If any string contains `</script>`, the browser ends the script block there and parses the rest as HTML, so a product name or user bio becomes an XSS. Separately, every prop passed to a client component is serialized into the page; passing the full user row ships fields like password hashes or internal flags to the browser.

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

**How to catch it:** Search for `dangerouslySetInnerHTML` inside `<script>`. Review client component props for whole entities; use explicit DTO types. Next.js `server-only` and the experimental taint APIs can help mark server-only data.

## Leaking data through the bundle, source maps and logs

**Mistake:** Production deploys publish `.map` files, the bundle contains secrets from `VITE_*` variables, or `console.log` prints tokens and API responses.

**Why it is dangerous:** Public source maps give anyone your original source, comments and internal endpoint names, which makes finding bugs much easier. Anything bundled is public (see [Secrets and Configuration](secrets-and-configuration.md)). Console output is visible to browser extensions, shared screens and support screenshots.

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

**How to catch it:** After `vite build`, check that `dist/` has no `.map` files in the deploy artifact and no `sourceMappingURL` comments. Use a lint rule such as `no-console` (allowing `warn`/`error`) in production code.

## Open redirects

**Mistake:** After login, the app sends the user to `?returnUrl=` (or `next`, `redirect`) without checking where it points.

**Why it is dangerous:** An attacker sends a link to your real login page with `returnUrl` pointing to their own site. The user sees your domain, logs in, and is then sent to a look-alike page that asks for the password again or for payment details. In OAuth flows, open redirects can also leak authorization codes or tokens.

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

Parsing with `URL` and comparing origins also handles tricky inputs like `//evil.example` and `/\evil.example`, which simple `startsWith('/')` checks miss. Server-side redirects need the same check.

**How to catch it:** Unit test the helper with absolute URLs, protocol-relative URLs and `javascript:` values. In review, search for `window.location` and `navigate(` with values from search params.

## Untrusted third-party scripts

**Mistake:** Analytics, chat widgets and libraries are loaded from CDNs with plain `<script src>`, and new tags are added through a tag manager without review.

**Why it is dangerous:** A third-party script runs with the same power as your own code: it can read the DOM, form inputs and in-memory tokens. If the CDN or vendor is compromised, every user of your site runs the attacker's code. This is a supply-chain risk in the browser; see [Dependencies and Supply Chain](dependencies-and-supply-chain.md).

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

Prefer installing libraries through npm so they are bundled and version-locked. SRI fits pinned files only; for scripts that change by design (analytics loaders), limit them with CSP, keep them off sensitive pages like login and payment, and review the vendor.

**How to catch it:** List every external `<script>` and tag-manager tag in review. Generate the hash with `openssl dgst -sha384 -binary lib.min.js | openssl base64 -A`.

## Clickjacking

**Mistake:** The app can be loaded inside an `<iframe>` on any site because no `frame-ancestors` / `X-Frame-Options` header is set.

**Why it is dangerous:** An attacker embeds your page invisibly on top of their own content and tricks the user into clicking a real button (confirm transfer, delete account, grant permission) while they think they are clicking something else.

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

nginx only inherits `add_header` from the parent level if the block defines none of its own, so repeat security headers in every `location` that adds a header. If the app must be embedded by a partner, list that origin in `frame-ancestors` instead of `'none'`.

**How to catch it:** `curl -sI` each route type (HTML, assets) and check the headers. Try to load the page in an iframe from another origin in staging.

## References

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
