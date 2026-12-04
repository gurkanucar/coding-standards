# Security

🇬🇧 English | [🇹🇷 Türkçe](README.tr.md)

The vulnerabilities real projects most often ship with, and how to avoid them on our stack (Hono, chi, Spring Boot, React, Flutter, Docker Compose). Every document shows each mistake with a vulnerable and a fixed example, explains why it is dangerous and how to catch it in review or tests.

## The 15 most overlooked mistakes

1. **Checking that the user is logged in, but not that the record is theirs** (BOLA/IDOR): `GET /orders/42` returns another customer's order. → [API Vulnerabilities](api-vulnerabilities.md)
2. **A missing tenant filter** in one query of a multi-tenant system. → [API Vulnerabilities](api-vulnerabilities.md)
3. **Binding the request body straight into the entity** (mass assignment): `{"role": "ADMIN"}` is accepted. → [API Vulnerabilities](api-vulnerabilities.md)
4. **JWTs that are not fully verified**: algorithm not pinned, `exp`/`aud`/`iss` not checked, a weak or hard-coded secret. → [Authentication and Sessions](authentication-and-sessions.md)
5. **Login, register and reset flows that reveal whether an account exists**, and no brute-force limit. → [Authentication and Sessions](authentication-and-sessions.md)
6. **Building SQL with strings**, especially dynamic `ORDER BY` and column names. → [Injection and Input Handling](injection-and-input.md)
7. **File paths and uploads taken from the user**: path traversal, type checked by extension, uploads served from the app. → [Injection and Input Handling](injection-and-input.md)
8. **Secrets committed to Git**, and deleting the file instead of rotating the secret. → [Secrets and Configuration](secrets-and-configuration.md)
9. **Believing `VITE_*`, `NEXT_PUBLIC_*` or `--dart-define` values are secret**: everything in a frontend bundle or app binary is public. → [Secrets and Configuration](secrets-and-configuration.md), [Mobile Security](mobile-security.md)
10. **Debug, admin and API docs endpoints open to the internet**: Actuator `/env` and `/heapdump` leak configuration and memory, pprof dumps goroutines and heap, Swagger UI maps every endpoint. → [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
11. **Rendering untrusted HTML or URLs in React** (`dangerouslySetInnerHTML`, `javascript:` links) without a Content-Security-Policy. → [Frontend Security](frontend-security.md)
12. **Security that exists only in the UI or the app**: hidden buttons, client-side price or role checks. → [Frontend Security](frontend-security.md), [Mobile Security](mobile-security.md)
13. **Database, Redis or RabbitMQ ports published to the internet**; Docker's published ports bypass `ufw`. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
14. **Backups that are unencrypted, kept on the same server or never restore-tested.** → [Infrastructure and Deployment](infrastructure-and-deployment.md)
15. **Logging passwords, tokens and full request bodies**, and no audit log or alert for security events. → [Logging and Monitoring](logging-and-monitoring.md)

## Documents

1. [API Vulnerabilities](api-vulnerabilities.md)
2. [Authentication and Sessions](authentication-and-sessions.md)
3. [Injection and Input Handling](injection-and-input.md)
4. [Secrets and Configuration](secrets-and-configuration.md)
5. [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
6. [Frontend Security](frontend-security.md)
7. [Mobile Security](mobile-security.md)
8. [Infrastructure and Deployment](infrastructure-and-deployment.md)
9. [Dependencies and Supply Chain](dependencies-and-supply-chain.md)
10. [Logging and Monitoring](logging-and-monitoring.md)
11. [Security Checklist](checklist.md): one page to go through before a pull request and before a release
