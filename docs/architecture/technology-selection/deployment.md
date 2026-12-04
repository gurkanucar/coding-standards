# Deployment

🇬🇧 English | [🇹🇷 Türkçe](deployment.tr.md)

This document covers how applications are packaged, deployed and run. **Docker Compose is the default at every scale.** **Dokploy**, a self-hosted PaaS on a VPS, helps a lot on top of it: git-based deploys, domains and TLS, databases and backups from one panel. **Kubernetes is not a default.** For the frontend container itself see [../../frontend/react/docker-nginx-deployment.md](../../frontend/react/docker-nginx-deployment.md).

## Summary by scale

| Scale | Choice | Why (one line) |
| --- | --- | --- |
| Small | Docker Compose on a single VPS, managed through Dokploy | One file describes the whole system; Dokploy adds deploys, TLS and backups without extra work. |
| Medium | Docker Compose with Dokploy; separate servers for the database or heavy services when needed | Same tooling, more servers; no new platform to learn. |
| Large | Docker Compose with Dokploy across several servers | Services deploy separately, still with the same Compose-based model. |

## Default choice and why

Every service runs in a container. The whole system (app, database, Redis, identity provider, reverse proxy) is described in a `compose.yaml` file that is versioned with the code. This gives:

- **One description for every environment:** the same file (plus environment-specific variables) runs on a laptop, staging and production.
- **Simple operations:** `docker compose up -d`, logs, restarts and health checks are enough for most systems.
- **Low cost:** a single VPS can run a complete small or medium product.

**Dokploy** is used to operate Compose on servers. It is an open-source, self-hosted PaaS installed on your own VPS that provides:

- Git-based deploys (push to a branch, the app is built and deployed) and webhooks.
- Domains with automatic TLS certificates through its built-in reverse proxy (Traefik).
- One-click databases (PostgreSQL, Redis and others) with scheduled backups to S3-compatible storage.
- Docker Compose deployments, environment variables and secrets from one panel.
- Several servers managed from one Dokploy instance.

**Why not Kubernetes:** it solves problems (scheduling across many nodes, self-healing at large scale, many teams sharing a cluster) that most projects do not have, and costs a lot of operational knowledge and time. A modular monolith (see [architecture-style.md](architecture-style.md)) on Compose covers small, medium and most large needs.

## Options

### Docker Compose (plain)

- **When to choose it:** always, as the description of the system. Running it directly with `docker compose` (without a panel) is fine for a single server and a team comfortable with SSH.
- **Signals it is enough:** the system fits on one or a few servers; deploys happen a few times a day at most; short restarts during deploys are acceptable or are handled with health checks.
- **Trade-offs:** no built-in rolling deploys across servers; you write the deploy script, TLS setup and backup jobs yourself.
- **Running cost:** the server only. Docker and Compose are the whole platform.

### Dokploy (self-hosted PaaS on a VPS)

- **When to choose it:** as the default way to operate Compose on servers, at every scale.
- **Signals:** you want git-push deploys, TLS and database backups without writing scripts; several apps or environments share a server; non-specialists also need to deploy.
- **Trade-offs:** another component to keep updated and to back up (its own configuration). The panel runs on your server and must be secured (strong credentials, restricted access). Multi-server and scaling features are built on Docker Swarm, which is simpler and less capable than Kubernetes.
- **Running cost:** a small amount of server resources for the panel and its proxy; no license cost for self-hosting.

### Kubernetes (not a default)

- **When to choose it:** only when an organization already runs and operates Kubernetes, or a client requires it. It is not chosen for a new project by default.
- **Signals:** a dedicated platform team exists; many services must scale automatically across many nodes; the existing infrastructure is already a cluster.
- **Trade-offs:** powerful, but complex: manifests or Helm charts, ingress, certificates, storage classes, upgrades. A managed service reduces but does not remove this work.
- **Running cost:** high in people and time; a managed control plane also costs money.

## Example scenarios

These are example scenarios, not real projects.

- **Scenario:** internal tool for a small team. **Scale:** Small. **Constraints:** cheap VPS, one developer. **Choice:** Docker Compose on one VPS via Dokploy, database backups to S3-compatible storage. **Why:** git-push deploys and TLS with no ops work.
- **Scenario:** SaaS with an API, a React SPA and PostgreSQL. **Scale:** Medium. **Constraints:** one team, staging and production. **Choice:** Dokploy with two environments; the database on its own server when load grows. **Why:** same Compose files everywhere, separation where it is measured to be needed.
- **Scenario:** product with a heavy reporting module that needs its own resources. **Scale:** Large. **Constraints:** several teams, the module deploys on its own cadence. **Choice:** the module extracted as a separate service, deployed as its own Compose app on a separate server through the same Dokploy instance. **Why:** independent deploy and scaling without a new platform.
- **Scenario:** a client whose infrastructure is already a managed Kubernetes cluster. **Scale:** Large. **Constraints:** client policy. **Choice:** Kubernetes, using the same container images. **Why:** the client's existing platform decides; the images built for Compose run unchanged.

## When to move to the next tier

Move from a single server to several servers when:

- CPU, memory or disk I/O on the server stays high (for example, regularly above about 70–80%) after optimizing the application.
- The database and the application compete for resources; the database moves to its own server first.
- A module needs independent scaling or its own deploy cadence (see [architecture-style.md](architecture-style.md)).
- Downtime during deploys or a single-server failure is no longer acceptable.

Migration path:

1. Keep everything in Compose files; split them per service or per server.
2. Add servers to Dokploy and move the database (or the heavy service) first.
3. Put health checks on every service and run more than one replica of stateless services behind the proxy.
4. Move backups and monitoring to cover every server.

Kubernetes is considered only under the conditions listed in its option above, not as an automatic next step.

## Anti-patterns

- Installing runtimes and services by hand on the server instead of running containers.
- Different setups for development and production instead of one Compose description with environment variables.
- Secrets committed in `compose.yaml` or images; they belong in environment variables or the panel's secret store.
- Database containers without volumes or without tested backups.
- Choosing Kubernetes for a new project "to be ready for scale".
- Using the `latest` image tag in production; deploys must be reproducible.
- Exposing database, Redis or the Dokploy panel ports to the internet without restriction.
- Deploying by SSH-ing into the server and running ad hoc commands.
