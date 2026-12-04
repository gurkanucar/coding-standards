# API and E2E Testing with Playwright

🇬🇧 English | [🇹🇷 Türkçe](e2e-testing-playwright.tr.md)

A hands-on guide to testing the same mock API used in the Postman tutorial ([api-testing-postman.md](api-testing-postman.md)), this time with [Playwright](https://playwright.dev). It covers two layers:

1. **API testing**: fast HTTP-level tests (login → CRUD). **Fully runnable** against the mock server in `examples/testing/postman/examples`.
2. **Browser / UI E2E**: drive a real browser through a login form → CRUD on a page. **Also runnable**: the mock server serves a small demo SPA at `/app`, so you can literally watch the browser type, click, and delete rows.

The runnable project lives in [`examples/testing/playwright`](https://github.com/gurkanucar/engineering-handbook/tree/main/examples/testing/playwright). For where these tests sit next to unit and integration tests, see [backend-testing.md](backend-testing.md); for load and performance tests, see [load-testing.md](load-testing.md).

> **API vs E2E: which do I write?** API tests are fast, stable, and assert the contract (status, body, headers). UI tests are slower but prove the whole stack works for a real user. A healthy suite is mostly API tests with a thin layer of critical-path UI flows on top.

---

## What's in this folder

All paths are relative to `examples/testing/playwright`.

| File | Purpose |
| --- | --- |
| `playwright.config.js` | Config; auto-starts the mock server via `webServer` |
| `package.json` | `@playwright/test` + scripts |
| `tests/fixtures.js` | Custom fixtures: `api` (authed), `anon`, `authToken` |
| `tests/api/auth.spec.js` | Login, register, 401 negative tests |
| `tests/api/users.spec.js` | Users: pagination, filter, full CRUD lifecycle |
| `tests/api/items.spec.js` | Items: filters, price range, CRUD |
| `tests/ui/auth.setup.js` | Browser login that saves the session once |
| `tests/ui/users.spec.js` | UI CRUD flow against the demo SPA |
| `tests/ui/pages/UsersPage.js` | Page Object Model for the `/app` page |

The demo frontend itself lives in the mock server: [`examples/testing/postman/examples/public/app.html`](https://github.com/gurkanucar/engineering-handbook/blob/main/examples/testing/postman/examples/public/app.html) (served at `http://localhost:3000/app`).

---

## Getting Started

The Playwright project is a pnpm workspace package of this repo. Run these from the repo root:

```bash
pnpm install                                                      # installs @playwright/test (and the mock server deps)
pnpm --dir examples/testing/playwright test:api                   # API suite (auto-starts the mock server)

# To run the UI tests in a real browser:
pnpm --dir examples/testing/playwright exec playwright install chromium   # one-time browser download (~150MB)
pnpm --dir examples/testing/playwright test:headed                # opens Chromium so you can WATCH it
```

Inside `examples/testing/playwright` the short form works too (`pnpm test:api`, `pnpm test:headed`, ...). The commands in the rest of this doc use the short form.

API tests pass like this:

```
Running 13 tests using 4 workers
  ✓  Auth › login returns a token and the user
  ✓  Users › full lifecycle: create → read → update → delete
  ...
  13 passed (1.7s)
```

> **No browser download needed for API tests.** Only the UI tests need `playwright install chromium`.

### Watch the browser drive itself

To see it click around like a real user:

```bash
pnpm test:watch                       # ← BEST for watching: headed, one window at a time
pnpm test:headed                      # headed but parallel (multiple windows at once)
pnpm test:ui                          # interactive UI mode: timeline + DOM snapshots
```

**Pacing.** Each browser action is slowed by `slowMo` (default **800ms**, set in `playwright.config.js` → `use.launchOptions`). Tune it per run without editing the file:

```bash
SLOWMO=1500 pnpm test:watch           # very slow, easy to follow
SLOWMO=400  pnpm test:watch           # a bit quicker
SLOWMO=0    pnpm test:api             # full speed (use this in CI)
```

> Why pacing matters: the flow is only a few actions, so with `slowMo` at 0 it feels instant. `pnpm test:watch` runs serially with an 800ms pause before each click/fill so you can actually see it happen.

What you'll watch happen: the browser opens `/app`, fills the login form and clicks **Sign in** (in the `setup` step), then the dashboard loads, a new user is typed into the form and **Save**d (a row appears), and finally **Delete** removes the row.

The `webServer` block in `playwright.config.js` starts `../postman/examples` automatically and shuts it down afterward. To point at a server you started yourself, set `BASE_URL`:

```bash
BASE_URL=http://localhost:3000 pnpm test:api
```

---

## How a Playwright test is built

```javascript
import { test, expect } from "@playwright/test";

test("a descriptive name", async ({ api }) => {  // { } destructures fixtures
  const res = await api.get("/users");           // act
  expect(res.ok()).toBeTruthy();                 // assert
});
```

- **`test(name, fn)`** declares a test. Group related ones with `test.describe(...)`.
- The **destructured argument** (`{ api }`, `{ page }`, `{ request }`) pulls in *fixtures*: Playwright builds them on demand and tears them down after.
- **`expect`** is Playwright's assertion library. For UI it has *auto-waiting, retrying* matchers (e.g. `toBeVisible()` retries until visible or it times out).
- Tests are **isolated and parallel** by default; each gets its own context.

Built-in fixtures you'll use:

| Fixture | Gives you |
| --- | --- |
| `request` | An `APIRequestContext` (HTTP client with `baseURL` applied) |
| `page` | A browser tab |
| `context` | A browser context (isolated cookies/storage) |
| `baseURL` | The configured base URL |

We add three of our own in `fixtures.js`: **`api`** (authed HTTP), **`anon`** (no auth), **`authToken`** (the raw token).

---

## The Login → CRUD Flow (API)

This mock authenticates with a **Bearer token**: `POST /auth/login` → `{ token }` → send `Authorization: Bearer <token>` on every protected call. The endpoints follow the conventions in [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md). The whole flow is:

```mermaid
flowchart LR
  L[login] --> T[token]
  T --> C["POST /users (create)"]
  C --> R["GET /users/:id (read)"]
  C --> U["PUT /users/:id (update)"]
  R --> U
  U --> D["DELETE /users/:id"]
```

### Fixtures: log in once, reuse everywhere

[`tests/fixtures.js`](https://github.com/gurkanucar/engineering-handbook/blob/main/examples/testing/playwright/tests/fixtures.js) logs in **once per worker** and hands every test a pre-authenticated context. You never repeat the login in a spec. A shortened version:

```javascript
import { test as base, request, expect } from "@playwright/test";

export const test = base.extend({
  // Worker-scoped: runs once per worker process, token is cached.
  authToken: [
    async ({}, use, workerInfo) => {
      const ctx = await request.newContext({ baseURL: workerInfo.project.use.baseURL });
      const res = await ctx.post("/auth/login", {
        data: { email: "alice@example.com", password: "any-password-works" },
      });
      const { token } = await res.json();
      await ctx.dispose();
      await use(token);          // value handed to dependent fixtures/tests
    },
    { scope: "worker" },
  ],

  // Authenticated request context, fresh per test.
  api: async ({ authToken, baseURL }, use) => {
    const ctx = await request.newContext({
      baseURL,
      extraHTTPHeaders: { Authorization: `Bearer ${authToken}` },
    });
    await use(ctx);
    await ctx.dispose();
  },
});

export { expect };
```

**Why worker-scoped?** Logging in is the expensive part. A worker-scoped fixture runs the login once and shares the token across every test that worker runs. That is much faster than logging in per test, while staying isolated between parallel workers.

```mermaid
flowchart TD
    W["Worker process"] --> L["authToken (scope: worker)<br/>POST /auth/login, once"]
    L --> A1["api fixture for test 1<br/>Authorization: Bearer token"]
    L --> A2["api fixture for test 2<br/>Authorization: Bearer token"]
    A1 --> T1["Test 1"]
    A2 --> T2["Test 2"]
```

> Tests then just import from `../fixtures` instead of `@playwright/test`:
> ```javascript
> import { test, expect } from "../fixtures";
> test("...", async ({ api }) => { /* api is already authed */ });
> ```

### Full CRUD lifecycle

From `tests/api/users.spec.js`: one test that chains create → read → update → delete on a real id (no hard-coded data):

```javascript
test("full lifecycle: create → read → update → delete", async ({ api }) => {
  const email = `pw_${Date.now()}@example.com`;

  // CREATE
  const created = await api.post("/users", { data: { name: "PW User", email, role: "viewer" } });
  expect(created.status()).toBe(201);
  const { user } = await created.json();
  expect(user.id).toBeTruthy();

  // READ
  const read = await api.get(`/users/${user.id}`);
  expect((await read.json()).user.email).toBe(email);

  // UPDATE
  const updated = await api.put(`/users/${user.id}`, { data: { name: "PW Updated" } });
  expect((await updated.json()).user.name).toBe("PW Updated");

  // DELETE
  const deleted = await api.delete(`/users/${user.id}`);
  expect((await deleted.json()).success).toBe(true);

  // CONFIRM GONE
  expect((await api.get(`/users/${user.id}`)).status()).toBe(404);
});
```

Note the **self-contained data**: a timestamped email avoids collisions, and the test cleans up after itself by deleting what it created. That keeps the suite re-runnable and parallel-safe.

### Assertions reference

```javascript
// Status / response
expect(res.status()).toBe(201);
expect(res.ok()).toBeTruthy();            // 2xx
await expect(res).toBeOK();               // matcher form, prints body on failure

// Body
const body = await res.json();
expect(body.user).toMatchObject({ role: "admin" });   // partial match
expect(body.token).toMatch(/^tok_/);                   // regex
expect(body.users.length).toBeLessThanOrEqual(5);
expect(body.pagination.totalItems).toBeGreaterThan(0);
expect(body.items).toEqual(expect.arrayContaining([expect.objectContaining({ category: "electronics" })]));

// Headers
expect(res.headers()["content-type"]).toContain("application/json");
```

---

## Browser / UI E2E Testing

The mock server serves a small demo SPA at `/app` (login form + a users table with create/delete), so the files under `tests/ui/` run for real against it. To test your own app instead, point `baseURL` at it and adapt the selectors; the patterns below are what carry over.

### Locators: the right way to select

Prefer **role/label/text** locators over CSS/XPath. They're resilient and assert accessibility at the same time. Locators **auto-wait**, so no manual `sleep`.

```javascript
// Good — user-facing, stable
page.getByRole("button", { name: "Sign in" });
page.getByLabel("Email");
page.getByText("Welcome back");
page.getByPlaceholder("Search users");
page.getByTestId("user-row");            // data-testid escape hatch

// Avoid — brittle
page.locator(".btn.btn-primary > span:nth-child(2)");
```

Actions and assertions all await/retry automatically:

```javascript
await page.getByLabel("Email").fill("alice@example.com");
await page.getByRole("button", { name: "Sign in" }).click();
await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
```

### Auth reuse with storageState

UI auth lives in **cookies / localStorage**, not a Bearer header. The pattern: log in once in a **setup project**, save the session to a file, and reuse it in every test.

```mermaid
flowchart LR
    S["setup project<br/>auth.setup.js"] -->|"log in once"| F[".auth/user.json<br/>(cookies + localStorage)"]
    F -->|storageState| C["chromium project<br/>dependencies: setup"]
    C --> T["Every UI test starts logged in"]
```

`tests/ui/auth.setup.js`:

```javascript
import { test as setup, expect } from "@playwright/test";
const authFile = ".auth/user.json";

setup("authenticate", async ({ page }) => {
  await page.goto("/app");   // the SPA shows the login screen when there's no saved token
  await page.getByLabel("Email").fill("alice@example.com");
  await page.getByLabel("Password").fill("any-password-works");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.context().storageState({ path: authFile });   // save cookies + localStorage
});
```

It's already wired up in `playwright.config.js`: the `setup` project runs first and `chromium` reuses its saved session:

```javascript
projects: [
  { name: "setup", testMatch: /.*\.setup\.js/ },
  {
    name: "chromium",
    testDir: "./tests/ui",
    testIgnore: /.*\.setup\.js/,
    use: { ...devices["Desktop Chrome"], storageState: ".auth/user.json" },
    dependencies: ["setup"],   // setup runs first; its saved session is loaded here
  },
],
```

Now every UI test starts **already logged in**, with no login boilerplate per test.

### Page Object Model

Wrap each screen's selectors and actions in a class so specs read like intent and selectors live in one place. `tests/ui/pages/UsersPage.js`:

```javascript
export class UsersPage {
  constructor(page) {
    this.page = page;
    this.heading = page.getByRole("heading", { name: "Dashboard" });
    this.nameInput = page.getByLabel("Name");
    this.emailInput = page.getByLabel("Email");
    this.saveButton = page.getByRole("button", { name: "Save" });
    this.table = page.getByRole("table");
  }
  async goto() {
    await this.page.goto("/app");
    await this.heading.waitFor();
  }
  async createUser({ name, email }) {
    await this.nameInput.fill(name);
    await this.emailInput.fill(email);
    await this.saveButton.click();
  }
  row(email) { return this.table.getByRole("row", { name: new RegExp(email) }); }
  async deleteUser(email) {
    await this.row(email).getByRole("button", { name: "Delete" }).click();
  }
}
```

### The UI Login → CRUD flow

With auth reused and a page object, the spec is tiny and reads like a user story (`tests/ui/users.spec.js`):

```javascript
import { test, expect } from "@playwright/test";
import { UsersPage } from "./pages/UsersPage";

test("create then delete a user from the table", async ({ page }) => {
  const users = new UsersPage(page);
  const email = `pw_ui_${Date.now()}@example.com`;

  await users.goto();
  await users.createUser({ name: "PW UI User", email });
  await expect(users.row(email)).toBeVisible();      // created

  await users.deleteUser(email);
  await expect(users.row(email)).toHaveCount(0);     // gone
});
```

---

## Running tests

Run these inside `examples/testing/playwright`, or prefix them with `pnpm --dir examples/testing/playwright` from the repo root.

```bash
pnpm test                 # everything
pnpm test:api             # API project only
pnpm test:headed          # UI tests with a visible browser
pnpm exec playwright test tests/api/users.spec.js          # one file
pnpm exec playwright test -g "full lifecycle"              # by title
pnpm exec playwright test --workers=1                      # serial
pnpm report               # open the HTML report
```

---

## Debugging: UI mode, trace viewer, codegen

- **UI mode**: the best way to develop tests. A watch-mode app with a time-travel timeline, DOM snapshots, and the locator picker:
  ```bash
  pnpm test:ui            # playwright test --ui
  ```
- **Trace viewer**: a full recording (DOM, network, console) of a run. The config records a trace `on-first-retry`; open one with:
  ```bash
  pnpm exec playwright show-trace test-results/<...>/trace.zip
  ```
- **Inspector / step debugger**:
  ```bash
  pnpm exec playwright test --debug
  ```
- **Codegen**: click through your app and Playwright writes the locators and actions for you:
  ```bash
  pnpm codegen            # playwright codegen http://localhost:3000/app
  ```
  (Start the mock server first, `pnpm --dir examples/testing/postman/examples start` from the repo root, so codegen has a page to record.)

---

## CI (GitHub Actions)

API tests need no browser, so CI is lean. `webServer` boots the mock server for you.

```yaml
name: tests
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }

      # One install at the root covers Playwright and the mock server
      # (the mock server is started automatically by Playwright's webServer)
      - run: pnpm install

      # For UI tests, also: pnpm --dir examples/testing/playwright exec playwright install --with-deps chromium
      - run: pnpm --dir examples/testing/playwright test:api

      - uses: actions/upload-artifact@v4
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: examples/testing/playwright/playwright-report/
```

A failed assertion exits non-zero and fails the job.

---

## Postman vs Playwright

The Postman side of this comparison is covered in [api-testing-postman.md](api-testing-postman.md).

| | Postman / Newman | Playwright |
| --- | --- | --- |
| Best at | Quick API exploration, shareable collections | Code-first API **and** browser E2E |
| Auth reuse | Token saved to env var in a test script | Worker fixture (API) / `storageState` (UI) |
| Assertions | Chai (`pm.expect`) | Playwright `expect` (auto-retry on UI) |
| Lives as | JSON collection + env | Versioned `.js`/`.ts` in your repo |
| CI | `newman run ...` | `playwright test` |
| Browser/UI | ✗ | ✓ (the headline feature) |

They complement each other: keep Postman for manual poking and quick contract checks; use Playwright when you want tests in code, parallelism, and real-browser coverage. Both can hit the **same mock server** in this repo.

---

## Cheat Sheet

```javascript
// ── API (APIRequestContext) ────────────────────────────
await api.get("/users?role=admin");
await api.post("/users", { data: { name, email } });
await api.put(`/users/${id}`, { data: { name } });
await api.delete(`/users/${id}`);
res.status(); res.ok(); res.headers(); await res.json(); await res.text();

// ── Locators (UI) ──────────────────────────────────────
page.getByRole("button", { name: "Save" });
page.getByLabel("Email"); page.getByText("..."); page.getByTestId("x");
await locator.click(); await locator.fill("v"); await locator.selectOption("v");

// ── Assertions ─────────────────────────────────────────
expect(value).toBe(x); expect(obj).toMatchObject({...});
expect(s).toMatch(/re/); expect(n).toBeGreaterThan(0);
await expect(res).toBeOK();
await expect(locator).toBeVisible();      // auto-retries (UI)
await expect(locator).toHaveText("...");  // auto-retries (UI)
await expect(page).toHaveURL(/dashboard/);

// ── Structure & navigation ─────────────────────────────
test.describe("group", () => { ... });
test.beforeEach(async ({ page }) => { ... });
await page.goto("/login");

// ── CLI ────────────────────────────────────────────────
playwright test [file] [-g "title"] [--headed] [--debug] [--ui] [--workers=1]
playwright show-report
playwright show-trace trace.zip
playwright codegen <url>
playwright install chromium
```
