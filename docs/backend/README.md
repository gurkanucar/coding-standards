# Backend

🇬🇧 English | [🇹🇷 Türkçe](README.tr.md)

Backend standards drawn from the lessons of real projects. The examples are mostly Spring Boot, where most of these lessons were learned, but the rules apply to Go + chi and TypeScript + Hono as well. API design itself lives in the [REST API design guide](../api/rest/rest-api-design.md), schema design in the [Database Design Guide](../database/design/database-design.md), technology choices in [Technology Selection](../architecture/technology-selection/README.md) and security mistakes in [Security](../security/README.md).

## Day 1: set up in every new project

- [ ] Layers: `controller → service → repository`; business logic lives in the service. → [Code Structure and Layers](code-structure.md)
- [ ] DTOs for requests and responses; entities never leave the service. → [Code Structure and Layers](code-structure.md)
- [ ] A global exception handler that returns the standard error format. → [REST guide](../api/rest/rest-api-design.md)
- [ ] Validation on every request field. → [REST guide](../api/rest/rest-api-design.md)
- [ ] Authentication skeleton (JWT or OAuth2) with refresh tokens. → [Authentication](../architecture/technology-selection/auth.md)
- [ ] Structured logging with a trace id on every request. → [Observability](observability.md)
- [ ] A database migration tool (Flyway, Liquibase, goose) and a sized connection pool. → [Persistence and Query Performance](persistence-and-queries.md)
- [ ] Environments: `dev / test / uat / prod`. → [Configuration and Deployment](configuration-and-deployment.md)
- [ ] Health (liveness and readiness) and metrics. → [Observability](observability.md)
- [ ] `.editorconfig`, formatter and linter in CI (and SonarQube if available). → [Backend Testing](../testing/backend-testing.md)
- [ ] A timeout on every outgoing call. → [External Services and Files](external-services-and-files.md)
- [ ] Rate limiting, at least against abuse. → [REST guide](../api/rest/rest-api-design.md)
- [ ] Semantic versioning and Conventional Commits. → [Versioning and Commit Messages](../git/versioning-and-commits.md)

## Documents

Start with [Project Structure](../architecture/project-structure.md), the shape every project follows; the stack-specific layouts are in [Spring Boot](java/project-layout.md), [Go](go/project-layout.md) and [TypeScript](typescript/project-layout.md). PocketBase projects follow [PocketBase Backend Standards](pocketbase/pocketbase.md).

1. [Code Structure and Layers](code-structure.md)
2. [Persistence and Query Performance](persistence-and-queries.md)
3. [Async Jobs, Schedulers and Messaging](async-jobs-and-messaging.md)
4. [Caching and Short-Lived Data](caching-and-otp.md)
5. [External Services and Files](external-services-and-files.md)
6. [Observability](observability.md)
7. [Configuration and Deployment](configuration-and-deployment.md)
8. [Pattern Glossary](patterns.md)
9. [Adapter and Strategy: Keeping External Services Outside the Domain](adapter-and-strategy.md)

## What is most often forgotten

| Area | Most often forgotten |
| --- | --- |
| ORM | N+1, projections, bulk operations, optimistic locking |
| API | Cursor pagination, batch endpoints, `Idempotency-Key` |
| Async | Outbox + idempotent consumers, ShedLock, manual ack |
| Logs | Trace id + clearing MDC, logs that grow out of control |
| Security | File type by content, input validation, a vault for secrets, timeouts, least privilege |
| Time | UTC everywhere, the same time zone in app, server, Docker and DB connection |
| Deploy | Graceful shutdown, backward-compatible migrations, semver + Conventional Commits |
