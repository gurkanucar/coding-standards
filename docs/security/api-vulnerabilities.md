# API Vulnerabilities

🇬🇧 English | [🇹🇷 Türkçe](api-vulnerabilities.tr.md)

This doc covers the API mistakes that real projects most often ship with, based on the OWASP API Security Top 10 (2023): missing ownership and tenant checks, mass assignment, over-sharing responses, missing function-level checks, unbounded resource use, abusable business flows, SSRF, forgotten endpoints and blind trust in third-party APIs. These bugs pass every functional test because the happy path works; they only show up when someone sends a request the UI never would. Broken authentication (API2) is covered in [authentication-and-sessions](authentication-and-sessions.md) and security misconfiguration (API8) in [secrets-and-configuration](secrets-and-configuration.md) and [infrastructure-and-deployment](infrastructure-and-deployment.md). For the general API rules (validation, status codes, rate limit headers) see the [REST API design guide](../api/rest/rest-api-design.md), sections 9 and 13.

## Quick checklist

- [ ] Every query that loads a record by ID also filters by the owner or by the caller's permissions.
- [ ] The tenant ID comes from the token, and every query is tenant-scoped in the data access layer (helper or row-level security).
- [ ] Request bodies are bound to DTOs with an explicit allowlist of fields; unknown fields are rejected.
- [ ] Responses are built from explicit response types, never by serializing the entity or database row.
- [ ] Authorization is deny-by-default; admin and internal operations have an explicit role check on the server.
- [ ] Every list has a maximum page size, every body a size limit, every request a timeout and a rate limit.
- [ ] Sensitive flows (OTP, signup, coupon, checkout) have per-account limits and database-level uniqueness.
- [ ] Server-side fetches of user-supplied URLs block internal addresses and only allow `https`.
- [ ] Every API version and environment is listed, goes through the same auth middleware and has an owner.
- [ ] Third-party API responses are validated, time-limited and never trusted more than user input.

## Broken object level authorization (BOLA / IDOR)

**Mistake:** The endpoint checks that the caller is logged in, then loads the record by the ID in the URL without checking that it belongs to the caller.

**Why it is dangerous:** This is API1 and the most common API vulnerability. IDs are visible in the URL, in responses and in the browser's network tab. A logged-in user who changes `/orders/1042` to `/orders/1041` reads, edits or deletes someone else's data. Random UUIDs make guessing harder but are not a fix: IDs leak through shared links, logs and other responses.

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

Apply the same rule to update, delete, nested resources (`/orders/42/items/7`: both parent and child must match) and file downloads. When the rule is more than "owner only" (team members, shared records), put it in one function such as `canAccessOrder(user, order)` and call it everywhere.

**How to catch it:** In review, for every route with an `:id`, find the `where` clause and ask "where is the caller in this query?". Add an integration test per resource: user A creates a record, user B requests it and must get 404.

## Missing tenant filter (multi-tenant data leaks)

**Mistake:** In a multi-tenant system, each query has to remember `where tenant_id = ?` by hand, and one query (a report, a search, an export, a background job) forgets it.

**Why it is dangerous:** One missing filter shows company A's invoices to company B. It is often a list or search endpoint, so the leak is a whole table, not one record. It also tends to happen in code added later: a new admin report, a CSV export, a job that sends emails.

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

The fix has two layers: the tenant comes only from the verified token, and row-level security filters even a query that forgets it:

```mermaid
flowchart LR
    T["Verified token"] --> M["Auth middleware<br/>auth.TenantID(ctx)"]
    M --> W["withTenant<br/>set_config('app.tenant_id')"]
    W --> Q["SELECT ... FROM invoices"]
    Q --> P["RLS policy tenant_isolation"]
    P --> R["Only the caller's tenant rows"]
    X["tenantId in URL or body"] -. "never used" .-x M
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

The application must connect with a role that is not a superuser and has no `BYPASSRLS`; those roles skip policies. Migrations can use a separate owner role. If you don't use RLS, enforce the filter in one place (a repository base class, a Hibernate filter, a query helper) instead of in every query.

**How to catch it:** Seed two tenants in integration tests and assert that every list, search and export endpoint returns only the caller's tenant. Grep for queries on tenant-owned tables without `tenant_id`. Never accept `tenantId` from the URL or body (see the REST guide, section 13).

## Mass assignment

**Mistake:** The request body is bound directly to the entity or passed straight to `update(...)`, so the client can set any field, including ones the UI never shows.

**Why it is dangerous:** This is half of API3. A user adds `"role": "ADMIN"`, `"emailVerified": true`, `"balance": 99999` or `"tenantId": "<other>"` to a profile update, and the server saves it. Nothing in the UI hints at the attack; the attacker only needs to guess field names, which the API's own responses usually reveal.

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

Also make unknown fields an error instead of silently ignoring them: in Spring set `spring.jackson.deserialization.fail-on-unknown-properties=true`, in zod use `z.object({...}).strict()`, in Go use `json.Decoder.DisallowUnknownFields()`. Rejection makes probing visible in logs.

**How to catch it:** Flag any controller that accepts an entity class or a `Map` as `@RequestBody`, or any `update(table).set(body)`. Test: send a body with `role` or `tenantId` and assert 400/422 and that the stored value did not change.

## Excessive data exposure

**Mistake:** The endpoint serializes the whole entity or database row and relies on the frontend to show only some fields.

**Why it is dangerous:** This is the other half of API3. The browser's network tab shows everything: password hashes, internal notes, other users' emails, feature flags, cost prices. Hiding a field in the UI is not access control; anyone can call the API directly.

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

Define one response type per use case (`PublicProfile`, `MyProfile`, `AdminUserView`) rather than one type with fields that are "sometimes" filled. Errors count too: stack traces and SQL messages in error bodies are data exposure.

**How to catch it:** Ban `select *` in handlers and ban returning entities from controllers (an ArchUnit rule in Spring works well). Snapshot-test response bodies so a new column does not appear in the API unnoticed.

## Broken function level authorization

**Mistake:** Admin or internal operations are protected only by being hidden in the UI, or only some HTTP methods on a path have a role check.

**Why it is dangerous:** This is API5. A normal user who finds `/api/admin/users` in the JavaScript bundle, or who tries `DELETE` on a path where only `GET` is allowed for them, gets admin powers. Admin routes are easy to find: they are in the frontend code, in the OpenAPI document and in predictable paths.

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

Keep role checks (can this kind of user do this?) separate from object checks (can this user touch this record?); you need both. With an SSO provider (Keycloak, Logto, authentik), map its roles to authorities in one place and test that mapping. See [authentication-and-sessions](authentication-and-sessions.md).

**How to catch it:** Keep a route-by-role matrix and turn it into a test: call every route with a normal user token and assert 403 for admin routes. Use `@WebMvcTest` with `@WithMockUser(roles = "USER")` in Spring.

## Unrestricted resource consumption

**Mistake:** The API accepts any page size, any body size, any number of items in a batch and any number of requests per minute.

**Why it is dangerous:** This is API4. `?size=1000000` makes the database and JSON serializer do enormous work; a large upload fills memory or disk; an endpoint that sends SMS or calls a paid API runs up a bill. One client can take down a small VPS for everyone without any "hack" at all.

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

Add rate limits per user or API key, with a lower quota for expensive operations (export, report, AI calls, SMS). In Go, `github.com/go-chi/httprate` provides chi middleware; in Spring, a filter with Bucket4j is common; a reverse proxy limit in front of the app is a good extra layer. Also set database statement timeouts and limit GraphQL depth if you use it.

**How to catch it:** For each endpoint, write down the maximum work a single request can cause. Review every `limit`, upload and batch for a hard maximum. Load-test the expensive endpoints before launch.

## Unrestricted access to sensitive business flows

**Mistake:** A flow that has business value (buying limited stock, redeeming a coupon, sending an OTP, signing up, posting a review) is protected technically but not against being automated or repeated.

**Why it is dangerous:** This is API6. Nothing is "broken" in the code, yet a script buys all the tickets, creates thousands of trial accounts, redeems a one-time coupon a hundred times by sending parallel requests, or triggers SMS to premium numbers at your cost. The damage is financial and reputational.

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

For each sensitive flow, decide the business limit (per account, per phone number, per card, per day) and enforce it on the server. Combine it with rate limits, a cool-down between OTP sends, a CAPTCHA or proof-of-work on anonymous flows, and alerts on unusual volume.

**How to catch it:** List the flows that cost money or give value, and ask "what happens if a script does this 10,000 times, or 50 times in parallel?". Test with concurrent requests, not only sequential ones.

## Server-side request forgery (SSRF)

**Mistake:** The server fetches a URL supplied by the user (webhook target, image import, link preview, PDF from HTML) without restricting where it may connect.

**Why it is dangerous:** This is API7. The request leaves from inside your network, so it can reach what the attacker cannot: the cloud metadata endpoint (credentials), the database admin panel, Docker or Dokploy APIs, RabbitMQ management, other containers on the internal network. Redirects and DNS tricks make a simple hostname check useless.

```go
// ❌ Fetches anything, including http://127.0.0.1 and internal service names
func importImage(w http.ResponseWriter, r *http.Request) {
	resp, err := http.Get(r.URL.Query().Get("url"))
	// ...
}
```

The safe client checks every connection, including each redirect hop:

```mermaid
flowchart TD
    U["User-supplied url"] --> S{"https and<br/>hostname set?"}
    S -- no --> E1["422 invalid url"]
    S -- yes --> D["Dial: check resolved IP<br/>(denyInternal)"]
    D --> I{"loopback, private,<br/>link-local, multicast<br/>or unspecified?"}
    I -- yes --> E2["destination not allowed"]
    I -- no --> F["Fetch (10s timeout)"]
    F --> R{"redirect?"}
    R -- "https, fewer than 3" --> D
    R -- "otherwise" --> E3["redirect not allowed"]
    R -- no --> OK["Check status and Content-Type,<br/>read at most N bytes"]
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

The helpers above do not cover every special range (for example `100.64.0.0/10`); add ranges your network uses. When the set of destinations is known (a partner list), use an allowlist of hostnames instead. Never return the raw fetched body or error to the client.

**How to catch it:** Search for HTTP clients whose URL comes from request data or the database. Test with `localhost`, an internal service name and a URL that redirects to an internal address; all must fail. See the [OWASP SSRF cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Improper inventory management

**Mistake:** Old API versions, debug routes, staging environments and API docs stay reachable after everyone has forgotten them, and they don't get the fixes the current version gets.

**Why it is dangerous:** This is API9. The attacker skips your hardened `/v2` and uses `/v1`, which still has the old BOLA bug and no rate limit, or a `staging.` subdomain connected to a copy of production data. You cannot protect endpoints you don't know you have.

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

Keep a list of every API, version, environment and host, with an owner and a retirement date. Disable or protect API docs in production (for springdoc: `springdoc.api-docs.enabled=false` and `springdoc.swagger-ui.enabled=false` in the prod profile). Staging must not hold real personal data.

**How to catch it:** Generate the route list in CI (`chi.Walk` in Go, the actuator `mappings` endpoint in Spring during tests) and diff it against the OpenAPI contract; unknown routes fail the build. Periodically check DNS and the reverse proxy for forgotten hosts.

## Unsafe consumption of third-party APIs

**Mistake:** Data from a partner, payment provider or other internal service is trusted blindly: no timeout, no status check, no schema validation, and the values flow into queries, HTML or business decisions.

**Why it is dangerous:** This is API10. If the third party is compromised, misconfigured or just slow, your API inherits the problem: injection through "trusted" fields, a hanging request pool, a payment marked as paid because a field was missing, or a redirect that sends your API key to another host.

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

Only call third parties over HTTPS, verify webhook signatures before using the payload, and add a circuit breaker or fallback for providers you depend on. Treat responses from your own other services the same way when they are owned by another team.

**How to catch it:** In review, every outbound call needs a timeout, a status check and a schema. Test the failure paths with a mock server: slow response, 500, malformed JSON, missing fields.

## References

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
