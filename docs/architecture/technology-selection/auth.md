# Authentication

🇬🇧 English | [🇹🇷 Türkçe](auth.tr.md)

This document covers where user authentication lives: inside the application or in a separate identity provider. Small projects use the **framework's own auth** with a JWT access token and refresh token rotation. Medium and large projects that need SSO, social login or several applications sharing one login use an identity provider: **Logto, Keycloak or authentik**. Authorization (who can do what) stays in the application in both cases.

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small | Framework's own auth: JWT access token + refresh token rotation | One app, one user table; an extra service adds more than it saves. |
| Medium | Framework's own auth; identity provider (Logto, Keycloak or authentik) when SSO, social login or many apps are needed | Login moves out of the app only when several clients or login methods need it. |
| Large | Identity provider (Logto, Keycloak or authentik) | Many apps and teams need one central login, SSO and federation. |

## Default choice and why

For a single application, the framework's own auth is simpler: users live in the application's database, there is no second service to run, and the login flow is fully under your control. The building blocks:

- **Spring Boot:** Spring Security (resource server support for JWT).
- **Hono:** the built-in JWT middleware and helpers.
- **chi:** a JWT middleware such as `go-chi/jwtauth`.

The token model:

- **Access token:** a short-lived JWT (minutes), sent as `Authorization: Bearer ...`, verified without a database lookup.
- **Refresh token:** long-lived, opaque, stored **hashed** in the database. Each use issues a new refresh token and invalidates the old one (**rotation**). If an already-used refresh token is presented again, the whole token family is revoked (reuse detection), because it means the token was stolen.
- **Web clients:** the refresh token goes in an `HttpOnly`, `Secure`, `SameSite` cookie, never in `localStorage`. Mobile clients keep it in the platform's secure storage.
- **Passwords:** hashed with a slow, salted algorithm (Argon2id or bcrypt). Never encrypted, never logged.

When the need for SSO, social login or several applications appears, the login moves to an identity provider. The applications then validate the provider's tokens (OIDC) instead of issuing their own.

## Options

### Framework's own auth (JWT + refresh token rotation)

- **When to choose it:** one application (possibly with a web and a mobile client), email/password login, no SSO requirement.
- **Signals it is enough:** a single user base; no other application needs the same login; no customer demands SAML/OIDC SSO.
- **Trade-offs:** you own password reset, email verification, lockout, rate limiting on login, and later 2FA. Each of these is small, but they add up. Social login is possible but every provider is extra code.
- **Running cost:** none beyond the application and its database.

### Logto

- **When to choose it:** customer-facing products (B2C or B2B SaaS) that want a modern, ready login experience, social login and organizations (multi-tenancy) with little setup.
- **Signals:** you need social login and passwordless quickly; you want good SDKs for SPA, mobile and backend frameworks; you prefer a TypeScript/Node.js service.
- **Trade-offs:** younger than Keycloak; fewer enterprise federation features. Offered both as open source (self-hosted) and as a hosted cloud service.
- **Running cost:** light. A Node.js service plus a PostgreSQL database, easy to run with Docker Compose.

### Keycloak

- **When to choose it:** enterprise environments: SAML and OIDC, LDAP/Active Directory federation, identity brokering to other providers, fine-grained policies, many realms and clients.
- **Signals:** customers or internal IT require SAML or AD integration; many internal applications must share one login; the project already runs on the Java/Spring stack.
- **Trade-offs:** the most mature and feature-complete of the three, but also the heaviest and most complex to configure. Customizing login pages requires its theming system. Upgrades must be planned.
- **Running cost:** higher. A Java (Quarkus-based) service that needs noticeably more memory, plus a database (PostgreSQL).

### authentik

- **When to choose it:** self-hosted environments where many tools need one login, including applications **without their own auth**, which authentik can protect through its proxy (forward auth) provider.
- **Signals:** a mix of in-house apps and third-party tools (dashboards, admin panels) behind one SSO; LDAP-compatible access is needed for legacy tools; flexible, visually designed login flows are useful.
- **Trade-offs:** very flexible, but the flow/stage model takes time to learn. Fewer ready SDKs for embedding login in customer-facing apps than Logto; standard OIDC libraries work.
- **Running cost:** moderate. A Python server and worker plus PostgreSQL; outposts (proxy, LDAP) are extra containers.

**In short:** Logto for customer-facing products, Keycloak for enterprise and SAML/AD-heavy environments, authentik for self-hosted SSO across many tools and apps without their own auth.

## Example scenarios

These are example scenarios, not real projects.

- **Scenario:** internal admin panel for a small business. **Scale:** Small. **Constraints:** one app, a handful of users, a single server. **Choice:** framework's own auth with JWT + refresh token rotation. **Why:** no SSO need; an identity provider would be the most complex part of the system.
- **Scenario:** B2B SaaS with a web app and a Flutter app, customers asking for "Sign in with Google". **Scale:** Medium. **Constraints:** small team, organizations per customer. **Choice:** Logto. **Why:** social login, organizations and SDKs out of the box, light to run.
- **Scenario:** enterprise product sold to companies that require login with their Active Directory and SAML. **Scale:** Large. **Constraints:** Spring Boot stack, many client applications. **Choice:** Keycloak. **Why:** SAML, LDAP/AD federation and identity brokering are its core strengths.
- **Scenario:** a company running several in-house apps plus third-party tools (monitoring, wiki, admin UIs). **Scale:** Medium. **Constraints:** some tools have no login of their own. **Choice:** authentik. **Why:** one SSO for everything, with forward auth protecting tools that cannot do OIDC.

## When to move to the next tier

Move from the framework's own auth to an identity provider when one of these appears:

- A second application (another product, an admin tool, a partner portal) must use the same accounts.
- Customers require SSO (OIDC or SAML) with their own identity system.
- Social login, passwordless or 2FA requirements grow beyond a provider or two.
- Security or compliance reviews ask for central session management, audit of logins and account lockout policies.

Migration path:

1. Pick the provider and run it next to the app (Docker Compose, see [deployment.md](deployment.md)).
2. Import users. Most providers can import password hashes; if not, migrate on next login or require a password reset.
3. Switch the app to validate the provider's OIDC tokens (issuer, audience, signature through JWKS).
4. Keep a stable internal user ID in the application and map it to the provider's subject (`sub`), so domain data does not depend on the provider.
5. Remove the old login endpoints once all clients use the new flow.

## Anti-patterns

- Long-lived access tokens (days or weeks) with no refresh token.
- Refresh tokens stored in plain text, or reused without rotation.
- Storing tokens in `localStorage` in web apps.
- Writing your own password hashing or JWT signing code instead of using the framework's.
- Putting authorization rules (roles, permissions per tenant) only in the identity provider and not checking them in the application.
- Running Keycloak for a single app with email/password login.
- Using the identity provider's user ID as the primary key of domain tables.
- Building custom SSO or SAML handling instead of using an identity provider.
