# Technology Selection

🇬🇧 English | [🇹🇷 Türkçe](README.tr.md)

Which technology to pick for a new project, by project scale. These are my own choices from experience: each document explains the default, when to pick something else, example scenarios and the signals that tell you it is time to move to the next tier.

## Project scale

| Scale | What it looks like |
| --- | --- |
| **Small** | MVP, internal tool or side project; 1–3 developers; low traffic; often a single server |
| **Medium** | A product or SaaS; one team; moderate traffic |
| **Large** | Several teams, high traffic, parts that need to scale or deploy separately |

## Decisions at a glance

| Area | Small | Medium | Large |
| --- | --- | --- | --- |
| [Backend](backend.md) | Go (chi) when resources are tight; otherwise TypeScript (Hono) | TypeScript (Hono); Go when resources or performance matter | Java (Spring Boot) for enterprise-style, long-lived projects; Java is the last option |
| [Database](database.md) | SQLite in WAL mode for simple projects; otherwise PostgreSQL | PostgreSQL | PostgreSQL |
| [Messaging](messaging.md) | No broker: outbox + database-backed queue | RabbitMQ | Kafka |
| [Polling or events](polling-vs-events.md) | Scheduler + database polling | Outbox + queue | Event-driven (Kafka, CDC) |
| [Frontend](frontend.md) | React + Vite; Next.js for public sites that need SEO/SSR; TanStack Query + Zustand | Same | Same |
| [Mobile](mobile.md) | Installable responsive web app (PWA) when there is no store release; otherwise Flutter | Flutter | Flutter |
| [Architecture](architecture-style.md) | Modular monolith | Modular monolith | Modular monolith; split a service only when the need is proven |
| [Cache and search](cache-and-search.md) | PostgreSQL only | Add Redis when measurements show the need | OpenSearch/Elasticsearch when search outgrows PostgreSQL |
| [Authentication](auth.md) | The framework's own auth (JWT + refresh token rotation) | Logto, Keycloak or authentik when SSO is needed | Logto, Keycloak or authentik |
| [Deployment](deployment.md) | Docker Compose (+ Dokploy) | Docker Compose (+ Dokploy) | Docker Compose (+ Dokploy) |

## Principles behind the choices

- **Start simple, measure, then add.** Every extra piece of infrastructure (broker, cache, search engine, identity provider, orchestrator) has to earn its place with a real need.
- **Resources are a requirement.** On a small server, memory and CPU decide the language and the database as much as features do.
- **Choose what the team can run.** A tool nobody on the team can operate at 3 a.m. is the wrong tool, however popular it is.
- **Keep the next step open.** Modular boundaries, an outbox and Docker images make moving to the next tier a change, not a rewrite.
