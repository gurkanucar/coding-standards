# API Testing with Postman

🇬🇧 English | [🇹🇷 Türkçe](api-testing-postman.tr.md)

A hands-on, end-to-end guide to testing APIs with Postman. It ships with a runnable mock server (REST + WebSocket), a ready-to-import collection, and an environment file, so every snippet below can be run for real.

The same mock server is used by the Playwright tests in [e2e-testing-playwright.md](e2e-testing-playwright.md). For how backend code itself is tested see [backend-testing.md](backend-testing.md), and for load and performance tests see [load-testing.md](load-testing.md). The status codes, error format and pagination asserted below follow [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md).

---

## What's in this folder

All files live in [`examples/testing/postman`](https://github.com/gurkanucar/coding-standards/tree/main/examples/testing/postman):

| File | Purpose |
| --- | --- |
| [`examples/server.js`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/examples/server.js) | Runnable mock REST + WebSocket API (Express + ws) |
| [`examples/package.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/examples/package.json) | Dependencies (`express`, `ws`) and start scripts |
| [`postman-collection.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/postman-collection.json) | Importable collection — Auth, Users, Items, with tests |
| [`postman-environment.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/postman-environment.json) | Importable environment — `baseUrl`, `wsUrl`, tokens |

---

## Getting Started

### 1. Start the mock server

The mock server is a pnpm workspace package of this repo. From the repo root:

```bash
pnpm install
pnpm --dir examples/testing/postman/examples start
```

You should see:

```
🚀 Mock API server running at http://localhost:3000
WebSocket:
  ws://localhost:3000/ws  (echo / ping-pong / price ticker)
```

> Use `pnpm --dir examples/testing/postman/examples dev` to auto-restart on file changes.

### 2. Import into Postman

1. **Import** → drag in `postman-collection.json` **and** `postman-environment.json` (both in `examples/testing/postman`).
2. Top-right environment selector → choose **"Mock API — Local"**.
3. Open **Auth → Login** and hit **Send**. The token is auto-saved into the environment by the request's test script — every other request reuses it.

That's the whole loop: **Login once → token is captured → run anything.**

### 3. Postman Mechanism

Each Postman request has two script slots:

```
┌─────────────────┐   send    ┌──────────────┐  receive  ┌────────────────────┐
│ Pre-request     │ ────────▶ │  HTTP / WS   │ ────────▶ │ Post-response      │
│ Script          │           │  request     │           │ Script ("Tests")   │
│ (build/sign)    │           └──────────────┘           │ (assert & extract) │
└─────────────────┘                                       └────────────────────┘
```

- **Pre-request Script** runs *before* sending — set headers, sign requests, compute values.
- **Post-response Script** (the "Tests" tab, `pm.test(...)`) runs *after* — assert and save data for the next request.

The `pm.*` object is your API to the request, response, variables, and assertions (`pm` uses Chai's `expect` under the hood).

---

## Variables & Scopes

Postman resolves `{{var}}` by searching scopes from **narrowest to widest**. Pick the narrowest scope that fits.

| Scope | Set in script with | Lives | Use for |
| --- | --- | --- | --- |
| **Local** | `pm.variables.set()` | One request run only | Temp values inside a script |
| **Data** | (from CSV/JSON in Runner) | Current iteration | Data-driven test rows |
| **Environment** | `pm.environment.set()` | Until you change envs | `baseUrl`, tokens, per-stage config |
| **Collection** | `pm.collectionVariables.set()` | With the collection | Shared defaults bundled with the collection |
| **Global** | `pm.globals.set()` | Across everything | Rarely — cross-collection values |

```javascript
// Read (resolves through the scope chain)
const url = pm.environment.get("baseUrl");

// Write
pm.environment.set("authToken", token);
pm.collectionVariables.set("userId", id);

// Remove
pm.environment.unset("nextPage");
```

> **Rule:** secrets and per-machine config → **environment**; values shipped with the collection → **collection**; avoid **global** unless truly cross-collection.

---

## Pre-Request Scripts

### Inject dynamic fields into the request body

Clean a raw JSON body (strip `//` comment lines) and stamp it with live values before sending:

```javascript
let bodyText = pm.request.body.raw;

// Remove lines starting with //
bodyText = bodyText
  .split("\n")
  .filter((line) => !line.trim().startsWith("//"))
  .join("\n");

try {
  const requestBody = JSON.parse(bodyText);

  // Update specific fields
  requestBody.timestamp = new Date().toISOString();
  requestBody.userId    = pm.environment.get("userId");
  requestBody.sessionId = pm.globals.get("sessionId");

  pm.request.body.raw = JSON.stringify(requestBody);
} catch (error) {
  console.log("Couldn't parse JSON body:", error.message);
}
```

**What it does:** removes comment lines, then adds a timestamp, `userId`, and `sessionId` — with graceful handling if the body isn't valid JSON.

### Compute a value just before sending

```javascript
// Generate a unique idempotency key for this request
pm.variables.set("idempotencyKey", "key_" + Date.now());

// Add it as a header (available as {{idempotencyKey}} in the Headers tab)
pm.request.headers.add({ key: "Idempotency-Key", value: pm.variables.get("idempotencyKey") });
```

---

## Post-Response Scripts (Tests)

These run in the **Tests** tab. Each `pm.test(name, fn)` is one assertion shown in the **Test Results** panel.

![Postman post-response script asserting status 400, and the failed test result: expected response to have status code 400 but got 200](images/postman-post-response-test.png)

### Authentication & Token Management

Extract and store tokens so later requests can authenticate:

```javascript
const res = pm.response.json();

// Store the auth token
if (res.token) {
  pm.environment.set("authToken", res.token);
  pm.globals.set("bearerToken", "Bearer " + res.token);
}

// Store useful user fields
if (res.user) {
  pm.environment.set("userId",    res.user.id);
  pm.environment.set("userEmail", res.user.email);
  pm.environment.set("userName",  res.user.name);
}

// Store refresh token if present
if (res.refreshToken) {
  pm.environment.set("refreshToken", res.refreshToken);
}
```

### Basic Response Validation

```javascript
// Status
pm.test("Status code is 200", function () {
  pm.response.to.have.status(200);
});

pm.test("Status code is successful", function () {
  pm.expect(pm.response.code).to.be.oneOf([200, 201, 202]);
});

// Timing
pm.test("Response time is less than 500ms", function () {
  pm.expect(pm.response.responseTime).to.be.below(500);
});

// Headers
pm.test("Content-Type is JSON", function () {
  pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");
});
```

### Field Validation

**Existence and type:**

```javascript
const res = pm.response.json();

pm.test("Response has required fields", function () {
  pm.expect(res).to.have.property("id");
  pm.expect(res).to.have.property("email");
  pm.expect(res).to.have.property("token");
});

pm.test("Field types are correct", function () {
  pm.expect(res.id).to.be.a("string");
  pm.expect(res.email).to.be.a("string");
  pm.expect(res.isActive).to.be.a("boolean");
  pm.expect(res.createdAt).to.be.a("string");
});
```

**Lengths and sizes:**

```javascript
const res = pm.response.json();

pm.test("String field lengths are valid", function () {
  pm.expect(res.token).to.have.lengthOf.at.least(10);    // min
  pm.expect(res.email).to.have.lengthOf.at.most(100);    // max
  pm.expect(res.id).to.have.lengthOf(24);                // exact
  pm.expect(res.username).to.have.lengthOf.within(3, 30); // range
});

pm.test("Array sizes are correct", function () {
  pm.expect(res.permissions).to.be.an("array");
  pm.expect(res.permissions).to.have.lengthOf.at.least(1);
  pm.expect(res.roles).to.have.lengthOf.at.most(5);
});
```

**Booleans and conditionals:**

```javascript
const res = pm.response.json();

pm.test("Boolean fields have correct values", function () {
  pm.expect(res.isActive).to.be.true;
  pm.expect(res.isDeleted).to.be.false;
  pm.expect(res.emailVerified).to.be.a("boolean");
});

pm.test("Conditional field validation", function () {
  if (res.userType === "admin") {
    pm.expect(res.permissions).to.include("admin_access");
  }
  if (res.isPremium) {
    pm.expect(res.subscriptionId).to.exist;
    pm.expect(res.subscriptionId).to.not.be.empty;
  }
});
```

### Complex Data Validation

```javascript
const res = pm.response.json();

pm.test("Array contains expected elements", function () {
  pm.expect(res.tags).to.be.an("array").that.includes("user");
  pm.expect(res.permissions).to.include.members(["read", "write"]);
});

pm.test("Object structure validation", function () {
  pm.expect(res.profile).to.be.an("object");
  pm.expect(res.profile).to.have.all.keys("firstName", "lastName", "avatar");

  // Nested
  pm.expect(res.address.country).to.equal("USA");
  pm.expect(res.settings.notifications.email).to.be.a("boolean");
});
```

**Schema validation** (best for contract testing — validate the whole shape at once):

```javascript
const schema = {
  type: "object",
  required: ["id", "name", "email", "role", "isActive", "createdAt"],
  properties: {
    id:        { type: "string" },
    name:      { type: "string" },
    email:     { type: "string" },
    role:      { type: "string", enum: ["admin", "user", "viewer"] },
    isActive:  { type: "boolean" },
    createdAt: { type: "string" },
  },
};

pm.test("User matches schema", function () {
  pm.response.to.have.jsonSchema(schema);
});
```

### Pagination Handling

```javascript
const res = pm.response.json();

pm.test("Pagination data is valid", function () {
  pm.expect(res.pagination).to.exist;
  pm.expect(res.pagination.currentPage).to.be.at.least(1);
  pm.expect(res.pagination.totalPages).to.be.at.least(1);
  pm.expect(res.pagination.totalItems).to.be.at.least(0);
});

// Save the next page for a subsequent request
if (res.pagination && res.pagination.hasNextPage) {
  pm.environment.set("nextPage", res.pagination.currentPage + 1);
} else {
  pm.environment.unset("nextPage");
}
```

### Data Extraction & Storage

```javascript
const res = pm.response.json();

// Store a composed object (stringify — variables hold strings)
const userDetails = {
  id:    res.user.id,
  email: res.user.email,
  role:  res.user.role,
};
pm.environment.set("currentUser", JSON.stringify(userDetails));
// Read it back later: JSON.parse(pm.environment.get("currentUser"))

// Extract array data
if (res.items && res.items.length > 0) {
  const itemIds = res.items.map((item) => item.id);
  pm.environment.set("itemIds", JSON.stringify(itemIds));
  pm.environment.set("firstItemId", itemIds[0]);
  pm.environment.set("lastItemId", itemIds[itemIds.length - 1]);
}
```

---

## Request Chaining (Workflows)

The core pattern: **one request saves a value, the next request consumes it.** This is how you build a realistic flow without hand-copying IDs.

```
Login ──saves──▶ {{authToken}} ──used by──▶ Get Users ──saves──▶ {{userId}}
                                                                     │
                                                            used by  ▼
                                                Update User / Delete User
```

In **Login → Tests**:

```javascript
const res = pm.response.json();
pm.collectionVariables.set("authToken", res.token);
```

In **Get Users → Tests** (capture the first id):

```javascript
const res = pm.response.json();
if (res.users.length) pm.collectionVariables.set("userId", res.users[0].id);
```

In **Update User → URL**: `{{baseUrl}}/users/{{userId}}` — no manual copy/paste.

### Branching with `pm.execution.setNextRequest`

Inside the Collection Runner you can control flow:

```javascript
// Skip to a named request, or stop the run
if (pm.response.code === 401) {
  pm.execution.setNextRequest("Login");   // re-auth then continue
} else if (pm.response.code >= 500) {
  pm.execution.setNextRequest(null);      // abort the run
}
```

> `setNextRequest` only affects the Collection Runner / Newman, not single **Send** clicks.

---

## Dynamic Variables (Faker)

Postman ships built-in Faker data generators. Use `{{$var}}` directly in a URL/body/header, or `pm.variables.replaceIn()` in a script.

```json
{
  "name": "{{$randomFullName}}",
  "email": "{{$randomEmail}}",
  "id": "{{$randomUUID}}",
  "createdAt": "{{$isoTimestamp}}"
}
```

Common ones:

| Variable | Example |
| --- | --- |
| `{{$randomUUID}}` | `f8c3de3d-1fea-4d7c-a8b0-29f63c4c3454` |
| `{{$randomEmail}}` | `Garett.Bode@yahoo.com` |
| `{{$randomFullName}}` | `Maximus Hane` |
| `{{$randomInt}}` | `1..1000` |
| `{{$timestamp}}` / `{{$isoTimestamp}}` | unix / ISO 8601 |
| `{{$guid}}` | a v4 GUID |

In a script:

```javascript
const email = pm.variables.replaceIn("{{$randomEmail}}");
pm.environment.set("testEmail", email);
```

---

## pm.sendRequest — Setup & Teardown

Fire an out-of-band HTTP call from inside any script. Perfect for **logging in during a pre-request script** so you never have to run Login manually.

```javascript
// Pre-request script: ensure we have a token before this request runs
if (!pm.environment.get("authToken")) {
  pm.sendRequest({
    url: pm.environment.get("baseUrl") + "/auth/login",
    method: "POST",
    header: { "Content-Type": "application/json" },
    body: {
      mode: "raw",
      raw: JSON.stringify({ email: "alice@example.com", password: "x" }),
    },
  }, function (err, res) {
    if (err) return console.log(err);
    pm.environment.set("authToken", res.json().token);
  });
}
```

You can also use it in a **teardown** test to clean up created records (e.g. delete a user you just made).

---

## Collection & Folder Level Scripts

Scripts set on a **collection** or **folder** run for *every* request inside it — DRY your auth and common assertions.

**Collection → Scripts → Pre-request** (set the bearer header once for all requests):

```javascript
const token = pm.collectionVariables.get("authToken");
if (token) {
  pm.request.headers.upsert({ key: "Authorization", value: "Bearer " + token });
}
```

**Collection → Scripts → Post-response** (a baseline assertion on every response):

```javascript
pm.test("No server error", () => pm.expect(pm.response.code).to.be.below(500));
```

Execution order for one request:

```
Collection pre-request → Folder pre-request → Request pre-request
        → SEND →
Collection tests → Folder tests → Request tests
```

> Even cleaner: set collection-level **Authorization → Bearer Token = `{{authToken}}`** in the Authorization tab, and let child requests *inherit* it. Then you don't need the header script at all.

---

## Running the Whole Collection

### Collection Runner (UI)

1. Click the collection → **Run**.
2. Choose order, iterations, delay, and (optionally) a **data file** (CSV/JSON) for data-driven runs.
3. **Run** → see pass/fail per request.

**Data-driven example** — a CSV:

```csv
email,password,expectedStatus
alice@example.com,x,200
nobody@example.com,x,401
```

In the Login test, reference columns via `pm.iterationData`:

```javascript
pm.test("Status matches data row", function () {
  const expected = Number(pm.iterationData.get("expectedStatus"));
  pm.expect(pm.response.code).to.equal(expected);
});
```

### Newman (CLI / CI)

[Newman](https://github.com/postmanlabs/newman) runs collections from the terminal — the key to API tests in CI. The commands below are run from `examples/testing/postman`.

```bash
# Install
pnpm add -g newman newman-reporter-htmlextra

# Run with the environment file
newman run postman-collection.json \
  -e postman-environment.json \
  --reporters cli,htmlextra \
  --reporter-htmlextra-export report.html

# Data-driven
newman run postman-collection.json -e postman-environment.json -d data.csv

# Fail-fast and bail on first failure (good for CI gates)
newman run postman-collection.json -e postman-environment.json --bail
```

Minimal **GitHub Actions** step:

```yaml
- name: Install dependencies
  run: pnpm install
- name: Start mock API
  run: |
    pnpm --dir examples/testing/postman/examples start &
    npx wait-on http://localhost:3000
- name: Run API tests
  run: |
    npx newman run examples/testing/postman/postman-collection.json \
      -e examples/testing/postman/postman-environment.json --bail
```

A non-zero exit code (any failed test) fails the pipeline.

---

## WebSocket Testing

The mock server exposes `ws://localhost:3000/ws`. It supports:

| Send | Server replies |
| --- | --- |
| *(on connect)* | `{ "type": "welcome", ... }` |
| any text | `{ "type": "echo", "data": ... }` |
| `{ "type": "ping" }` | `{ "type": "pong", "time": ... }` |
| `{ "type": "subscribe" }` | `{ "type": "subscribed" }` then a `tick` every second |
| `{ "type": "unsubscribe" }` | `{ "type": "unsubscribed" }` (ticker stops) |

### Connect in Postman

1. **New** → **WebSocket Request** (raw WebSocket, not Socket.IO).
2. URL: `{{wsUrl}}` (or `ws://localhost:3000/ws`) → **Connect**.
3. You'll see the `welcome` message arrive in the **Messages** panel.
4. In the **Compose** box, send:
   ```json
   { "type": "ping" }
   ```
   → a `pong` comes back. Try `{ "type": "subscribe" }` to watch the price ticker stream in, then `{ "type": "unsubscribe" }` to stop it.

### Asserting WebSocket messages

WebSocket requests have an **on message** script. Validate each incoming frame:

```javascript
// Runs for every message received
const msg = JSON.parse(pm.response.text());

if (msg.type === "tick") {
  pm.test("Tick has a numeric price", function () {
    pm.expect(msg.price).to.be.a("number").and.to.be.above(0);
    pm.expect(msg.symbol).to.equal("ACME");
  });
}
```

> Postman also supports **Socket.IO** and **MQTT** request types for event-based protocols. The raw WebSocket type above is the simplest and matches this mock.

---

## Mock Servers

Postman can host a **mock server** from saved example responses — useful when the real backend isn't ready.

1. Add an **example** to a request: send it, then **Save Response → Save as Example**.
2. Collection **⋯ → Mock collection** → Postman gives you a `https://<id>.mock.pstmn.io` URL.
3. Point `baseUrl` at that URL — Postman returns your saved examples, matched by path + query.

This complements the local `server.js`: use `server.js` for full behavior/logic, and Postman mocks for quick contract stubs you can share via a URL.

---

## Visualizing Responses

The **Visualize** tab renders a custom HTML/template view of a response — great for tables and dashboards.

```javascript
const res = pm.response.json();

const template = `
  <table style="width:100%; font-family: sans-serif;">
    <tr><th align="left">ID</th><th align="left">Name</th><th align="left">Role</th></tr>
    {{#each rows}}
      <tr><td>{{id}}</td><td>{{name}}</td><td>{{role}}</td></tr>
    {{/each}}
  </table>`;

pm.visualizer.set(template, { rows: res.users });
```

Open the **Visualize** tab on the response to see a rendered table instead of raw JSON.

---

## Tips & Troubleshooting

- **`{{var}}` shows up literally in the request** → no environment selected (top-right), or the variable is unset. Open the **eye icon** to inspect current values.
- **`pm.response.json()` throws** → the response isn't JSON (HTML error page, empty body). Guard with `pm.response.code` first, or use `pm.response.text()`.
- **Token not being sent** → check the **Headers** tab actually contains `Authorization: Bearer {{authToken}}`, or set it at the collection level and inherit.
- **`console.log` output** → open the **Postman Console** (`View → Show Postman Console`, or the bottom-left terminal icon). It shows the full sent request, including resolved variables and real headers.
- **Tests pass but assert nothing** → a `pm.test` with no `pm.expect` inside always "passes". Make sure each test actually asserts.
- **Sandbox limits** → scripts run in a sandbox: no `require` for arbitrary npm packages (a curated set like `lodash`, `moment`, `ajv`, `cheerio` is available); no filesystem access.
- **Newman exits 0 even with failures** → make sure you're on the failing collection/env; add `--bail` to stop on first failure and surface a non-zero exit for CI.

---

## Cheat Sheet

```javascript
// ── Request (pre-request) ──────────────────────────────
pm.request.headers.add({ key, value });
pm.request.headers.upsert({ key, value });
pm.request.url.toString();
pm.request.body.raw;

// ── Response (tests) ───────────────────────────────────
pm.response.json();            // parsed body
pm.response.text();            // raw body
pm.response.code;              // 200, 404, ...
pm.response.responseTime;      // ms
pm.response.headers.get("X");  // a header value

// ── Assertions (Chai) ──────────────────────────────────
pm.response.to.have.status(200);
pm.response.to.have.jsonSchema(schema);
pm.expect(x).to.equal(y);
pm.expect(x).to.be.a("string");
pm.expect(arr).to.include.members([...]);
pm.expect(obj).to.have.all.keys("a", "b");
pm.expect(n).to.be.within(1, 10);
pm.expect(x).to.be.oneOf([a, b]);

// ── Variables ──────────────────────────────────────────
pm.variables.get / set                  // local
pm.environment.get / set / unset         // environment
pm.collectionVariables.get / set         // collection
pm.globals.get / set                     // global
pm.iterationData.get("col")              // data file (Runner)

// ── Flow & I/O ─────────────────────────────────────────
pm.execution.setNextRequest("Name" | null);
pm.sendRequest(reqOrUrl, (err, res) => {});
pm.visualizer.set(template, data);
console.log(...);                        // Postman Console
```

---

## Related docs

- [backend-testing.md](backend-testing.md) — integration tests inside the backend codebase.
- [e2e-testing-playwright.md](e2e-testing-playwright.md) — the same API and a UI tested in code with Playwright.
- [load-testing.md](load-testing.md) — load and performance tests.
- [../api/rest/rest-api-design.md](../api/rest/rest-api-design.md) — the API contract these tests check.
