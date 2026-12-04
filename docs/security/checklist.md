# Security Checklist

🇬🇧 English | [🇹🇷 Türkçe](checklist.tr.md)

One page to go through before merging a pull request and before a release. Each item links to the document that explains it; the details, the vulnerable and the fixed examples live there.

## Pull request

### Authorization and data access

- [ ] Every endpoint that takes an id checks that the record belongs to the caller (or the caller's tenant), not only that the caller is logged in. → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Every query in a multi-tenant system filters by tenant, ideally enforced in one place (repository layer or row-level security). → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Request bodies bind to dedicated DTOs; fields such as `role`, `tenantId`, `price` or `status` cannot be set by the client. → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Responses go through response DTOs; no entity is serialized as is. → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Admin and role-specific endpoints are denied by default and allowed explicitly. → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Hiding a button is not the only protection: the server enforces the same rule. → [Frontend Security](frontend-security.md), [Mobile Security](mobile-security.md)

### Input

- [ ] Every field in body, query, path and headers is validated on the server with limits. → [Injection and Input Handling](injection-and-input.md)
- [ ] SQL uses parameters; dynamic `ORDER BY` and column names come from an allow-list. → [Injection and Input Handling](injection-and-input.md)
- [ ] File names and paths from users never reach the file system directly; uploads are checked by content, size-limited and not served from the application origin. → [Injection and Input Handling](injection-and-input.md)
- [ ] No shell command is built from user input. → [Injection and Input Handling](injection-and-input.md)
- [ ] Outgoing requests to user-supplied URLs are restricted (SSRF). → [API Vulnerabilities](api-vulnerabilities.md)
- [ ] Lists, uploads, batch sizes and expensive operations have upper limits and rate limits. → [API Vulnerabilities](api-vulnerabilities.md)

### Authentication

- [ ] JWTs are fully verified: pinned algorithm, signature, `exp`, `aud`, `iss`. → [Authentication and Sessions](authentication-and-sessions.md)
- [ ] Passwords are hashed with Argon2id or bcrypt. → [Authentication and Sessions](authentication-and-sessions.md)
- [ ] Login, register and password reset give the same answer whether or not the account exists; brute force is limited. → [Authentication and Sessions](authentication-and-sessions.md)
- [ ] Reset and invite tokens are random, single-use and expire. → [Authentication and Sessions](authentication-and-sessions.md)
- [ ] The JWT payload holds nothing secret or personal: it is signed, not encrypted. → [Authentication and Sessions](authentication-and-sessions.md)

### Frontend and mobile

- [ ] No untrusted HTML through `dangerouslySetInnerHTML` without sanitizing; user-supplied URLs are checked before going into `href`. → [Frontend Security](frontend-security.md)
- [ ] Redirect targets (`returnUrl`) are restricted to the app's own paths. → [Frontend Security](frontend-security.md)
- [ ] No secret in `VITE_*`, `NEXT_PUBLIC_*`, `--dart-define` or app assets. → [Secrets and Configuration](secrets-and-configuration.md), [Mobile Security](mobile-security.md)
- [ ] Mobile tokens live in secure storage, not SharedPreferences; deep link parameters are validated. → [Mobile Security](mobile-security.md)

### Secrets, dependencies and logs

- [ ] No secret, `.env` file or credential in the diff. → [Secrets and Configuration](secrets-and-configuration.md)
- [ ] New dependencies are known, maintained packages; the lockfile is committed; install scripts are approved deliberately. → [Dependencies and Supply Chain](dependencies-and-supply-chain.md)
- [ ] No password, token, full request body or unnecessary personal data in logs; security-relevant actions write an audit log. → [Logging and Monitoring](logging-and-monitoring.md)

## Release

### Production configuration

- [ ] Error responses contain no stack traces, SQL or internal class names. → [Secrets and Configuration](secrets-and-configuration.md)
- [ ] Only `health` (and a harmless `info`) is public; Actuator, pprof and other management endpoints are on an internal port or behind authentication. → [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
- [ ] Swagger UI and the OpenAPI spec are off in production, behind authentication, or limited to the public API. → [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
- [ ] The external endpoint check passes: known debug, docs and file paths (`/actuator/env`, `/debug/pprof`, `/swagger-ui`, `/.git/config`, `/.env`) return 401, 403 or 404. → [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
- [ ] CORS allows only listed origins; security headers (HSTS, `X-Content-Type-Options`, CSP, `frame-ancestors`) are set. → [Secrets and Configuration](secrets-and-configuration.md), [Frontend Security](frontend-security.md)
- [ ] Source maps are not publicly served; no dev server runs in production. → [Exposed Debug and Admin Endpoints](exposed-endpoints.md)
- [ ] No default credentials anywhere (database, broker, admin panels). → [Secrets and Configuration](secrets-and-configuration.md)
- [ ] The app's secrets come from a vault or the environment, not the database; secrets stored per tenant are encrypted. → [Secrets and Configuration](secrets-and-configuration.md)

### Server and containers

- [ ] Database, Redis and broker ports are not published to the internet (bound to `127.0.0.1` or internal Docker networks only). → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] Admin panels (Dokploy, RabbitMQ management, pgAdmin, Grafana) are restricted by IP, VPN or strong authentication. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] SSH accepts keys only; root login is disabled; OS security updates are automatic. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] Containers run as a non-root user, are not privileged, do not mount the Docker socket and have resource limits. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] TLS is valid and HTTP redirects to HTTPS. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] The app connects to the database with a least-privilege user; migrations use a separate role. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] Behind a CDN or proxy, the origin server accepts traffic only from the proxy. → [Infrastructure and Deployment](infrastructure-and-deployment.md)
- [ ] Backups are encrypted, stored off the server and a restore has been tested. → [Infrastructure and Deployment](infrastructure-and-deployment.md)

### Supply chain and monitoring

- [ ] CI installs from the lockfile; GitHub Actions are pinned and the token has least privilege. → [Dependencies and Supply Chain](dependencies-and-supply-chain.md)
- [ ] Known vulnerabilities in dependencies and base images have been reviewed. → [Dependencies and Supply Chain](dependencies-and-supply-chain.md)
- [ ] Alerts exist for authentication failure spikes, rate-limit hits and 5xx spikes; error monitoring scrubs sensitive data. → [Logging and Monitoring](logging-and-monitoring.md)
