# TypeScript Monorepo Yapısı (Hono + React)

[🇬🇧 English](project-layout.md) | 🇹🇷 Türkçe

Bu rehber, [Proje Yapısı](../../architecture/project-structure.tr.md) dokümanındaki ortak kuralların full-stack bir TypeScript monorepo'da nasıl göründüğünü anlatır: tek bir pnpm workspace içinde bir Hono API'si, bir React (Vite) SPA'sı ve ikisinin arasında Zod ile yazılmış bir contracts paketi. Buradaki her şey referans projeden alınmıştır. Referans proje feature bazlı bir modüler monolittir; örnek dikey dilimi `todos`, ikinci modülü `identity`'dir (auth, kullanıcılar, roller). Persistence detayları [Persistence ve Sorgu Performansı](../persistence-and-queries.tr.md), job'lar ve event'ler [Asenkron İşler, Scheduler ve Mesajlaşma](../async-jobs-and-messaging.tr.md) dokümanındadır.

## Klasör yapısı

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

Server, package.json `imports` alias'larını kullanır: `#platform/*` `src/platform/*.ts`'e, `#modules/*` ise sadece `src/modules/*/index.ts`'e çözülür. Böylece bir alias bir modülün iç dosyalarına ulaşamaz. Web uygulaması kendi `src` klasörü için `@/` kullanır.

## Bir modüldeki her dosyanın/klasörün rolü

| Dosya / klasör | Rol | Import edebileceği |
| --- | --- | --- |
| `index.ts` | Public yüzey. `create<Name>Module(deps)`'i, tipini, başka kodun kaydettiği job'ları ve diğer modüllerin çağırabileceği birkaç fonksiyonu export eder | Modülün içindeki her şey |
| `<name>.schema.ts` | Drizzle tabloları. Her tabloda `organization_id`, `uuidv7()` id ve `timestamptz` kolonlar vardır | `drizzle-orm` |
| `<name>.repo.ts` | İsimli sorgu fonksiyonları, generic base repository yok. Her imzada tenant id var. Schema dışında Drizzle'a dokunan tek dosya | schema, `#platform/db/*` |
| `<name>.policy.ts` | `Actor` ve kaydın saf fonksiyonları olarak yetki kuralları | `#modules/identity`, contracts |
| `<name>.mapper.ts` | Row -> DTO. Row'ların wire formatına dönüştüğü tek yer | schema tipleri, contracts |
| `use-cases/` | Akış: yükle, policy'yi kontrol et, transaction içinde yaz, event publish et. DTO değil row döner | repo, policy, platform |
| `<name>.routes.ts` | Hono route'ları: contract şemalarıyla doğrula, tek bir use case çağır, map'le, cevap dön | use case tipleri, mapper, contracts |
| `jobs/*.job.ts` | `defineJob(...)` tanımı ve handler factory'si | contracts, platform |
| `__tests__/` | Integration testleri (gerçek Postgres), HTTP contract testleri, policy unit testleri | modül içi dosyalar, `test/env.ts` |

## İstek akışı

`PATCH /api/v1/todos/:id` isteğinin contract'tan ekrana kadar izlediği yol.

```mermaid
sequenceDiagram
  participant W as Web istemcisi (hc, AppType)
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
    UC->>EV: publish todo.completed (sadece tamamlandı durumuna geçtiyse)
  option version uyuşmazlığı
    RP-->>UC: undefined, yani ConflictError (409)
  end
  UC-->>RT: güncellenen todo
  RT-->>W: 200, toTodoDto(todo) ile
```

1. **Contract.** Aynı isimde bir Zod sabiti ve bir tip. Özel mesaj yok: mesajları web uygulaması yerelleştirir.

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

2. **Route.** Girdiyi contract ile doğrular, doğrulanmış token'dan gelen `Actor`'ı geçirir, sonucu map'ler.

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

3. **Use case.** Kaydı tenant içinde yükler, policy'yi kontrol eder, yazma ve event publish etmeyi tek transaction'da yapar.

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

4. **Repository.** Düz, isimli fonksiyonlar. Tenant filtresi `where`'in parçasıdır, version kontrolü update'i atomik yapar.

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

5. **Mapper.** İç kolonlar (`organizationId`, `idempotencyKey`) DTO'ya hiç ulaşmaz.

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

6. **Modül index'i ve bağlama.** Modül kendini açık dependency'lerden kurar; `container.ts` her şeyi elle oluşturur, `app.ts` route'ları mount eder.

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

7. **Web istemcisi.** Hono RPC; path'leri, girdileri ve cevap tiplerini `AppType`'tan çıkarır. Import sadece tip içindir, bu yüzden bundle'a hiçbir server kodu girmez.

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

## Web tarafı

Web uygulaması [Feature Paket Mimarisi](../../frontend/react/feature-architecture.tr.md) dokümanını izler. Feature isimleri server modül isimleriyle aynıdır: server'da `modules/todos`, web'de `features/todos`, contracts'ta `todos.ts` ve i18n kataloglarında `todos` key'i.

- `features/<name>/api/` query option factory'lerini, bir key factory'yi (`todoKeys`) ve mutation hook'larını tutar. `api`'yi sadece bu klasör çağırır.
- `features/<name>/components/` sayfayı ve parçalarını tutar.
- `features/<name>/index.ts` route'ların ihtiyaç duyduğunu export eder (`todosQuery`, `TodosPage`); diğer feature'lar ve route'lar sadece `@/features/<name>`'den import eder.
- `routes/` dosyaları incedir: path, search şeması, loader, guard ve feature sayfasını render eden bir component.
- `shared/` hiçbir feature'a ait olmayanı tutar: shadcn UI, API istemcisi, auth, i18n ve tercihler.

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

## Diğer modüllerle konuşmak

- **Çağrılar aşağı gider.** Bir modül başka bir modülü sadece `#modules/<name>` (onun `index.ts`'i) üzerinden ve sadece o modül daha alt seviyedeyse import edebilir. `todos` (seviye 1), `canActOn` ve `hasPermission`'ı `#modules/identity`'den (seviye 0) import eder, `requireAuth`'u ise deps üzerinden alır.
- **Event'ler yukarı gider.** Alt seviyedeki bir modül üsttekini asla import etmez. Bir event publish eder, üstteki modül ona subscribe olur. Seviyeler `.dependency-cruiser.cjs` içindeki `MODULE_LEVELS`'tadır.
- **Paylaşılan tablo yok.** Bir modül başka bir modülün schema'sını import etmez, tablolarını sorgulamaz. Veriye ihtiyacı varsa sahibi olan modül `index.ts`'ten bir fonksiyon export eder.
- **Event'ler outbox kullanır.** `events.publish(tx, event)`, domain transaction'ı içinde her subscriber için bir pg-boss job'ı queue'ya ekler; böylece yazma ve job birlikte commit olur. pg-boss transactional olduğu için ayrı bir outbox tablosu yoktur. Teslimat at-least-once'tır; handler'lar `eventId`'ye göre idempotent'tir.
- **Event payload'ları da contract'tır.** `packages/contracts/src/events.ts` içinde, `type` üzerinden discriminated union olarak durur.
- **Tek subscription haritası.** "Bu event'i kim dinliyor?" sorusunun cevabı tek yerdedir: `container.ts`.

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

## Platform: neler burada durur

`platform/` iş kuralı içermeyen teknik kodu tutar. Hiçbir modülü veya bağlama dosyasını import etmez.

| Klasör | İçerik |
| --- | --- |
| `config.ts` | Her env değişkeni Zod ile doğrulanır; geçersiz kombinasyonlarda uygulama başlamaz |
| `db/` | Pool ve Drizzle client'ı, `withTransaction` (Drizzle ve pg-boss'un paylaştığı tek bağlantı), cursor kodlama, migration'lar |
| `events/` | Event publisher (outbox) ve `Subscriptions` tipi |
| `queue/` | pg-boss kurulumu, `defineJob`, worker'da log context'ini geri yükleyen `enqueue` / `work` |
| `http/` | `AppError` sınıfları, global error handler, `requireAuth`, `Actor`, request id middleware'i |
| `observability/` | AsyncLocalStorage context'li Pino logger, OpenTelemetry yardımcıları |

Drizzle-kit modül tablolarını glob ile bulur (`src/modules/*/*.schema.ts`); bu yüzden platform'un modülleri import eden merkezi bir schema dosyasına ihtiyacı olmaz.

## Hatalar ve cevaplar

Use case'ler, contracts'taki `ApiErrorCode` enum'undan bir kodla `AppError` alt sınıflarını (`ValidationError`, `ForbiddenError`, `NotFoundError`, `ConflictError`) fırlatır. `app.ts`'teki tek `onError` handler'ı bunları cevaba çevirir; zValidator hataları `onInvalid` üzerinden aynı handler'a gider. Başarılı cevaplar `{ data, meta }`, hatalar ise [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md) dokümanında tanımlandığı gibi RFC 9457 problem+json kullanır. Web istemcisinin doğrulayabilmesi için iki şekil de contracts paketinde durur.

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

Web'de `toApiError(res)` body'yi `ProblemDetails.safeParse` ile ayrıştırır; böylece bir proxy'nin HTML 502 cevabı bile tipli bir hataya dönüşür. UI `code`'a göre çeviri yapar (`errors.<CODE>`) ve `detail`'i asla göstermez; request id hata referansı olarak gösterilir.

**Kaynak projede:** hatalar şu an `{ error: { code, message, requestId, details? } }` şeklindedir ve başarılı cevaplar sarmalanmaz (listeler `{ items, nextCursor }`). Yeni kod yukarıdaki formatı izler.

## Tenancy

> **Standart ve bu proje:** yeni projelerde tenant kolonunun adı `tenant_id`'dir (kodda `tenantId`), bkz. [Proje Yapısı](../../architecture/project-structure.tr.md). Referans proje bunu `organization_id` / `organizationId` olarak adlandırır (repository imzalarında `orgId`); aşağıdaki kurallar iki adla da aynıdır.

- Tenant, organizasyondur. `Actor.organizationId` doğrulanmış access token'dan ve session'ın DB'deki üyeliğinden gelir; asla URL'den veya body'den okunmaz.
- Her tenant tablosunda `organization_id NOT NULL` vardır ve index'leri bu kolonla başlar (`organization_id, created_at desc, id desc` üzerinde `todos_org_created_idx`).
- Her repository fonksiyonu `orgId`'yi `db`'den hemen sonra alır ve `where`'e koyar. Onsuz bir "id ile bul" yoktur.
- Policy'ler her yetkiden önce `sameOrg` kontrolü yapar; `super_admin` bile organizasyona bağlı veride organizasyon sınırını aşamaz.
- Başka bir tenant'taki ya da çağıranın göremeyeceği bir kayıt 403 değil 404 döner.

## Sınırları zorunlu kılmak

`pnpm lint` CI'da ESLint'i ve dependency-cruiser'ı çalıştırır; aşağıdaki her kural error seviyesindedir. Gerçek config'lerden kısaltılmıştır.

**eslint-plugin-boundaries** (`packages/config/eslint/boundaries.js`): element tipleri ve kimin kime bağımlı olabileceği. Listede olmayan her şey yasaktır; hiçbir element'e uymayan dosya hata verir.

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

**no-restricted-imports** (`eslint.config.js`): Drizzle ve DB client'ı repo ve schema dosyalarında kalır; modüllere ve feature'lara sadece index'leri üzerinden girilir; web, server'dan sadece tip import edebilir.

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

**dependency-cruiser** (`.dependency-cruiser.cjs`): ESLint'in dosya bazında göremediği graf kuralları.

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

**Önerilen ekleme:** web kuralı sadece `@/features/x/y`'yi yakalar. `../../auth/components/AuthForm` gibi relative bir import aradan kaçar. `apps/web/src/features/**` içinde feature klasöründen çıkan relative import'ları da yasaklayın (`group: ['../../*']`) ve feature dışındaki her şey için `@/` alias'larını kullanın. Flat config'te sonraki `no-restricted-imports` öncekinin yerine geçer; bu yüzden mevcut `paths` ve `patterns`'i o blokta tekrar yazın.

## Yeni bir modül eklemek

- [ ] `packages/contracts/src/<name>.ts`: istek ve cevap şemaları (yazma istekleri `z.strictObject`), `index.ts`'ten export edilir. Event payload'ları `events.ts`'e ve `DomainEvent` union'ına eklenir.
- [ ] `modules/<name>/<name>.schema.ts`: `organization_id`, `uuidv7()` id ve `timestamptz` içeren tablolar; ardından `pnpm db:generate --name <name>`.
- [ ] `<name>.repo.ts` -> `<name>.policy.ts` -> `use-cases/` -> `<name>.mapper.ts` -> `<name>.routes.ts` -> `create<Name>Module(deps)` ile `index.ts`.
- [ ] `container.ts`'te bağlayın, `app.ts`'te `.route('/<name>', c.<name>.routes)` ile mount edin, job'ları worker listesine, event subscription'larını `subscriptions`'a ekleyin.
- [ ] Seviyesini `MODULE_LEVELS`'a ekleyin.
- [ ] Web: `features/<name>/{api,components,index.ts}`, ince bir `routes/_authed/<name>.tsx`, metinler `shared/i18n/locales/{tr,en}.ts` içinde `<name>` key'i altında.
- [ ] `__tests__/`: integration testi (use case + gerçek DB), HTTP contract testi, policy unit testi. Bkz. [Backend Testleri](../../testing/backend-testing.tr.md).
- [ ] `pnpm typecheck && pnpm lint && pnpm test` geçer.

## İsimlendirme kuralları

| Öğe | Kural | Örnek |
| --- | --- | --- |
| Modül / feature klasörü | çoğul, kebab-case, server ve web'de aynı | `modules/todos`, `features/todos` |
| Modül dosyaları | `<name>.<role>.ts` | `todos.repo.ts`, `todos.policy.ts` |
| Modül factory'si | `create<Name>Module` | `createTodosModule` |
| Repository nesnesi | `<name>Repo` + `type <Name>Repo` | `todosRepo`, `TodosRepo` |
| Contract şeması ve tipi | aynı isim, PascalCase | `CreateTodoRequest`, `TodoDto` |
| Mapper fonksiyonu | `to<Entity>Dto` | `toTodoDto` |
| Event tipi | `<entity>.<geçmiş zaman fiil>` | `todo.completed` |
| Job adı | `<module>.<action>` | `todos.on-completed`, `identity.purge-auth-data` |
| Job dosyası | `jobs/<action>.job.ts` | `jobs/on-todo-completed.job.ts` |
| Test dosyaları | `*.int.test.ts`, `*.http.test.ts`, `*.policy.test.ts` | `todos.int.test.ts` |
| Tablo ve kolon | snake_case, çoğul tablo | `todos.organization_id` |
| React component dosyası | PascalCase | `TodosPage.tsx` |
| Query key factory | `<entity>Keys` | `todoKeys` |

## Kaçınılacak sapmalar

- **Her modül referans modülün dosya rollerini izler.** Bütün use case'leri diğer dosyaların yanında tek bir `<name>.use-cases.ts` dosyasına koymayın; iş mantığını (actor çözümleme, bootstrap akışları) `index.ts`'e yazmayın. `index.ts` sadece bağlar ve export eder; mantık `use-cases/`'e gider.
- **Map'leme tek yerde yapılır.** Use case'lerin içinde DTO oluşturmayın. Use case'ler row döner; `<name>.mapper.ts` bunları DTO'ya çevirir ve route'lar onu çağırır.
- **Yazma isteği şemaları `z.strictObject`'tir.** Create veya update body'leri için `z.object` kullanmayın; bilinmeyen alanlar sessizce atılmamalı, 422 dönmelidir.
- **Route'lar ince kalır.** Route dosyalarına sayfa UI'ı (header, form, çıkış mantığı) yazmayın. Bunu bir feature component'ine veya `shared/` içinde bir layout'a koyun ve route'tan onu render edin.
- **Test ortamı modül tablolarını bilmez.** `test/env.ts` içine `truncate todos` gibi sabit tablo adları yazmayın. Her modül kendi tablolarını temizler (örneğin testler için export edilen bir `reset`) ya da reset, schema glob'unun bulduğu her tabloyu truncate eder.
- **Web sınırları server sınırları kadar sıkıdır.** Sadece alias kuralına güvenmeyin; yukarıdaki önerilen eklemedeki relative import kuralını ekleyin.
- **Contracts kullanıcıya gösterilen metin taşımaz.** Özel Zod mesajları eklemeyin; web hataları koda göre yerelleştirir.
