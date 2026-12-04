# Authentication and Sessions

🇬🇧 English | [🇹🇷 Türkçe](authentication-and-sessions.tr.md)

This document covers the authentication mistakes that real projects most often ship with: JWTs that are decoded but not verified, refresh tokens that live forever, passwords hashed with a fast hash, login and reset flows that leak which accounts exist, and sessions that survive a password change. Authentication is the front door of every API; a single mistake here turns every other control (authorization, tenant isolation, audit logs) into decoration. Which auth model to choose (framework JWT or Logto/Keycloak/authentik) is decided in [Authentication](../architecture/technology-selection/auth.md); this document is about implementing it without holes.

## Quick checklist

- [ ] Every JWT is verified with a pinned algorithm, and `exp`, `iss` and `aud` are checked; claims are never read from an unverified token.
- [ ] The signing secret is at least 32 random bytes, comes from the environment, and is not committed anywhere.
- [ ] Passwords are hashed with Argon2id or bcrypt; never with MD5/SHA-*, never encrypted.
- [ ] Access tokens live minutes; refresh tokens are opaque, stored hashed, rotated on every use, and reuse revokes the family.
- [ ] Login, register and forgot-password return the same answer (and similar timing) whether the account exists or not.
- [ ] Login and reset endpoints are rate limited per IP and per account.
- [ ] Reset tokens are random (≥ 32 bytes), stored hashed, single-use, expire in minutes, and never leak via `Referer`.
- [ ] Password change, password reset and logout revoke refresh tokens and other sessions.
- [ ] Admin and backoffice accounts require MFA, enforced by the server, not just offered.
- [ ] The JWT payload holds only what authorization needs; nothing secret or personal, because it is signed, not encrypted.

## 1. Reading JWT claims without full verification

**Mistake:** The middleware decodes the token and trusts its claims, or verifies the signature but accepts any algorithm and skips `exp`, `iss` and `aud`.

**Why it is dangerous:** A JWT is just base64; anyone can write one. If the signature is not checked, an attacker edits `sub` or `role` and becomes any user. If the algorithm is not pinned, a verifier can be tricked into accepting `alg: none` or into treating a public key as an HMAC secret (algorithm confusion). Skipping `aud` lets a token issued for one application be replayed against another that shares the same identity provider; skipping `exp` makes stolen tokens valid forever.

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

The same rule in Go with `golang-jwt/jwt/v5`:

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

With Logto, Keycloak or authentik, verify against the provider's JWKS (for example `createRemoteJWKSet` in `jose`, or `spring.security.oauth2.resourceserver.jwt.issuer-uri` in Spring Boot) and still pin `RS256`/`ES256` and check the audience.

**How to catch it:** Search for `decode(`, `jwt-decode`, `ParseUnverified` and `algorithms` in backend code. Write tests that send a token with a wrong signature, `alg: none`, a past `exp`, a foreign `aud` and a foreign `iss`; each must get 401.

## 2. Weak or hard-coded signing secret

**Mistake:** The HMAC secret is a short word (`secret`, the project name) or a literal in the source, the same in every environment.

**Why it is dangerous:** HS256 tokens can be brute-forced offline: an attacker who has one valid token can try candidate secrets on their own machine with no rate limit. Once the secret is found, they mint admin tokens at will. A secret in the repository is readable by everyone who ever had access to the code, CI logs or a leaked image.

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

Use different secrets per environment and plan for rotation (a `kid` header and two active keys). Where several services verify tokens, prefer asymmetric keys (RS256/ES256) so only the issuer holds the private key. Storage and rotation are covered in [Secrets and Configuration](secrets-and-configuration.md).

**How to catch it:** Run a secret scanner (gitleaks, trufflehog) in CI. Fail startup if the secret is missing or short. Never use a default value such as `process.env.JWT_SECRET ?? 'dev'`.

## 3. Storing passwords without a slow hash

**Mistake:** Passwords are stored in plain text, encrypted, or hashed with a fast hash such as MD5, SHA-1 or SHA-256 (with or without a salt).

**Why it is dangerous:** Databases leak through backups, SQL injection and misconfigured dumps. A GPU tries billions of SHA-256 guesses per second, so most real passwords fall within hours, and users reuse them on email and banking. Encryption is worse: whoever gets the key gets every password at once.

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

In Spring Boot use `PasswordEncoderFactories.createDelegatingPasswordEncoder()` (bcrypt by default, prefixes the algorithm so it can be upgraded later) or `Argon2PasswordEncoder`. In Node/Hono use Argon2id (for example `@node-rs/argon2`). Enforce a maximum password length (bcrypt only uses the first 72 bytes) and never log passwords, not even on failed logins.

**How to catch it:** Grep for `md5`, `sha1`, `sha256`, `MessageDigest` and `createHash` near the word `password`. A hash in the database must look like `$2b$...` or `$argon2id$...`.

## 4. Long-lived access tokens and refresh tokens without rotation

**Mistake:** Access tokens live for days or months, or a long-lived refresh token is accepted again and again and never changes.

**Why it is dangerous:** A JWT cannot be revoked once issued; it is valid until `exp`. A token stolen through XSS, a log line, a proxy or a lost phone gives access for its whole lifetime. A refresh token that is never rotated is effectively a permanent password, and there is no way to notice that someone else is using it.

```ts
// ❌ 30-day access token; the same refresh token is valid forever
const accessToken = await sign({ sub: user.id, exp: nowSec() + 30 * 24 * 3600 }, secret, 'HS256')
return c.json({ accessToken, refreshToken: user.refreshToken })
```

The refresh endpoint below rotates the token on every use and treats a reused token as stolen:

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant DB as refresh_tokens
    C->>A: POST /auth/refresh (refresh_token cookie)
    A->>DB: findByHash(sha256(raw))
    alt missing or expired
        A-->>C: 401 UNAUTHENTICATED
    else already used or revoked (reuse)
        A->>DB: revokeFamily(familyId)
        A-->>C: 401 UNAUTHENTICATED
    else valid
        A->>DB: rotate: mark used, store new hash (14 days)
        A-->>C: accessToken (10 min) + new refresh_token cookie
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

Web clients keep the refresh token in an `HttpOnly` cookie, never in `localStorage`; Flutter clients keep it in [secure storage](../mobile/flutter/secure-storage.md).

**How to catch it:** Review token lifetimes in config. Test: use a refresh token twice; the second call must fail, and the token issued by the first call must also stop working.

## 5. User enumeration on login, register and reset

**Mistake:** The API answers differently depending on whether an account exists: "user not found" vs "wrong password", "email already registered", 404 on forgot-password, or a login that is visibly faster for unknown emails.

**Why it is dangerous:** An attacker builds a list of valid accounts from a list of emails, then focuses password spraying and phishing on them. For some products (health, dating, debt collection) just knowing that a person has an account is a privacy breach.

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

For login, return one generic `INVALID_CREDENTIALS` for both cases and still run the password hash comparison against a dummy hash when the user does not exist, so timing is similar. For registration, answer "check your email" and send "you already have an account" to the existing owner instead of returning a 409.

**How to catch it:** For each auth endpoint, compare status, body and response time for an existing and a non-existing email. They must be indistinguishable.

## 6. No brute-force protection

**Mistake:** Login, OTP verification and reset endpoints accept unlimited attempts.

**Why it is dangerous:** Credential stuffing (trying leaked email/password pairs from other sites) succeeds against any account whose owner reused a password. A 6-digit OTP has only one million values and falls quickly without a limit.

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

Prefer a temporary, growing delay over a permanent lockout (a permanent lockout lets anyone lock out any user). Add CAPTCHA after several failures if the product allows it. Identity providers (Keycloak, authentik, Logto) have brute-force detection built in; make sure it is enabled.

**How to catch it:** A test sends 20 wrong passwords and expects 429. Alert on spikes in failed logins (see [Logging and Monitoring](logging-and-monitoring.md)).

## 7. Weak password reset tokens

**Mistake:** The reset token is guessable (sequential ID, timestamp, `Math.random`, short code), stored in plain text, reusable, never expires, or leaks through the `Referer` header of the reset page.

**Why it is dangerous:** A reset token is a password substitute. If it can be guessed, reused or read from a database dump, an analytics service or a proxy log, the account is taken over without knowing the password.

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

The reset page must send `Referrer-Policy: no-referrer` and load no third-party scripts, so the token in the URL is not sent elsewhere. After a successful reset, invalidate all other reset tokens and sessions of that user (see mistake 8).

**How to catch it:** Review how the token is generated (`crypto.randomBytes`, `crypto/rand`, `SecureRandom` only). Test: use a token twice, use it after expiry, request two tokens and use the older one.

## 8. Sessions not revoked on password change or logout

**Mistake:** Logout only deletes the token on the client, and changing or resetting the password leaves existing refresh tokens and sessions valid.

**Why it is dangerous:** A user changes their password exactly because they suspect someone else has access. If the attacker's refresh token still works, the password change achieves nothing. A "logout" that is client-only leaves a working token in a stolen copy.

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

Logout revokes the refresh token on the server and clears the cookie. Access tokens are short-lived so they expire soon; where that is not enough, put a `token_version` (or session ID) in the token and check it on sensitive endpoints. With an identity provider, call its end-session/logout endpoint and revoke its refresh tokens.

**How to catch it:** Test: log in on two clients, change the password on one, then refresh on the other; it must fail.

## 9. No MFA for admin and backoffice accounts

**Mistake:** Admin panels, backoffice tools and support consoles are protected by a password only, or MFA is "available" but not required.

**Why it is dangerous:** One phished or reused admin password exposes every customer's data and every configuration switch. Admin accounts are the most valuable target, and passwords alone do not stop phishing or credential stuffing.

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

With Keycloak, authentik or Logto, make MFA (TOTP or WebAuthn/passkeys) required for the admin group or realm in the provider, and also check the resulting claim (`amr` or `acr`) in the API so a misconfigured flow cannot bypass it. Prefer phishing-resistant factors (WebAuthn) for admins; avoid SMS where possible.

**How to catch it:** List every role that can read other users' data or change configuration, and verify that each one requires MFA. Test that an admin token without the MFA claim gets 403.

## 10. Treating the JWT payload as secret

**Mistake:** Personal data, internal identifiers or secrets go into the JWT payload on the assumption that the token is encrypted.

**Why it is dangerous:** A standard JWT (JWS) is signed, not encrypted. The signature proves the content was not changed; it does not hide it. The payload is base64url and anyone who sees the token can decode it: the browser, a browser extension, a proxy log, an error-monitoring tool, the user. Data in the token also stays there until it expires, even after it changes in the database.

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

Keep claims to the minimum (`sub`, roles or permissions, `iat`, `exp`, plus `iss`/`aud`). If something really has to travel inside the token and stay confidential, use an encrypted token (JWE), but first ask whether the server can look it up instead.

**How to catch it:** Paste a token from a test environment into any JWT decoder and read the payload: everything you see there is public.

## References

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
- Related: [REST API Design Guide](../api/rest/rest-api-design.md) (section 13), [API Vulnerabilities](api-vulnerabilities.md), [Frontend Security](frontend-security.md), [Mobile Security](mobile-security.md)
