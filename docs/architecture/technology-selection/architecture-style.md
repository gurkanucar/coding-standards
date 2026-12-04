# Monolith or Microservices

🇬🇧 English | [🇹🇷 Türkçe](architecture-style.tr.md)

This document covers how a backend system is split into deployable units. The rule is the same at every scale: **start with a modular monolith**. One deployable application, divided inside into modules with clear boundaries. A module is split into a separate service only when the need is proven: it must scale independently, a separate team owns it, it needs its own deploy cadence, or it needs a different runtime. Microservices are an outcome of proven needs, not a starting point.

## Summary by scale

| Scale | Choice | Why |
| --- | --- | --- |
| Small | Modular monolith | One process, one database, one deploy; the fastest way to deliver |
| Medium | Modular monolith | One team gains nothing from network boundaries; module boundaries keep the code clean |
| Large | Modular monolith plus services split out only where a need is proven | Separate deploys only for the parts that really need them |

## Default choice and why

- **Simplicity wins until it does not.** A monolith has one build, one deploy, one log stream, local function calls and real database transactions. Every service split replaces these with network calls, eventual consistency, distributed tracing and version compatibility.
- **Modules keep the option open.** Each module owns its tables, exposes a small public interface (a service or facade) and hides its internals. Other modules do not read its tables or call its internal classes. With these boundaries, extracting a module later is a mechanical job, not a rewrite.
- **Boundaries are learned, not guessed.** Early in a project the domain is not fully understood. Wrong boundaries inside a monolith cost a refactor; wrong boundaries between services cost a coordinated migration across deploys and databases.
- **Operations stay small.** One application fits the default deployment model: Docker Compose, optionally managed with Dokploy (see [Deployment](deployment.md)). Many services push toward orchestration the team may not need.

See [REST API design](../../api/rest/rest-api-design.md): section 14 covers versioning and the modular monolith, section 11 covers outbox/inbox for reliable communication between modules and services.

## Options

### Modular monolith (default)

- **Choose when:** always, as the starting point.
- **How:** one module per business capability (orders, billing, catalog, identity); each owns its schema or table prefix; modules talk through public interfaces or in-process events; cross-module side effects go through the transactional outbox, so a later split does not change semantics.
- **Trade-offs:** the whole application deploys together; one heavy module consumes resources from the others; boundaries need discipline (review rules or architecture tests) or they erode.
- **Cost to run:** one application container plus its database. Lowest operational cost.
- **Folder layout:** see [Project Structure](../project-structure.md).

### Monolith plus extracted services

- **Choose when:** one or more of the four signals below is proven for a specific module.
- **How:** extract that module only; it keeps its own database, communicates through an API and through messaging (see [Messaging](messaging.md)); everything else stays in the monolith.
- **Trade-offs:** distributed failure modes, data duplication, contract versioning between the monolith and the service.
- **Cost to run:** one more deployable unit with its own pipeline, monitoring and on-call ownership per extraction.

### Microservices from day one (not used)

- Not chosen. Starting with many services multiplies deploys, repositories, contracts and failure modes before the domain or the load justifies them.

## Example scenarios

These are example scenarios that illustrate the decisions, not real projects.

- **Scenario: internal approval workflow.** Small, two developers, one server. **Choice:** modular monolith with `requests`, `approvals`, `notifications` modules. **Why:** nothing needs to scale or deploy separately.
- **Scenario: B2B SaaS with billing and reporting.** Medium, one team. **Choice:** modular monolith; heavy reports run as background jobs inside it. **Why:** one team, one deploy cadence; background jobs solve the load without a service.
- **Scenario: marketplace where image processing slows the API.** Medium to large. **Choice:** extract only image processing into a worker service fed by a queue. **Why:** proven different scaling and runtime need; the rest stays in the monolith.
- **Scenario: platform with separate payments team.** Large, several teams, payments need a stricter release process. **Choice:** extract payments as a service owned by that team; other modules stay together. **Why:** separate team and separate deploy cadence are proven.

## When to move to the next tier

Extract a module into a service only when at least one of these is proven, not predicted:

- **Independent scaling:** the module's load profile differs clearly from the rest (CPU-heavy processing, traffic spikes) and scaling the whole monolith for it is wasteful, as shown by measurements.
- **Separate team:** a team owns the module end to end, and shared releases regularly block it or another team.
- **Separate deploy cadence:** the module must release much more often, or under stricter controls (compliance, payments), than the rest.
- **Different runtime need:** the module needs another language, framework or resource profile (for example a Python ML model or a Go worker next to a Java application).

Migration path: make sure the module is cleanly isolated in the monolith first (own tables, no foreign reads, public interface only). Replace in-process calls with an API client and outbox-based events while still in one process. Then move the module's code and tables to a new deployable, route traffic to it and remove the old code. Extract one module at a time.

## Anti-patterns

- Starting with microservices "because we will scale".
- Splitting by technical layer (an "API service", a "database service") instead of business capability.
- Several services sharing one database and reading each other's tables.
- A "distributed monolith": services that must always deploy together.
- Modules in a monolith that query each other's tables directly, making a later split impossible.
- Synchronous call chains across many services for a single user request.
- Extracting a service before its boundary has stabilized in the monolith.
