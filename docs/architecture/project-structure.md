# Project Structure

🇬🇧 English | [🇹🇷 Türkçe](project-structure.tr.md)

Every project of mine has the same shape, whatever the language: a **feature-first modular monolith**. The code is split by business capability (orders, products, users), not by technical layer (controllers, services, repositories); each feature has the same internal skeleton; technical code lives in one shared place that knows nothing about features; and the boundaries between features are checked by a test or a lint rule, not by memory. This document states the rules that are common to all stacks. How they look in each stack, with real folder trees and code, is in:

- [Spring Boot Project Layout](../backend/java/project-layout.md)
- [Go Project Layout](../backend/go/project-layout.md)
- [TypeScript Monorepo Layout (Hono + React)](../backend/typescript/project-layout.md)

Why a modular monolith and not microservices is decided in [Architecture Style](technology-selection/architecture-style.md).

## Quick checklist

- [ ] Code is grouped by feature first; technical code lives in `platform/` (or `infra/`), which imports no feature.
- [ ] Every feature has the same skeleton, and every file in it has one known role.
- [ ] Only the repository talks to the database library; only the transport layer knows HTTP.
- [ ] A feature is used by others only through its public surface; nobody imports its internals.
- [ ] No feature queries or joins another feature's tables.
- [ ] Side effects in other features go through events written with the transactional outbox.
- [ ] Every query is scoped to the current tenant.
- [ ] Errors are typed per feature and turned into responses in one place, in the [REST guide](../api/rest/rest-api-design.md) format.
- [ ] The boundaries are enforced by an architecture test or lint rule that runs in CI.
- [ ] The frontend has a feature with the same name for every backend feature it uses.
- [ ] A new feature is added by copying the reference feature and following the recipe.

## The same shape in every stack

| Concept | Spring Boot | Go | TypeScript (Hono) |
| --- | --- | --- | --- |
| Feature | `domain/<feature>/` | `internal/features/<feature>/` | `apps/server/src/modules/<module>/` |
| Technical shared code | `infra/` (config, security, exception, response, integration) | `internal/platform/` (apperr, httpx, database, outbox, listing, logger) | `src/platform/` (db, http, events, queue, observability, config) |
| Shared kernel / contracts | `domain/shared/` (base entity, base filter, base specification) | `internal/contracts/events/` | `packages/contracts/` (zod schemas, event payloads) |
| Composition root | Spring's container | `internal/app/` | `src/container.ts` |
| Entry point | `@SpringBootApplication` class | `cmd/api/main.go` | `src/api.ts`, `src/worker.ts`, `src/migrate.ts` |
| Public surface of a feature | `XFinder` and use cases | consumer-owned port interfaces, wired in `app` | `index.ts` with `create<Name>Module(deps)` |
| Boundary check | ArchUnit test (recommended) | `internal/architecture/architecture_test.go` | `eslint-plugin-boundaries` + dependency-cruiser |
| Frontend feature | `frontend/src/features/<feature>/` | (separate web app) | `apps/web/src/features/<feature>/` |

The names differ because each ecosystem has its own habits; the rules below are the same.

## 1. Top level: features, platform, contracts, wiring

```text
<project>/
├── entrypoint            # main(): reads config, builds the app, starts the server/worker
├── app | container       # composition root: the only place features are wired together
├── features/             # business code, one folder per capability
│   ├── orders/
│   ├── products/
│   └── users/
├── platform/             # technical code: db, http, errors, logging, config, outbox, pagination
└── contracts/            # data only: event payloads, shared request/response schemas
```

- **features** contain business rules. A feature is named after the capability (`orders`, `stock-groups`), never after a layer (`services`, `helpers`).
- **platform** contains code that would be the same in any project: the database connection and transactions, the HTTP error handler, request ids and logging, the outbox, pagination helpers. It never imports a feature. If platform code needs something from a feature (for example "who is the current user"), the feature gives it a function at wiring time.
- **contracts** hold data definitions that cross a boundary: event payloads between features, request/response schemas shared with the frontend. They import nothing from the project.
- **The composition root** builds every feature with its dependencies, connects events to their subscribers and mounts the routes. It is the only place that knows all features.

Arrows point from the importing part to the part it uses. Nothing points back into a feature: platform and contracts never import one.

```mermaid
flowchart TD
  E["entrypoint"] --> A["app | container (composition root)"]
  A --> F["features/ (orders, products, users)"]
  A --> P["platform/"]
  F --> P
  F --> C["contracts/"]
```

No `utils/`, `common/` or `shared/` dumping ground at the top: a helper belongs either to one feature or to `platform`.

## 2. Every feature has the same skeleton

Inside a feature, every file has one role. The names differ by stack; the roles do not:

| Role | What it does | Spring Boot | Go | TypeScript |
| --- | --- | --- | --- | --- |
| Transport | Parses the request, calls a use case, writes the response | `controller/` | `handler/` | `*.routes.ts` |
| Use case | One business operation: load, check, change, save, publish | `usecase/<Verb><X>UseCase` | `service/` | `use-cases/` |
| Domain | Entities, value types, pure rules, feature error codes | `entity/`, `enums/`, `exception/` | `domain/` | `*.policy.ts`, contracts |
| Repository | The only code that talks to the database | `repository/` | `repository/` (+ sqlc `db/`) | `*.repo.ts`, `*.schema.ts` |
| Mapping | Entity → response DTO, request → entity | `mapper/` (MapStruct) | in handler / repository | `*.mapper.ts` |
| Event handler | Reacts to another feature's events | `listener/` (outbox or message listener) | `subscriber/` | `jobs/*.job.ts` |
| Tests | Next to the code they test | `src/test/...` mirrors the package | `*_test.go` | `__tests__/` |

Rules for the skeleton:

- **Create only the folders the feature needs**, but when a role exists, it lives in its folder. A read-only feature has no mutation use cases; it still has a repository.
- **One use case per business operation** once a feature grows. In Spring Boot that is one `CreateProductUseCase` class with one `execute` method from the start; in Go and TypeScript a feature can start with one service or use-case file and split into one file per operation when it grows. Code structure rules (thin transport, DTOs, size limits) are in [Code Structure and Layers](../backend/code-structure.md).
- **The reference feature is the template.** Each project has one feature that is done "by the book" (`products`, `orders`, `todos`). A new feature copies it. A feature that deviates from it is either fixed or the reference is updated, so there is always one shape to copy.

## 3. Dependencies inside a feature point one way

```mermaid
flowchart LR
  T[transport] --> U["use case"]
  S[subscriber] --> U
  U --> R[repository]
  U --> D[domain]
  R --> DB["database library"]
  R --> D
```

- Transport and event handlers call use cases. Use cases call repositories and domain rules.
- **Only the repository imports the database library** (JPA, sqlc/pgx, Drizzle). Use cases see repository methods and domain types, never SQL rows.
- **Only the transport layer knows HTTP.** Use cases do not receive or return `ResponseEntity`, `http.Request` or a Hono context; they take plain inputs and return results or typed errors.
- **The domain is pure.** Rules that can be decided without I/O (allowed status transitions, price calculation, validation of a field combination) are plain functions with table tests and no mocks.
- Transactions are opened in the use case, never in the transport layer.

## 4. Features talk to each other through a public surface

A feature hides everything except a small public surface. Other features may use only that surface.

```mermaid
flowchart LR
  O["orders"] -->|"public surface call"| P["products"]
  P -.->|"event"| O
  O -->|"order_placed.v1 (same transaction)"| B[("outbox")]
  B --> I["inventory subscriber"]
  B --> N["notifications subscriber"]
  O -.-x|"no queries or joins"| T[("products tables")]
```

| Need | How | Example |
| --- | --- | --- |
| Read data owned by another feature | Call its public surface | Spring: `stockGroupFinder.requireById(id)`; Go: an `orders/service` port `ProductReader` implemented by `catalog`; TS: `import { canActOn } from '#modules/identity'` |
| Change another feature synchronously, in the same transaction | Call its public operation; it joins the caller's transaction | Go: `inventory.Reserve` joins `orders.PlaceOrder`'s transaction, so insufficient stock rolls the order back |
| Trigger a side effect in another feature | Publish an event in the same transaction (outbox); the other feature subscribes | `orders.order_placed.v1` → inventory and notifications subscribers |

Rules:

- **No imports of another feature's internals.** Not its repository, not its entity, not a helper deep inside it.
- **No queries or joins on another feature's tables.** Each table has one owning feature. Referencing another feature's record by id is fine; reading its table is not. A screen that needs data from many features gets it from each feature's public surface or from a read model built from events.
- **Calls go one way.** Features form a graph without cycles. If two features need each other, the call goes from the higher-level feature to the lower one (orders → products), and the lower one notifies the higher one with an event.
- **Events carry ids and minimal data, and are versioned** (`order_placed.v1`; a breaking change becomes `v2`). Subscribers are idempotent. The outbox and subscriber rules are in [Async Jobs, Schedulers and Messaging](../backend/async-jobs-and-messaging.md).

## 5. Tenancy is part of every data access

My business projects are multi-tenant (organization → workspace, or organization only); a project without tenants simply skips this section. The tenant is resolved once per request from the verified token and kept in the request context; it is never taken from the request body.

- Every repository call that reads or writes tenant data is scoped by tenant: the tenant id is a parameter of every repository function, or a finder checks it right after loading the record.
- A record of another tenant is answered with **404**, not 403, so its existence is not revealed.
- The tenant filter comes first in every list query.
- The column is named `tenant_id` (`tenantId` in code) in every table, whatever the tenant is called in the product (company, workspace, organization). Schema rules are in the [Database Design Guide](../database/design/database-design.md).

Why this matters is in [API Vulnerabilities](../security/api-vulnerabilities.md) (BOLA and the missing tenant filter).

## 6. Errors: typed per feature, rendered in one place

- Each feature declares its own error codes next to its domain: `PRODUCT_NOT_FOUND`, `INSUFFICIENT_STOCK`, `INVALID_TRANSITION`.
- Code throws or returns these typed errors; it never builds an HTTP response for an error itself.
- One global error handler in `platform` / `infra` turns them into the [REST guide's](../api/rest/rest-api-design.md) format: RFC 9457 problem details with `code` and `traceId`, and `{ data, meta }` for success. Unknown errors become an opaque 500 and are logged with the full cause.

> **In the source projects:** the three projects currently use three different envelopes (`{ success, status, message, data, page }`, `{ error: { code, message, details, trace_id } }` and `{ error: { code, message, requestId, details } }`). The structure above is the same in all of them; new projects use the REST guide's format.

## 7. Boundaries are checked by a machine

Rules that only live in a document erode after a few months. Every project has an automatic check that fails CI when a boundary is crossed:

| Rule | What checks it |
| --- | --- |
| Features do not import each other's internals | Go: `architecture_test.go` parses imports; TS: `eslint-plugin-boundaries` + `no-restricted-imports`; Java: ArchUnit |
| Platform does not import features | the same checks |
| Only the repository imports the database library | Go: layer rules in the architecture test; TS: `drizzle-orm` banned outside `*.repo.ts` / `*.schema.ts` |
| Features have no cycles | TS: dependency-cruiser `no-circular` and module levels; Go: impossible, since features never import each other |
| Each table has one owner | Go: one sqlc schema list per feature, so a query on a foreign table fails `make sqlc-check` |
| API routes match the contract | Go: a test compares router routes with the OpenAPI spec |

## 8. The frontend mirrors the backend

- For every backend feature the web app uses, there is a frontend feature **with the same name** (`products` ↔ `products`). Shared, non-business code lives in `core/` or `shared/`.
- The frontend feature's types mirror the backend's request and response DTOs (or are imported from the shared contracts package in a TypeScript monorepo).
- Route guards mirror the backend's permissions, only to hide what the user cannot do; the backend still decides.

The structure of a frontend feature is in [Feature Architecture](../frontend/react/feature-architecture.md).

## 9. Adding a new feature

1. Copy the reference feature's folder and rename it.
2. Define the contract: request and response DTOs (and event payloads if any).
3. Write the migration for the tables this feature owns (see [Persistence and Query Performance](../backend/persistence-and-queries.md)).
4. Repository with tenant scoping, then use cases, then mapper, then transport.
5. Feature error codes, with messages in every supported language.
6. Wire it in the composition root (and the module level list, where there is one).
7. Tests: pure domain rules, use cases, and one integration or HTTP test for the main flow (see [Backend Testing](../testing/backend-testing.md)).
8. Frontend feature with the same name, its route and its translation keys.
9. Run the boundary check locally before opening the pull request.

## 10. Drift seen in real projects, and the rule it breaks

These came up when the three projects were compared. They are listed here so the next project does not repeat them.

| Drift | Rule |
| --- | --- |
| A use case injects another feature's repository (or one delete operation injects many) | Go through the other feature's public surface; for cascades, publish an event or let each feature clean up its own data |
| Old features still use a different style (a CRUD service injected straight into the controller) while new ones use use cases | One style per project; migrate the old features or update the reference |
| Helpers that are not use cases (finders, schedulers, builders) live in the `usecase` folder | Give them their own folder or file role |
| A use case returns an HTTP type (`ResponseEntity`) | Use cases return data; the transport layer builds the response |
| Entities reference their tenant in three different ways | One way, used everywhere |
| The tenant column is named after the product's concept (`workspace_id`, `organization_id`) | `tenant_id` in every table |
| Schema managed by `ddl-auto: update` in production | Migrations only (Flyway, goose, drizzle-kit) |
| Mapping sometimes in the use case, sometimes in the route | Mapping happens in one place per stack |
| The boundary rule exists on the server but not on the web app | The same kind of check on both sides |
| `.env` files committed, CI that runs no tests | See [Secrets and Configuration](../security/secrets-and-configuration.md) and [Backend Testing](../testing/backend-testing.md) |

## Related documents

- [Architecture Style](technology-selection/architecture-style.md): why a modular monolith
- [Code Structure and Layers](../backend/code-structure.md)
- [Async Jobs, Schedulers and Messaging](../backend/async-jobs-and-messaging.md): outbox and subscribers
- [Pattern Glossary](../backend/patterns.md)
- [REST API Design](../api/rest/rest-api-design.md)
