# Infrastructure and Deployment

🇬🇧 English | [🇹🇷 Türkçe](infrastructure-and-deployment.tr.md)

This doc covers the mistakes that most often make a Docker Compose deployment on a VPS (with or without Dokploy)
easy to break into or easy to lose: databases and admin panels reachable from the internet, weak SSH, containers
with host-level power, missing TLS, untested backups, unpatched systems, unpinned images and no resource limits.
Application code can be flawless and still be exposed by one published port. Automated scanners find open
PostgreSQL, Redis, RabbitMQ and admin ports within hours of a server going online, so these defaults matter from the
first deploy. Platform choice itself is in [deployment](../architecture/technology-selection/deployment.md).

## Quick checklist

- [ ] Databases, Redis and RabbitMQ have no published ports, or are bound to `127.0.0.1`; checked from outside.
- [ ] Firewall rules are verified from outside, knowing that Docker-published ports bypass `ufw`.
- [ ] Admin panels (Dokploy, RabbitMQ management, pgAdmin, Grafana) are reachable only via VPN/SSH tunnel or an IP allowlist, with non-default credentials.
- [ ] SSH: key-only login, no root login, checked with `sshd -T`.
- [ ] Containers run as a non-root user, never `privileged`, and never mount the Docker socket.
- [ ] Every public endpoint is HTTPS with automatic renewal, HTTP redirects to HTTPS, HSTS is set.
- [ ] Backups are encrypted, stored off the server, and a restore is tested on a schedule.
- [ ] OS security updates are installed automatically; reboots are planned.
- [ ] Images are pinned to a version (or digest) and updated through reviewed PRs, with image scanning.
- [ ] Every service has memory/CPU limits and log rotation.
- [ ] The app connects to the database with a least-privilege user (no superuser, no DDL); migrations use a separate role.
- [ ] Behind a CDN or proxy, the origin accepts traffic only from the proxy, and its IP has not leaked.

## Databases and brokers published to the internet

**Mistake:** PostgreSQL, Redis or RabbitMQ get a `ports:` entry ("so I can connect from my laptop") and the team
assumes `ufw` blocks it.

**Why it is dangerous:** `"5432:5432"` publishes on `0.0.0.0`, every interface. Docker writes its own iptables rules
for published ports, and that traffic is forwarded to the container before `ufw`'s rules are evaluated, so
`ufw deny 5432` does not block it. Scanners then try default and weak passwords, and an unauthenticated Redis is a
full data leak and often more. The same applies to RabbitMQ's AMQP port and Kafka.

```yaml
# ❌ reachable from the whole internet, ufw or not
services:
  postgres:
    image: postgres:17
    ports:
      - "5432:5432"
  redis:
    image: redis:7
    ports:
      - "6379:6379"   # no password either
```

In the fixed setup, only the app is reachable; the data services sit on an internal network:

```mermaid
flowchart LR
    I["Internet"] -- "web network" --> A["api"]
    A -- "backend network" --> PG["postgres"]
    A -- "backend network" --> R["redis"]
    I -. "no published ports" .-x PG
    I -. "no published ports" .-x R
```

```yaml
# ✅ no published ports; the app reaches them by service name on a private network
services:
  api:
    networks: [backend, web]
  postgres:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/pg_password
    secrets: [pg_password]
    networks: [backend]
  redis:
    image: redis:7
    command: ["redis-server", "--requirepass", "${REDIS_PASSWORD}"]
    networks: [backend]

networks:
  backend:
    internal: true    # no route to or from the outside
  web: {}

secrets:
  pg_password:
    file: ./secrets/pg_password.txt
```

If you need a port for local tools, bind it to loopback (`"127.0.0.1:5432:5432"`) and connect through an SSH tunnel
(`ssh -L 5432:127.0.0.1:5432 deploy@server`). In Dokploy, services in the same project talk over its Docker network;
do not add "external port" to a database unless it is temporary and restricted. Add a provider-level firewall
(Hetzner Cloud Firewall, AWS security group and similar) in front of the VPS: it filters before Docker's rules.
Credential handling is covered in [secrets-and-configuration](secrets-and-configuration.md).

**How to catch it:** `docker ps --format '{{.Names}} {{.Ports}}'` and look for `0.0.0.0:` or `[::]:`. Scan your own
server from another machine (`nmap -Pn <server-ip>`) after every infrastructure change.

## Admin panels exposed without restriction

**Mistake:** The Dokploy dashboard, RabbitMQ management (15672), pgAdmin, Grafana, Traefik dashboard or similar tools
are reachable from the internet, sometimes with default credentials (`guest`/`guest`, `admin`/`admin`).

**Why it is dangerous:** These panels are remote control. Dokploy can deploy any container on the server, which is
root on the host; pgAdmin has database credentials; RabbitMQ management can read and publish messages. A weak or
default password, or the next vulnerability in the panel itself, is all an attacker needs.

```yaml
# ❌ management UI on every interface with the image's default user
services:
  rabbitmq:
    image: rabbitmq:4-management
    ports:
      - "15672:15672"
```

```yaml
# ✅ management UI only on loopback (reach it via SSH tunnel), real credentials
services:
  rabbitmq:
    image: rabbitmq:4-management
    environment:
      RABBITMQ_DEFAULT_USER: ${RABBITMQ_USER}
      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_PASSWORD}
    ports:
      - "127.0.0.1:15672:15672"
    networks: [backend]
```

When a panel must be on a domain, put it behind Traefik with an IP allowlist and SSO (forward auth with Logto,
Keycloak or authentik), or behind a VPN (WireGuard, Tailscale), and enable 2FA where the tool supports it.

```yaml
# ✅ Traefik v3 labels: HTTPS only, office/VPN IPs only
labels:
  - traefik.http.routers.grafana.rule=Host(`grafana.example.com`)
  - traefik.http.routers.grafana.entrypoints=websecure
  - traefik.http.routers.grafana.tls.certresolver=letsencrypt
  - traefik.http.middlewares.admin-only.ipallowlist.sourcerange=203.0.113.10/32,100.64.0.0/10
  - traefik.http.routers.grafana.middlewares=admin-only
```

For the Dokploy dashboard itself, serve it on a domain with HTTPS, use a strong password (and 2FA if your version offers it), and make sure its
raw port is not reachable from outside (provider firewall, since `ufw` does not cover Docker ports).

**How to catch it:** Keep a list of every admin UI and its access path. From an external network, try each panel's
port and domain; a login page you can see is already too much exposure for most panels.

## SSH with password or root login

**Mistake:** The VPS keeps the provider defaults: root login allowed, password authentication on, sometimes the
initial root password still in use.

**Why it is dangerous:** Every public SSH port receives constant password-guessing traffic. One weak or reused
password gives a root shell, and from there every container, secret and backup on the server.

```text
# ❌ /etc/ssh/sshd_config (or a cloud-init drop-in that still enables passwords)
PermitRootLogin yes
PasswordAuthentication yes
```

```text
# ✅ /etc/ssh/sshd_config.d/00-hardening.conf
# sshd uses the first value it reads, and drop-ins are read in name order, so "00-" wins
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers deploy
```

Create a non-root `deploy` user with sudo and an SSH key first, apply the config with `sudo sshd -t && sudo
systemctl reload ssh`, and keep your current session open until a new login works. Use ed25519 keys, one per person,
and remove keys when people leave. Optionally restrict port 22 to known IPs in the provider firewall or reach SSH
only over a VPN.

**How to catch it:** `sudo sshd -T | grep -Ei 'permitrootlogin|passwordauthentication|kbdinteractive'` shows the
effective values. From outside, `ssh -o PreferredAuthentications=password root@<server-ip>` should be refused.

## Containers running as root, privileged or with the Docker socket

**Mistake:** Application containers run as root (the default), some run with `privileged: true`, and some mount
`/var/run/docker.sock` "to read container stats".

**Why it is dangerous:** A remote code execution bug in the app then runs as root inside the container, which makes
container escape and tampering much easier. `privileged: true` removes most isolation. Access to the Docker socket is
root on the host: anyone who can talk to it can start a container that mounts `/`. One vulnerable dependency becomes
a full server takeover.

```yaml
# ❌ root user, full privileges, host control through the socket
services:
  api:
    image: registry.example.com/api:1.4.2
    privileged: true
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
```

```dockerfile
# ✅ Dockerfile: run as an unprivileged user
FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node . .
USER node
CMD ["node", "dist/server.js"]
```

```yaml
# ✅ compose: drop privileges the app does not need
services:
  api:
    image: registry.example.com/api:1.4.2
    user: "1000:1000"
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
```

Dokploy and Traefik themselves need the socket; that is a known trade-off of the platform, so keep them updated and
their dashboards restricted. Do not give the socket to application containers. If a tool must read container
information, put a read-only socket proxy in between that allows only the endpoints it needs.

**How to catch it:** In review, `privileged`, `docker.sock`, `network_mode: host`, `pid: host` and a missing `USER`
in a Dockerfile need a written reason. `docker inspect --format '{{.Name}} {{.Config.User}}' $(docker ps -q)` shows
containers running as root (empty user).

## TLS missing or misconfigured

**Mistake:** The app or API is served over plain HTTP, HTTP is not redirected, certificates are renewed by hand (and
expire), or services talk over plain connections between servers.

**Why it is dangerous:** Without TLS, login requests, tokens and cookies cross every network in clear text and can be
changed in transit. An expired certificate is an outage, and teaches users to click through warnings. A database
connection between two VPSs over the internet without TLS leaks credentials and data.

```yaml
# ❌ only the HTTP entrypoint; no certificate, no redirect
labels:
  - traefik.http.routers.api.rule=Host(`api.example.com`)
  - traefik.http.routers.api.entrypoints=web
```

```yaml
# ✅ HTTPS with automatic certificates, HTTP redirected, HSTS on
labels:
  - traefik.http.routers.api.rule=Host(`api.example.com`)
  - traefik.http.routers.api.entrypoints=websecure
  - traefik.http.routers.api.tls.certresolver=letsencrypt
  - traefik.http.routers.api.middlewares=hsts
  - traefik.http.middlewares.hsts.headers.stsSeconds=31536000
  - traefik.http.middlewares.hsts.headers.stsIncludeSubdomains=true
  - traefik.http.routers.api-http.rule=Host(`api.example.com`)
  - traefik.http.routers.api-http.entrypoints=web
  - traefik.http.routers.api-http.middlewares=to-https
  - traefik.http.middlewares.to-https.redirectscheme.scheme=https
```

In Dokploy, add the domain with HTTPS and the Let's Encrypt provider and it generates the equivalent configuration;
the resolver name must match your Traefik setup. For database connections that leave the host, require TLS on the
client (`sslmode=verify-full` for PostgreSQL). Browser-side headers (CSP and others) are covered in
[frontend-security](frontend-security.md).

**How to catch it:** `curl -I http://api.example.com` must redirect; `curl -I https://api.example.com` must show
`strict-transport-security`. Monitor certificate expiry, and test public endpoints with an external TLS scanner
after setup changes.

## Backups unencrypted, untested or on the same server

**Mistake:** A cron job writes `pg_dump` files to a folder on the same VPS, unencrypted, and nobody has ever restored
one.

**Why it is dangerous:** A disk failure, a deleted server, ransomware or an attacker with root takes the database and
its backups together. Unencrypted dumps copied to a bucket are a full data leak if the bucket or its credentials
leak. A backup that was never restored is a guess: the job may be failing silently, missing a database or producing
a dump that does not load.

```bash
# ❌ same disk, plain text, no retention, never verified
pg_dump "$DATABASE_URL" > /var/backups/db.sql
```

A backup leaves the server encrypted, and a scheduled job proves it can be restored:

```mermaid
flowchart LR
    subgraph prod["Production server"]
        D["pg_dump --format=custom"] --> E["age -r (public key)"]
    end
    E --> S3[("S3 bucket<br/>write, no delete")]
    subgraph test["Scheduled restore test"]
        X["age -d (key not on prod)"] --> R["pg_restore into<br/>throwaway database"]
        R --> Q["Sanity query"]
    end
    S3 --> X
```

```bash
# ✅ compressed custom format, encrypted with a public key, streamed off the server
set -euo pipefail
pg_dump --format=custom "$DATABASE_URL" \
  | age -r "$BACKUP_AGE_RECIPIENT" \
  | aws s3 cp - "s3://example-backups/db/$(date -u +%Y%m%dT%H%M%SZ).dump.age"
```

```bash
# ✅ scheduled restore test into a throwaway database, with a sanity query
aws s3 cp "s3://example-backups/db/$LATEST" - \
  | age -d -i /secure/backup-key.txt \
  | pg_restore --no-owner --dbname "$RESTORE_TEST_URL"
psql "$RESTORE_TEST_URL" -c "select count(*) from orders"
```

The decryption key is not stored on the production server, and the bucket credentials on the server can write but
not delete (or the bucket has object lock / versioning). Dokploy's built-in database backups to an S3 destination are
fine; you still need encryption at the destination and restore tests. Keep the restore steps in a runbook and record
how long a restore takes.

**How to catch it:** Alert when the newest backup is older than expected. Run the restore test at least monthly and
treat a failed restore as an incident.

## No OS security updates

**Mistake:** The VPS is set up once and never patched; kernel, OpenSSH, OpenSSL and Docker Engine stay at the
versions from the install day.

**Why it is dangerous:** Public vulnerabilities in internet-facing packages are scanned for quickly after
disclosure. An unpatched OpenSSH or a container runtime escape bug turns a small foothold into a full compromise,
and the fix was usually available for weeks.

```text
# ❌ /etc/apt/apt.conf.d/20auto-upgrades with automatic updates off
APT::Periodic::Update-Package-Lists "0";
APT::Periodic::Unattended-Upgrade "0";
```

```text
# ✅ security updates installed every day by unattended-upgrades
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
```

Install it with `sudo apt install unattended-upgrades` and enable it with
`sudo dpkg-reconfigure --priority=low unattended-upgrades`. Kernel updates need a reboot: check
`/var/run/reboot-required` and reboot in a maintenance window. Update Docker Engine and Dokploy on a schedule too,
reading their release notes first.

**How to catch it:** A weekly check (or monitoring alert) for pending security updates and a required reboot.
`apt list --upgradable` on a server that should be patched should be short.

## Images not pinned and not updated

**Mistake:** Services use `:latest` or a bare major tag and are never rebuilt, or are rebuilt and silently pick up a
different image.

**Why it is dangerous:** With `latest`, a redeploy can bring a new major version (breaking data or config) or a
compromised upstream image without anyone reviewing it. Without updates, the image keeps known vulnerable OS packages
and runtimes for months. Both make it impossible to say what is running in production.

```yaml
# ❌ what is running depends on the day of the deploy
services:
  postgres:
    image: postgres:latest
  api:
    build: .   # Dockerfile: FROM node
```

```yaml
# ✅ explicit version (optionally a digest), changed only through a reviewed PR
services:
  postgres:
    image: postgres:17-alpine@sha256:<digest>
  api:
    image: registry.example.com/api:1.4.2
```

Let Renovate or Dependabot open PRs for image tags and digests, scan images in CI (Trivy, Grype, Docker Scout), and
rebuild your own images regularly so base image fixes get in. For databases, upgrade major versions deliberately
with a migration plan. Lockfiles, registries and CI pipeline risks are covered in
[dependencies-and-supply-chain](dependencies-and-supply-chain.md).

**How to catch it:** Grep compose files and Dockerfiles for `:latest` and `FROM` lines without a tag. Fail CI on
critical findings from the image scanner, with a documented exception process.

## No resource limits

**Mistake:** Containers have no memory or CPU limits, and Docker's default `json-file` log driver has no size limit.

**Why it is dangerous:** One memory leak, a heavy query or a burst of traffic makes one container take the whole
VPS; the kernel's OOM killer may then kill PostgreSQL or Dokploy instead of the culprit. Logs without rotation fill the
disk, and a full disk stops the database. A cheap request-flooding attack becomes a full outage.

```yaml
# ❌ unlimited memory, CPU and logs
services:
  api:
    image: registry.example.com/api:1.4.2
```

```yaml
# ✅ limits sized from real usage, rotated logs, automatic restart
services:
  api:
    image: registry.example.com/api:1.4.2
    restart: unless-stopped
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
```

Leave headroom for the database and the OS; set PostgreSQL's `max_connections` and the app's pool size to fit the
memory you gave them. In Dokploy, set limits in each service's advanced settings. Request-level limits (rate limits,
body size) belong in the app, see [api-vulnerabilities](api-vulnerabilities.md).

**How to catch it:** `docker stats --no-stream` shows usage against limits (`LIMIT` equal to host memory means none).
Alert on disk usage and memory pressure; see [logging-and-monitoring](logging-and-monitoring.md).

## The application connects to the database as a superuser

**Mistake:** The API uses the `postgres` superuser (or the database owner) for everything: running migrations and serving requests.

**Why it is dangerous:** Any SQL injection, or any bug that runs a query it should not, runs with full rights: it can drop tables, read every database on the server, create roles and, as a superuser, even run programs on the host through `COPY ... PROGRAM`. A least-privilege user turns the same bug into a much smaller incident.

```yaml
# ❌ the app connects as the superuser created by the image
services:
  api:
    environment:
      DATABASE_URL: postgres://postgres:${POSTGRES_PASSWORD}@db:5432/app
```

```sql
-- ✅ separate roles: migrations own the schema, the app only reads and writes data
CREATE ROLE app_migrator LOGIN PASSWORD '...';
CREATE ROLE app_user LOGIN PASSWORD '...';

-- run as a superuser (or the database owner)
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO app_migrator;
GRANT USAGE ON SCHEMA public TO app_user;

-- run as app_migrator, so the grants cover the tables it creates in migrations
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
```

The migration tool (Flyway, Liquibase, goose, Drizzle) connects as `app_migrator` in a separate step; the running app connects as `app_user`, which has no DDL rights. Reporting or analytics tools get their own read-only role.

**How to catch it:** Check the user in the production connection string. `\du` in `psql` must not show `Superuser` for the app's role, and `DROP TABLE` must fail when run as the app's user.

## Origin server reachable around the CDN or proxy

**Mistake:** The site is behind Cloudflare (or another proxy/CDN) for TLS, caching, WAF and DDoS protection, but the VPS still accepts traffic on ports 80/443 from anywhere, and its IP address is known.

**Why it is dangerous:** The protection works only if traffic goes through the proxy. The origin IP leaks easily: old DNS records, DNS history services, a subdomain that is not proxied (`mail.`, `ftp.`, `dokploy.`), emails sent directly from the server, certificate transparency logs. With the IP, an attacker sends requests straight to the server: no WAF, no rate limits at the edge, no DDoS protection, and IP-based rules that trust the proxy's headers can be fooled.

```bash
# ✅ allow ports 80/443 only from the proxy's published IP ranges (example: Cloudflare)
for range in $(curl -s https://www.cloudflare.com/ips-v4); do
  ufw allow proto tcp from "$range" to any port 80,443
done
```

Keep the range list up to date (or use the proxy's tunnel, e.g. Cloudflare Tunnel, so the server needs no open port at all). Proxy every public subdomain or move it to another server, send emails through a mail provider, and change the server's IP after moving behind a proxy if the old one was public. Read the client IP from the proxy's header (`CF-Connecting-IP`) only when the request comes from the proxy's ranges. Remember that Docker-published ports bypass `ufw`; see the first section of this doc.

**How to catch it:** From outside, send a request to the server's IP directly with the site's `Host` header; it must time out or be refused.

## References

- [OWASP Top 10: A05 Security Misconfiguration](https://owasp.org/Top10/A05_2021-Security_Misconfiguration/)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
- [OWASP Transport Layer Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html)
- [OWASP HTTP Strict Transport Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Strict_Transport_Security_Cheat_Sheet.html)
- [Docker: Packet filtering and firewalls](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- [Docker Engine security](https://docs.docker.com/engine/security/)
- [Compose file: deploy (resources)](https://docs.docker.com/reference/compose-file/deploy/)
- [OpenBSD manual: sshd_config](https://man.openbsd.org/sshd_config)
- [Debian Wiki: UnattendedUpgrades](https://wiki.debian.org/UnattendedUpgrades)
- [Dokploy documentation](https://docs.dokploy.com/)
