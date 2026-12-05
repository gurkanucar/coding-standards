# TypeScript Monorepo Layout (Hono + React)

🇬🇧 English | [🇹🇷 Türkçe](project-layout.tr.md)

This guide shows how the shared rules in [Project Structure](../../architecture/project-structure.md) look in a full-stack TypeScript monorepo: a Hono API and a React (Vite) SPA in one pnpm workspace, with a Zod contracts package between them. Everything here is taken from the reference project, a feature-based modular monolith whose example vertical slice is `todos` and whose second module is `identity` (auth, users, roles). Persistence details are in [Persistence and Query Performance](../persistence-and-queries.md), jobs and events in [Async Jobs, Schedulers and Messaging](../async-jobs-and-messaging.md).

## Folder layout

```text
apps/server/src
├── api.ts · worker.ts · migrate.ts   # entrypoints: one image, three commands
├── app.ts                            # Hono app: mounts module routes, exports AppType
├── container.ts                      # composition root (manual DI) + event subscription map
├── platform/                         # technical code, knows no module
│   ├── config.ts                     # env vars validated with Zod
│   ├── db/        client.ts · tx.ts · cursor.ts · migrate.ts · migrations/
│   ├── events/    publisher.ts       # events.publish(tx, event): outbox on pg-boss
│   ├── http/      errors.ts · auth.ts · context.ts · request-context.ts
│   ├── observability/  logger.ts · tracing.ts
│   └── queue/     boss.ts · define-job.ts
├── modules/
│   ├── identity/                     # level 0
│   └── todos/                        # level 1, the reference module
│       ├── index.ts                  # the ONLY public surface: createTodosModule(deps)
│       ├── todos.schema.ts           # Drizzle tables owned by the module
│       ├── todos.repo.ts             # the only file that runs queries
│       ├── todos.policy.ts           # authorization, pure functions
│       ├── todos.mapper.ts           # row -> DTO
│       ├── todos.routes.ts           # Hono routes
│       ├── use-cases/                # business flow, transactions, events
│       ├── jobs/                     # *.job.ts: pg-boss consumers
│       └── __tests__/                # *.int.test.ts, *.http.test.ts, *.policy.test.ts
└── test/env.ts                       # Testcontainers environment
apps/web/src
├── main.tsx
├── routes/                           # TanStack Router file routes, thin
├── features/<name>/                  # same names as the server modules
│   ├── api/       queries.ts · mutations.ts
│   ├── components/
│   └── index.ts                      # the feature's public surface
└── shared/        ui/ · lib/ (api-client, query-client) · auth/ · i18n/ · preferences/
packages/
├── contracts/src                     # Zod: DTOs, errors, pagination, event payloads (depends on zod only)
└── config/                           # tsconfig.base.json, ESLint boundaries preset
```

The server uses package.json `imports` aliases: `#platform/*` resolves to `src/platform/*.ts` and `#modules/*` resolves to `src/modules/*/index.ts` only, so an alias cannot reach a module's internals. The web app uses `@/` for its own `src`.

## Roles of each file/folder in a module

| File / folder | Role | May import |
| --- | --- | --- |
| `index.ts` | Public surface. Exports `create<Name>Module(deps)`, its type, the jobs other code registers and the few functions other modules may call | Everything inside the module |
| `<name>.schema.ts` | Drizzle tables. Every table has `organization_id`, a `uuidv7()` id and `timestamptz` columns | `drizzle-orm` |
| `<name>.repo.ts` | Named query functions, no generic base repository. Tenant id in every signature. Only file besides the schema that touches Drizzle | schema, `#platform/db/*` |
| `<name>.policy.ts` | Authorization rules as pure functions of `Actor` and the record | `#modules/identity`, contracts |
| `<name>.mapper.ts` | Row -> DTO. The only place where rows become wire shapes | schema types, contracts |
| `use-cases/` | The flow: load, check policy, write in a transaction, publish events. Returns rows, not DTOs | repo, policy, platform |
| `<name>.routes.ts` | Hono routes: validate with contract schemas, call one use case, map, respond | use-case types, mapper, contracts |
| `jobs/*.job.ts` | `defineJob(...)` definition plus the handler factory | contracts, platform |
| `__tests__/` | Integration tests (real Postgres), HTTP contract tests, policy unit tests | module internals, `test/env.ts` |

## Request flow

The path of `PATCH /api/v1/todos/:id`, from contract to screen.

```mermaid
sequenceDiagram
  participant W as Web client (hc, AppType)
  participant RT as todos.routes.ts
  participant UC as todo use cases
  participant RP as todosRepo
  participant EV as deps.events
  W->>RT: PATCH /api/v1/todos/:id
  RT->>RT: zValidator(UpdateTodoRequest)
  RT->>UC: update(actor, id, input)
  UC->>RP: findInOrg(orgId, id)
  UC->>UC: canUpdateTodo(actor, current)
  critical withTransaction
    UC->>RP: update(orgId, id, version, patch)
    UC->>EV: publish todo.completed (only when it became completed)
  option version mismatch
    RP-->>UC: undefined, so ConflictError (409)
  end
  UC-->>RT: updated todo
  RT-->>W: 200 with toTodoDto(todo)
```

1. **Contract.** One Zod constant and one type with the same name. No custom messages: the web app localizes them.

```ts
// packages/contracts/src/todos.ts
export const TodoTitle = z.string().trim().min(1).max(200);

export const UpdateTodoRequest = z.strictObject({
  title: TodoTitle.optional(),
  completed: z.boolean().optional(),
  version: z.int().min(1), // optimistic locking: the client sends back what it read
});
export type UpdateTodoRequest = z.infer<typeof UpdateTodoRequest>;

export const TodoDto = z.object({
  id: z.uuid(),
  title: z.string(),
  completed: z.boolean(),
  version: z.int(),
  updatedAt: z.iso.datetime(),
});
export type TodoDto = z.infer<typeof TodoDto>;
```

2. **Route.** Validates input with the contract, passes the `Actor` from the verified token, maps the result.

```ts
// modules/todos/todos.routes.ts
export const createTodosRoutes = (uc: TodoUseCases, requireAuth: RequireAuth) =>
  new Hono<AuthedEnv>()
    .use(requireAuth)
    .patch(
      '/:id',
      zValidator('param', z.object({ id: z.uuid() }), onInvalid),
      zValidator('json', UpdateTodoRequest, onInvalid),
      async (c) => {
        const todo = await uc.update(c.var.actor, c.req.valid('param').id, c.req.valid('json'));
        return c.json({ data: toTodoDto(todo) }, 200);
      },
    );
```

3. **Use case.** Loads inside the tenant, checks the policy, writes and publishes in one transaction.

```ts
// modules/todos/use-cases/todo-use-cases.ts
async update(actor: Actor, id: string, input: UpdateTodoRequest) {
  const current = await deps.repo.findInOrg(deps.db, actor.organizationId, id);
  if (!current) throw new NotFoundError('Todo not found.');
  if (!canUpdateTodo(actor, current)) throw new ForbiddenError('Not allowed to edit this todo.');

  return deps.withTransaction(async (tx) => {
    const { title, completed } = input;
    const updated = await deps.repo.update(tx.db, actor.organizationId, id, input.version, { title, completed });
    if (!updated) throw new ConflictError('The todo was modified concurrently.');
    if (!current.completed && updated.completed) {
      await deps.events.publish(tx, {
        type: 'todo.completed',
        eventId: randomUUID(),
        todoId: updated.id,
        organizationId: updated.organizationId,
        userId: actor.userId,
        occurredAt: new Date().toISOString(),
      });
    }
    return updated;
  });
},
```

4. **Repository.** Plain named functions; the tenant filter is part of the `where`, the version check makes the update atomic.

```ts
// modules/todos/todos.repo.ts
export const todosRepo = {
  async findInOrg(db: Db, orgId: string, id: string) {
    const [row] = await db.select().from(todos)
      .where(and(eq(todos.id, id), eq(todos.organizationId, orgId)));
    return row;
  },
  async update(db: Db, orgId: string, id: string, expectedVersion: number, patch: TodoPatch) {
    const [row] = await db.update(todos)
      .set({ ...patch, version: sql`${todos.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(todos.id, id), eq(todos.organizationId, orgId), eq(todos.version, expectedVersion)))
      .returning();
    return row; // undefined = version mismatch -> 409 in the use case
  },
};
export type TodosRepo = typeof todosRepo;
```

5. **Mapper.** Internal columns (`organizationId`, `idempotencyKey`) never reach the DTO.

```ts
// modules/todos/todos.mapper.ts
export const toTodoDto = (r: TodoRow): TodoDto => ({
  id: r.id,
  title: r.title,
  completed: r.completed,
  version: r.version,
  updatedAt: r.updatedAt.toISOString(),
});
```

6. **Module index and wiring.** The module builds itself from explicit dependencies; `container.ts` creates everything by hand and `app.ts` mounts the routes.

```ts
// modules/todos/index.ts
type Deps = { db: Db; withTransaction: WithTransaction; events: EventPublisher; requireAuth: RequireAuth; logger: Logger };

export const createTodosModule = (deps: Deps) => {
  const useCases = createTodoUseCases({ ...deps, repo: todosRepo });
  return { useCases, routes: createTodosRoutes(useCases, deps.requireAuth) };
};

// container.ts
const identity = createIdentityModule({ db, withTransaction, logger, config: authConfig });
const todos = createTodosModule({ db, withTransaction, events, requireAuth: identity.requireAuth, logger });

// app.ts
const api = new Hono<AppEnv>().route('/users', c.identity.routes.users).route('/todos', c.todos.routes);
export type AppType = ReturnType<typeof createApp>;
```

7. **Web client.** Hono RPC infers paths, inputs and response types from `AppType`. The import is type-only, so no server code reaches the bundle.

```ts
// apps/web/src/shared/lib/api-client.ts
import type { AppType } from '@app/server';
import { hc } from 'hono/client';

export const api = hc<AppType>(apiUrl('/'), { fetch: authFetch }).api.v1;

// apps/web/src/features/todos/api/mutations.ts
mutationFn: async (v: { todo: TodoDto; patch: { title?: string; completed?: boolean } }) => {
  const res = await api.todos[':id'].$patch({ param: { id: v.todo.id }, json: { ...v.patch, version: v.todo.version } });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()).data; // typed as TodoDto
},
```

## The web side

The web app follows [Feature Package Architecture](../../frontend/react/feature-architecture.md). Feature names match the server module names: `modules/todos` on the server, `features/todos` on the web, `todos.ts` in contracts and a `todos` key in the i18n catalogs.

- `features/<name>/api/` holds query option factories, a key factory (`todoKeys`) and mutation hooks. Only this folder calls `api`.
- `features/<name>/components/` holds the page and its parts.
- `features/<name>/index.ts` exports what routes need (`todosQuery`, `TodosPage`); other features and routes import only from `@/features/<name>`.
- `routes/` files are thin: path, search schema, loader, guard, and a component that renders the feature page.
- `shared/` holds what has no feature: shadcn UI, the API client, auth, i18n and preferences.

```tsx
// apps/web/src/routes/_authed/todos.tsx
export const Route = createFileRoute('/_authed/todos')({
  validateSearch: z.object({ status: TodoStatusFilter.catch('all').default('all') }),
  loaderDeps: ({ search }) => ({ status: search.status }),
  loader: ({ context, deps }) => context.queryClient.infiniteQuery({ ...todosQuery(deps.status), staleTime: 'static' }),
  component: function TodosRoute() {
    return <TodosPage status={Route.useSearch().status} />;
  },
});
```

## Talking to other modules

- **Calls go down.** A module may import another module only through `#modules/<name>` (its `index.ts`), and only if that module is on a lower level. `todos` (level 1) imports `canActOn` and `hasPermission` from `#modules/identity` (level 0) and receives `requireAuth` through its deps.
- **Events go up.** A lower module never imports a higher one. It publishes an event and the higher module subscribes. The levels live in `MODULE_LEVELS` in `.dependency-cruiser.cjs`.
- **No shared tables.** A module never imports another module's schema or queries its tables. If it needs data, the owning module exports a function from `index.ts`.
- **Events use the outbox.** `events.publish(tx, event)` enqueues one pg-boss job per subscriber inside the domain transaction, so the write and the job commit together. pg-boss is transactional, so there is no separate outbox table. Delivery is at-least-once; handlers are idempotent by `eventId`.
- **Event payloads are contracts.** They live in `packages/contracts/src/events.ts` as a discriminated union on `type`.
- **One subscription map.** `container.ts` answers "who listens to this event?" in one place.

```ts
// container.ts
export const subscriptions: Subscriptions = {
  'todo.completed': [onTodoCompletedJob],
};

// platform/events/publisher.ts
export const createEventPublisher = (queue: Queue, subscriptions: Subscriptions) => ({
  async publish(tx: Tx, event: DomainEvent) {
    for (const job of subscriptions[event.type] ?? []) {
      await queue.enqueue(job, event, { tx: tx.sql, singletonKey: `${job.name}:${event.eventId}` });
    }
  },
});
```

## Platform: what lives there

`platform/` holds technical code with no business rules. It never imports a module or the wiring files.

| Folder | Contents |
| --- | --- |
| `config.ts` | Every env var validated with Zod; invalid combinations refuse to start |
| `db/` | Pool and Drizzle client, `withTransaction` (one connection shared by Drizzle and pg-boss), cursor encoding, migrations |
| `events/` | The event publisher (outbox) and the `Subscriptions` type |
| `queue/` | pg-boss setup, `defineJob`, `enqueue` / `work` with log context restored in the worker |
| `http/` | `AppError` classes, the global error handler, `requireAuth`, `Actor`, request id middleware |
| `observability/` | Pino logger with AsyncLocalStorage context, OpenTelemetry helpers |

Drizzle-kit finds module tables by glob (`src/modules/*/*.schema.ts`), so the platform never needs a central schema file that imports modules.

## Errors and responses

Use cases throw `AppError` subclasses (`ValidationError`, `ForbiddenError`, `NotFoundError`, `ConflictError`) with a code from the contracts' `ApiErrorCode` enum. One `onError` handler in `app.ts` turns them into responses; zValidator failures go through `onInvalid` to the same handler. Success bodies use `{ data, meta }` and errors use RFC 9457 problem+json, as defined in [REST API Design Guide](../../api/rest/rest-api-design.md). The contracts package holds both shapes so the web client can validate them.

```ts
// packages/contracts/src/common.ts
export const ProblemDetails = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  code: ApiErrorCode,
  detail: z.string().optional(),
  instance: z.string().optional(),
  traceId: z.string(),
  errors: z.array(z.object({ field: z.string(), code: z.string(), message: z.string() })).optional(),
});
export const cursorPage = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), meta: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }) });
```

```ts
// platform/http/errors.ts
export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  const e = err instanceof AppError ? err : toAppError(err, c.var.logger); // unknown -> logged, generic INTERNAL
  const body: ProblemDetails = {
    type: `https://errors.example.com/${e.code.toLowerCase().replaceAll('_', '-')}`,
    title: e.title,
    status: e.status,
    code: e.code,
    detail: e.status < 500 ? e.message : undefined,
    instance: c.req.path,
    traceId: c.var.requestId,
    ...(e.errors ? { errors: e.errors } : {}),
  };
  return new Response(JSON.stringify(body), {
    status: e.status,
    headers: { 'Content-Type': 'application/problem+json', 'X-Request-Id': c.var.requestId },
  });
};
```

On the web, `toApiError(res)` parses the body with `ProblemDetails.safeParse`, so even a proxy's HTML 502 becomes a typed error. The UI translates by `code` (`errors.<CODE>`) and never shows `detail`; the request id is shown as an error reference.

**In the source project:** errors are currently `{ error: { code, message, requestId, details? } }` and success bodies are not wrapped (lists are `{ items, nextCursor }`). New code follows the format above.

## Tenancy

> **Standard vs this project:** new projects name the tenant column `tenant_id` (`tenantId` in code), see [Project Structure](../../architecture/project-structure.md). The reference project calls it `organization_id` / `organizationId` (`orgId` in repository signatures); the rules below are the same with either name.

- The tenant is the organization. `Actor.organizationId` comes from the verified access token plus the session's membership in the DB; it is never read from the URL or body.
- Every tenant table has `organization_id NOT NULL`, and its indexes start with it (`todos_org_created_idx` on `organization_id, created_at desc, id desc`).
- Every repository function takes `orgId` right after `db` and puts it in the `where`. There is no "find by id" without it.
- Policies check `sameOrg` before any permission, so not even `super_admin` crosses organizations for org-scoped data.
- A record in another tenant, or one the caller may not see, answers 404, not 403.

## Enforcing the boundaries

`pnpm lint` runs ESLint and dependency-cruiser in CI; every rule below is an error. Shortened from the real configs.

**eslint-plugin-boundaries** (`packages/config/eslint/boundaries.js`): element types and who may depend on whom. Anything not listed is disallowed; a file that matches no element is an error.

```js
export const boundariesSettings = {
  'boundaries/elements': [
    { type: 'contracts', pattern: 'packages/contracts/src' },
    { type: 'module-test', pattern: 'apps/server/src/modules/*/__tests__/*', mode: 'file' },
    { type: 'platform', pattern: 'apps/server/src/platform/*', capture: ['name'] },
    { type: 'module', pattern: 'apps/server/src/modules/*', capture: ['name'] },
    { type: 'wiring', pattern: 'apps/server/src/*.ts', mode: 'file' },
    { type: 'shared', pattern: 'apps/web/src/shared/*', capture: ['name'] },
    { type: 'feature', pattern: 'apps/web/src/features/*', capture: ['name'] },
    { type: 'route', pattern: 'apps/web/src/routes/**', mode: 'file' },
  ],
};
export const boundariesRules = {
  'boundaries/no-unknown-files': 'error',
  'boundaries/dependencies': ['error', { default: 'disallow', policies: [
    allow('platform', 'platform', 'contracts'), // platform knows no module
    allow('module', 'module', 'platform', 'contracts'),
    allow('wiring', 'wiring', 'module', 'platform', 'contracts'),
    allow('shared', 'shared', 'contracts', 'wiring'), // wiring: only `import type { AppType }`
    allow('feature', 'feature', 'shared', 'contracts'),
    allow('route', 'feature', 'shared', 'contracts'),
  ] }],
};
```

**no-restricted-imports** (`eslint.config.js`): Drizzle and the DB client stay in repo and schema files; modules and features are entered only through their index; the web may only import types from the server.

```js
const crossModuleInternals = {
  group: ['../*/*', '../../*/*', '!./*', '#modules/*/*'],
  message: 'Import other modules only via `#modules/<name>` (index.ts).',
};
// files: apps/server/src/modules/**/*.ts, ignores: *.repo.ts, *.schema.ts, __tests__/**
'no-restricted-imports': ['error', {
  paths: [
    { name: 'drizzle-orm', message: 'Drizzle is only allowed in *.repo.ts / *.schema.ts.' },
    { name: '#platform/db/client', message: 'The DB client is only created in container.ts.' },
  ],
  patterns: [{ group: ['drizzle-orm/*'], message: 'Drizzle is only allowed in *.repo.ts / *.schema.ts.' }, crossModuleInternals],
}],
// files: apps/web/src/**/*.{ts,tsx}
'no-restricted-imports': ['error', {
  paths: [{ name: '@app/server', allowTypeImports: true, message: 'Web may only `import type` from the server.' }],
  patterns: [{ group: ['@/features/*/*'], message: 'Import other features only via `@/features/<name>` (index.ts).' }],
}],
```

**dependency-cruiser** (`.dependency-cruiser.cjs`): graph rules that ESLint cannot see per file.

```js
const MODULE_LEVELS = { identity: 0, todos: 1 }; // add every new module here

const levelRules = Object.entries(MODULE_LEVELS).flatMap(([from, fromLevel]) =>
  Object.entries(MODULE_LEVELS)
    .filter(([to, toLevel]) => to !== from && toLevel >= fromLevel)
    .map(([to]) => ({
      name: `level-${from}-to-${to}`, severity: 'error',
      comment: `${from} may not import ${to}; publish an event to notify upwards.`,
      from: { path: `^apps/server/src/modules/${from}/` }, to: { path: `^apps/server/src/modules/${to}/` },
    })),
);
module.exports = { forbidden: [
  { name: 'no-circular', severity: 'error', from: {}, to: { circular: true, dependencyTypesNot: ['type-only'] } },
  { name: 'platform-not-to-modules', severity: 'error', from: { path: '^apps/server/src/platform/' }, to: { path: '^apps/server/src/(modules/|[^/]+\\.ts$)' } },
  { name: 'web-server-type-only', severity: 'error', from: { path: '^apps/web/' }, to: { path: '^apps/server/', dependencyTypesNot: ['type-only'] } },
  { name: 'contracts-only-zod', severity: 'error', from: { path: '^packages/contracts/' }, to: { dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional'], pathNot: 'node_modules/.*zod/' } },
  ...levelRules,
] };
```

**Recommended addition:** the web rule only catches `@/features/x/y`. A relative import such as `../../auth/components/AuthForm` slips through. Inside `apps/web/src/features/**`, also forbid relative imports that leave the feature folder (`group: ['../../*']`) and use `@/` aliases for everything outside the feature. In flat config a later `no-restricted-imports` replaces the earlier one, so repeat the existing `paths` and `patterns` in that block.

## Adding a new module

- [ ] `packages/contracts/src/<name>.ts`: request and response schemas (write requests are `z.strictObject`), exported from `index.ts`. Event payloads go into `events.ts` and the `DomainEvent` union.
- [ ] `modules/<name>/<name>.schema.ts`: tables with `organization_id`, `uuidv7()` id, `timestamptz`; then `pnpm db:generate --name <name>`.
- [ ] `<name>.repo.ts` -> `<name>.policy.ts` -> `use-cases/` -> `<name>.mapper.ts` -> `<name>.routes.ts` -> `index.ts` with `create<Name>Module(deps)`.
- [ ] Wire it in `container.ts`, mount it in `app.ts` with `.route('/<name>', c.<name>.routes)`, add jobs to the worker list and event subscriptions to `subscriptions`.
- [ ] Add its level to `MODULE_LEVELS`.
- [ ] Web: `features/<name>/{api,components,index.ts}`, a thin `routes/_authed/<name>.tsx`, copy under a `<name>` key in `shared/i18n/locales/{tr,en}.ts`.
- [ ] `__tests__/`: integration test (use case + real DB), HTTP contract test, policy unit test. See [Backend Testing](../../testing/backend-testing.md).
- [ ] `pnpm typecheck && pnpm lint && pnpm test` pass.

## Naming conventions

| Item | Convention | Example |
| --- | --- | --- |
| Module / feature folder | plural, kebab-case, same on server and web | `modules/todos`, `features/todos` |
| Module files | `<name>.<role>.ts` | `todos.repo.ts`, `todos.policy.ts` |
| Module factory | `create<Name>Module` | `createTodosModule` |
| Repository object | `<name>Repo` + `type <Name>Repo` | `todosRepo`, `TodosRepo` |
| Contract schema and type | same name, PascalCase | `CreateTodoRequest`, `TodoDto` |
| Mapper function | `to<Entity>Dto` | `toTodoDto` |
| Event type | `<entity>.<past-tense verb>` | `todo.completed` |
| Job name | `<module>.<action>` | `todos.on-completed`, `identity.purge-auth-data` |
| Job file | `jobs/<action>.job.ts` | `jobs/on-todo-completed.job.ts` |
| Test files | `*.int.test.ts`, `*.http.test.ts`, `*.policy.test.ts` | `todos.int.test.ts` |
| Table and column | snake_case, plural table | `todos.organization_id` |
| React component file | PascalCase | `TodosPage.tsx` |
| Query key factory | `<entity>Keys` | `todoKeys` |

## Drift to avoid

- **Every module follows the reference module's file roles.** Do not put all use cases in one `<name>.use-cases.ts` next to the other files, and do not put business logic (actor resolution, bootstrap flows) in `index.ts`. `index.ts` only wires and exports; logic goes to `use-cases/`.
- **Mapping happens in one place.** Do not build DTOs inside use cases. Use cases return rows; `<name>.mapper.ts` turns them into DTOs and routes call it.
- **Write request schemas are `z.strictObject`.** Do not use `z.object` for create or update bodies; unknown fields must be a 422, not silently dropped.
- **Routes stay thin.** Do not write page UI (headers, forms, sign-out logic) in route files. Put it in a feature component or a layout in `shared/` and render that from the route.
- **The test environment knows no module tables.** Do not hard-code `truncate todos` in `test/env.ts`. Each module cleans its own tables (for example a `reset` exported for tests), or the reset truncates every table found by the schema glob.
- **Web boundaries are as strict as server boundaries.** Do not rely on the alias rule alone; add the relative-import rule from the recommended addition above.
- **Contracts carry no user-facing text.** Do not add custom Zod messages; the web localizes errors by code.
