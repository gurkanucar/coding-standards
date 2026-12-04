# Playwright ile API ve E2E Testi

[🇬🇧 English](e2e-testing-playwright.md) | 🇹🇷 Türkçe

Postman rehberinde ([api-testing-postman.tr.md](api-testing-postman.tr.md)) kullanılan mock API'yi bu kez [Playwright](https://playwright.dev) ile test eden uygulamalı bir rehber. İki katmanı kapsar:

1. **API testi**: hızlı, HTTP seviyesinde testler (login → CRUD). `examples/testing/postman/examples` içindeki mock sunucuya karşı **tamamen çalıştırılabilir**.
2. **Tarayıcı / UI E2E**: gerçek bir tarayıcıyı login formundan geçirip sayfada CRUD yaptırmak. **Bu da çalıştırılabilir**: mock sunucu `/app` adresinde küçük bir demo SPA sunar; tarayıcının yazmasını, tıklamasını ve satır silmesini gözünüzle izleyebilirsiniz.

Çalıştırılabilir proje [`examples/testing/playwright`](https://github.com/gurkanucar/engineering-handbook/tree/main/examples/testing/playwright) altındadır. Bu testlerin unit ve integration testlerinin yanında nerede durduğu için [backend-testing.tr.md](backend-testing.tr.md), yük ve performans testleri için [load-testing.tr.md](load-testing.tr.md) dokümanına bakın.

> **API mi E2E mi, hangisini yazmalıyım?** API testleri hızlı ve kararlıdır; sözleşmeyi (status, body, header) doğrular. UI testleri daha yavaştır ama tüm stack'in gerçek bir kullanıcı için çalıştığını kanıtlar. Sağlıklı bir test paketi çoğunlukla API testlerinden oluşur; üstünde kritik akışları kapsayan ince bir UI katmanı bulunur.

---

## Bu klasörde neler var

Tüm yollar `examples/testing/playwright` klasörüne göredir.

| Dosya | Amaç |
| --- | --- |
| `playwright.config.js` | Config; mock sunucuyu `webServer` ile otomatik başlatır |
| `package.json` | `@playwright/test` + script'ler |
| `tests/fixtures.js` | Özel fixture'lar: `api` (authenticated), `anon`, `authToken` |
| `tests/api/auth.spec.js` | Login, register, 401 negatif testleri |
| `tests/api/users.spec.js` | Users: pagination, filtre, tam CRUD yaşam döngüsü |
| `tests/api/items.spec.js` | Items: filtreler, fiyat aralığı, CRUD |
| `tests/ui/auth.setup.js` | Session'ı bir kez kaydeden tarayıcı login'i |
| `tests/ui/users.spec.js` | Demo SPA'ya karşı UI CRUD akışı |
| `tests/ui/pages/UsersPage.js` | `/app` sayfası için Page Object Model |

Demo frontend'in kendisi mock sunucunun içindedir: [`examples/testing/postman/examples/public/app.html`](https://github.com/gurkanucar/engineering-handbook/blob/main/examples/testing/postman/examples/public/app.html) (`http://localhost:3000/app` adresinde sunulur).

---

## Başlarken

Playwright projesi bu repo'nun bir pnpm workspace paketidir. Aşağıdakileri repo kökünden çalıştırın:

```bash
pnpm install                                                      # installs @playwright/test (and the mock server deps)
pnpm --dir examples/testing/playwright test:api                   # API suite (auto-starts the mock server)

# To run the UI tests in a real browser:
pnpm --dir examples/testing/playwright exec playwright install chromium   # one-time browser download (~150MB)
pnpm --dir examples/testing/playwright test:headed                # opens Chromium so you can WATCH it
```

`examples/testing/playwright` içindeyken kısa biçim de çalışır (`pnpm test:api`, `pnpm test:headed`, ...). Dokümanın geri kalanındaki komutlar kısa biçimi kullanır.

API testleri şöyle geçer:

```
Running 13 tests using 4 workers
  ✓  Auth › login returns a token and the user
  ✓  Users › full lifecycle: create → read → update → delete
  ...
  13 passed (1.7s)
```

> **API testleri için tarayıcı indirmek gerekmez.** `playwright install chromium` sadece UI testleri için gerekir.

### Tarayıcının kendi kendine çalışmasını izleyin

Gerçek bir kullanıcı gibi tıkladığını görmek için:

```bash
pnpm test:watch                       # ← BEST for watching: headed, one window at a time
pnpm test:headed                      # headed but parallel (multiple windows at once)
pnpm test:ui                          # interactive UI mode: timeline + DOM snapshots
```

**Hız ayarı.** Her tarayıcı aksiyonu `slowMo` ile yavaşlatılır (varsayılan **800ms**, `playwright.config.js` → `use.launchOptions` içinde ayarlı). Dosyayı değiştirmeden her çalıştırmada ayarlayabilirsiniz:

```bash
SLOWMO=1500 pnpm test:watch           # very slow, easy to follow
SLOWMO=400  pnpm test:watch           # a bit quicker
SLOWMO=0    pnpm test:api             # full speed (use this in CI)
```

> Hız ayarı neden önemli: akış sadece birkaç aksiyondan oluşur, `slowMo` 0 iken her şey bir anda olup biter. `pnpm test:watch` testleri sırayla çalıştırır ve her tıklama/doldurma öncesinde 800ms bekler; böylece ne olduğunu gerçekten görebilirsiniz.

İzleyeceğiniz akış: tarayıcı `/app`'i açar, login formunu doldurur ve **Sign in**'e tıklar (`setup` adımında); ardından dashboard yüklenir, forma yeni bir kullanıcı yazılıp **Save**'e basılır (bir satır belirir) ve son olarak **Delete** satırı siler.

`playwright.config.js` içindeki `webServer` bloğu `../postman/examples`'ı otomatik başlatır ve sonra kapatır. Kendi başlattığınız bir sunucuyu hedeflemek için `BASE_URL` verin:

```bash
BASE_URL=http://localhost:3000 pnpm test:api
```

---

## Bir Playwright testi nasıl kurulur

```javascript
import { test, expect } from "@playwright/test";

test("a descriptive name", async ({ api }) => {  // { } destructures fixtures
  const res = await api.get("/users");           // act
  expect(res.ok()).toBeTruthy();                 // assert
});
```

- **`test(name, fn)`** bir test tanımlar. İlişkili testler `test.describe(...)` ile gruplanır.
- **Destructure edilen argüman** (`{ api }`, `{ page }`, `{ request }`) *fixture*'ları getirir: Playwright onları ihtiyaç anında kurar, test bitince kaldırır.
- **`expect`** Playwright'ın assertion kütüphanesidir. UI tarafında *otomatik bekleyen ve retry eden* matcher'ları vardır (örneğin `toBeVisible()` görünür olana ya da timeout olana kadar retry eder).
- Testler varsayılan olarak **izole ve paraleldir**; her biri kendi context'ini alır.

Kullanacağınız yerleşik fixture'lar:

| Fixture | Ne verir |
| --- | --- |
| `request` | Bir `APIRequestContext` (`baseURL` uygulanmış HTTP istemcisi) |
| `page` | Bir tarayıcı sekmesi |
| `context` | Bir tarayıcı context'i (izole cookie/storage) |
| `baseURL` | Konfigüre edilmiş base URL |

`fixtures.js` içinde üç tane de kendimiz ekliyoruz: **`api`** (authenticated HTTP), **`anon`** (auth'suz), **`authToken`** (ham token).

---

## Login → CRUD akışı (API)

Bu mock, **Bearer token** ile authentication yapar: `POST /auth/login` → `{ token }` → korumalı her çağrıda `Authorization: Bearer <token>` gönderilir. Endpoint'ler [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) dokümanındaki kurallara uyar. Akışın tamamı:

```mermaid
flowchart LR
  L[login] --> T[token]
  T --> C["POST /users (oluştur)"]
  C --> R["GET /users/:id (oku)"]
  C --> U["PUT /users/:id (güncelle)"]
  R --> U
  U --> D["DELETE /users/:id"]
```

### Fixture'lar: bir kez login ol, her yerde kullan

[`tests/fixtures.js`](https://github.com/gurkanucar/engineering-handbook/blob/main/examples/testing/playwright/tests/fixtures.js) **worker başına bir kez** login olur ve her teste önceden authenticate edilmiş bir context verir. Bir spec içinde login'i asla tekrarlamazsınız. Kısaltılmış hali:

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

**Neden worker-scoped?** Pahalı kısım login'dir. Worker-scoped bir fixture login'i bir kez yapar ve token'ı o worker'ın çalıştırdığı tüm testlerle paylaşır. Bu, her testte ayrı login olmaktan çok daha hızlıdır ve paralel worker'lar arasında izolasyon korunur.

```mermaid
flowchart TD
    W["Worker process"] --> L["authToken (scope: worker)<br/>POST /auth/login, bir kez"]
    L --> A1["Test 1 için api fixture'ı<br/>Authorization: Bearer token"]
    L --> A2["Test 2 için api fixture'ı<br/>Authorization: Bearer token"]
    A1 --> T1["Test 1"]
    A2 --> T2["Test 2"]
```

> Testler bu durumda `@playwright/test` yerine `../fixtures`'dan import eder:
> ```javascript
> import { test, expect } from "../fixtures";
> test("...", async ({ api }) => { /* api is already authed */ });
> ```

### Tam CRUD yaşam döngüsü

`tests/api/users.spec.js` dosyasından: gerçek bir id üzerinde create → read → update → delete adımlarını zincirleyen tek bir test (sabit kodlanmış veri yok):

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

**Kendi kendine yeten veriye** dikkat edin: zaman damgalı e-posta çakışmaları önler ve test, oluşturduğunu silerek arkasını toplar. Böylece paket tekrar tekrar çalıştırılabilir ve paralel çalışmaya güvenli kalır.

### Assertion referansı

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

## Tarayıcı / UI E2E testi

Mock sunucu `/app` adresinde küçük bir demo SPA sunar (login formu + oluşturma/silme destekli bir kullanıcı tablosu); bu yüzden `tests/ui/` altındaki dosyalar ona karşı gerçekten çalışır. Kendi uygulamanızı test etmek için `baseURL`'i ona yönlendirip selector'ları uyarlayın; aşağıdaki kalıplar aynen taşınır.

### Locator'lar: doğru seçim yöntemi

CSS/XPath yerine **role/label/text** locator'larını tercih edin. Dayanıklıdırlar ve aynı anda erişilebilirliği de doğrularlar. Locator'lar **otomatik bekler**, elle `sleep` gerekmez.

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

Aksiyonlar ve assertion'lar otomatik olarak bekler/retry eder:

```javascript
await page.getByLabel("Email").fill("alice@example.com");
await page.getByRole("button", { name: "Sign in" }).click();
await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
```

### storageState ile session'ı yeniden kullanma

UI'da session bir Bearer header'da değil, **cookie / localStorage**'da tutulur. Kalıp şudur: bir **setup project** içinde bir kez login olun, session'ı bir dosyaya kaydedin ve her testte yeniden kullanın.

```mermaid
flowchart LR
    S["setup project<br/>auth.setup.js"] -->|"bir kez login"| F[".auth/user.json<br/>(cookies + localStorage)"]
    F -->|storageState| C["chromium project<br/>dependencies: setup"]
    C --> T["Her UI testi login olmuş başlar"]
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

Bu, `playwright.config.js` içinde zaten bağlı: önce `setup` project'i çalışır, `chromium` onun kaydettiği session'ı kullanır:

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

Artık her UI testi **zaten login olmuş** halde başlar; testlerde login için tekrar eden kod kalmaz.

### Page Object Model

Her ekranın selector'larını ve aksiyonlarını bir sınıfa sarın; spec'ler niyeti anlatır, selector'lar tek yerde durur. `tests/ui/pages/UsersPage.js`:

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

### UI Login → CRUD akışı

Session yeniden kullanılıp bir page object da olunca spec küçücük kalır ve bir kullanıcı hikayesi gibi okunur (`tests/ui/users.spec.js`):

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

## Testleri çalıştırma

Bunları `examples/testing/playwright` içinde çalıştırın ya da repo kökünden başlarına `pnpm --dir examples/testing/playwright` ekleyin.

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

## Hata ayıklama: UI mode, trace viewer, codegen

- **UI mode**: test geliştirmenin en iyi yolu. Zamanda geri gidilebilen bir zaman çizelgesi, DOM anlık görüntüleri ve locator seçicisi olan, watch modunda çalışan bir uygulama:
  ```bash
  pnpm test:ui            # playwright test --ui
  ```
- **Trace viewer**: bir çalıştırmanın tam kaydı (DOM, network, console). Config, trace'i `on-first-retry` ile kaydeder; birini açmak için:
  ```bash
  pnpm exec playwright show-trace test-results/<...>/trace.zip
  ```
- **Inspector / adım adım debugger**:
  ```bash
  pnpm exec playwright test --debug
  ```
- **Codegen**: uygulamanızda gezinin, locator'ları ve aksiyonları Playwright sizin için yazsın:
  ```bash
  pnpm codegen            # playwright codegen http://localhost:3000/app
  ```
  (Codegen'in kaydedecek bir sayfası olması için önce mock sunucuyu repo kökünden `pnpm --dir examples/testing/postman/examples start` ile başlatın.)

---

## CI (GitHub Actions)

API testleri tarayıcı gerektirmez, bu yüzden CI hafiftir. Mock sunucuyu `webServer` sizin için ayağa kaldırır.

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

Başarısız bir assertion sıfır olmayan kodla çıkar ve job'ı başarısız yapar.

---

## Postman ve Playwright karşılaştırması

Karşılaştırmanın Postman tarafı [api-testing-postman.tr.md](api-testing-postman.tr.md) dokümanında anlatılır.

| | Postman / Newman | Playwright |
| --- | --- | --- |
| En iyi olduğu iş | Hızlı API keşfi, paylaşılabilir collection'lar | Kod öncelikli API **ve** tarayıcı E2E |
| Session'ı yeniden kullanma | Token, test script'inde environment variable'ına kaydedilir | Worker fixture (API) / `storageState` (UI) |
| Assertion'lar | Chai (`pm.expect`) | Playwright `expect` (UI'da otomatik retry eder) |
| Nasıl saklanır | JSON collection + environment | Repo'da versiyonlanan `.js`/`.ts` dosyaları |
| CI | `newman run ...` | `playwright test` |
| Tarayıcı/UI | ✗ | ✓ (öne çıkan özelliği) |

İkisi birbirini tamamlar: elle kurcalama ve hızlı sözleşme kontrolleri için Postman'i tutun; testleri kodda, paralel ve gerçek tarayıcı kapsamıyla istediğinizde Playwright'ı kullanın. İkisi de bu repo'daki **aynı mock sunucuya** istek atabilir.

---

## Kopya kağıdı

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
