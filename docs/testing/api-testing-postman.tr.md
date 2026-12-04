# Postman ile API Testi

[🇬🇧 English](api-testing-postman.md) | 🇹🇷 Türkçe

Postman ile API test etmeye dair uygulamalı, baştan sona bir rehber. Yanında çalıştırılabilir bir mock sunucu (REST + WebSocket), içe aktarılmaya hazır bir collection ve bir environment dosyası gelir; böylece aşağıdaki her örnek gerçekten çalıştırılabilir.

Aynı mock sunucuyu [e2e-testing-playwright.tr.md](e2e-testing-playwright.tr.md) içindeki Playwright testleri de kullanır. Backend kodunun kendisinin nasıl test edildiği için [backend-testing.tr.md](backend-testing.tr.md), yük ve performans testleri için [load-testing.tr.md](load-testing.tr.md) dokümanına bakın. Aşağıda assertion'ı yapılan status kodları, hata formatı ve pagination [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) rehberine uyar.

---

## Bu klasörde neler var

Tüm dosyalar [`examples/testing/postman`](https://github.com/gurkanucar/coding-standards/tree/main/examples/testing/postman) altındadır:

| Dosya | Amaç |
| --- | --- |
| [`examples/server.js`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/examples/server.js) | Çalıştırılabilir mock REST + WebSocket API (Express + ws) |
| [`examples/package.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/examples/package.json) | Dependency'ler (`express`, `ws`) ve başlatma script'leri |
| [`postman-collection.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/postman-collection.json) | İçe aktarılabilir collection — Auth, Users, Items, testleriyle birlikte |
| [`postman-environment.json`](https://github.com/gurkanucar/coding-standards/blob/main/examples/testing/postman/postman-environment.json) | İçe aktarılabilir environment — `baseUrl`, `wsUrl`, token'lar |

---

## Başlarken

### 1. Mock sunucuyu başlat

Mock sunucu bu repo'nun bir pnpm workspace paketidir. Repo kökünden:

```bash
pnpm install
pnpm --dir examples/testing/postman/examples start
```

Şunu görmelisiniz:

```
🚀 Mock API server running at http://localhost:3000
WebSocket:
  ws://localhost:3000/ws  (echo / ping-pong / price ticker)
```

> Dosya değiştiğinde otomatik yeniden başlatmak için `pnpm --dir examples/testing/postman/examples dev` kullanın.

### 2. Postman'e içe aktar

1. **Import** → `postman-collection.json` **ve** `postman-environment.json` dosyalarını sürükleyin (ikisi de `examples/testing/postman` altında).
2. Sağ üstteki environment seçicisinden **"Mock API — Local"** seçin.
3. **Auth → Login** request'ini açıp **Send**'e basın. Token, request'in test script'i tarafından environment'a otomatik kaydedilir; diğer bütün request'ler onu kullanır.

Bütün döngü bu kadar: **Bir kez login → token yakalanır → istediğini çalıştır.**

### 3. Postman'in işleyişi

Her Postman request'inin iki script yuvası vardır:

```
┌─────────────────┐   send    ┌──────────────┐  receive  ┌────────────────────┐
│ Pre-request     │ ────────▶ │  HTTP / WS   │ ────────▶ │ Post-response      │
│ Script          │           │  request     │           │ Script ("Tests")   │
│ (build/sign)    │           └──────────────┘           │ (assert & extract) │
└─────────────────┘                                       └────────────────────┘
```

- **Pre-request Script** gönderimden *önce* çalışır: header ekler, request'i imzalar, değer hesaplar.
- **Post-response Script** ("Tests" sekmesi, `pm.test(...)`) gönderimden *sonra* çalışır: assertion yapar ve bir sonraki request için veri kaydeder.

`pm.*` nesnesi request'e, response'a, değişkenlere ve assertion'lara erişim API'nizdir (`pm` arka planda Chai'nin `expect`'ini kullanır).

---

## Değişkenler ve kapsamlar

Postman `{{var}}` ifadesini kapsamları **en dardan en genişe** doğru arayarak çözer. Uyan en dar kapsamı seçin.

| Kapsam | Script'te nasıl set edilir | Ömrü | Ne için |
| --- | --- | --- | --- |
| **Local** | `pm.variables.set()` | Yalnızca tek bir request çalışması | Script içindeki geçici değerler |
| **Data** | (Runner'da CSV/JSON'dan) | Mevcut iterasyon | Veri odaklı test satırları |
| **Environment** | `pm.environment.set()` | Environment değiştirilene kadar | `baseUrl`, token'lar, ortama özel ayarlar |
| **Collection** | `pm.collectionVariables.set()` | Collection ile birlikte | Collection'la birlikte gelen ortak varsayılanlar |
| **Global** | `pm.globals.set()` | Her yerde | Nadiren — collection'lar arası değerler |

```javascript
// Read (resolves through the scope chain)
const url = pm.environment.get("baseUrl");

// Write
pm.environment.set("authToken", token);
pm.collectionVariables.set("userId", id);

// Remove
pm.environment.unset("nextPage");
```

> **Kural:** secret'lar ve makineye özel ayarlar → **environment**; collection'la birlikte dağıtılan değerler → **collection**; gerçekten collection'lar arası değilse **global**'den kaçının.

---

## Pre-request script'leri

### Request body'sine dinamik alanlar eklemek

Ham bir JSON body'yi temizleyin (`//` ile başlayan yorum satırlarını atın) ve göndermeden önce canlı değerlerle doldurun:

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

**Ne yapar:** yorum satırlarını siler, ardından bir timestamp, `userId` ve `sessionId` ekler; body geçerli bir JSON değilse hatayı düzgünce ele alır.

### Göndermeden hemen önce değer hesaplamak

```javascript
// Generate a unique idempotency key for this request
pm.variables.set("idempotencyKey", "key_" + Date.now());

// Add it as a header (available as {{idempotencyKey}} in the Headers tab)
pm.request.headers.add({ key: "Idempotency-Key", value: pm.variables.get("idempotencyKey") });
```

---

## Post-response script'leri (testler)

Bunlar **Tests** sekmesinde çalışır. Her `pm.test(name, fn)` **Test Results** panelinde gösterilen bir assertion'dır.

![Status 400 bekleyen Postman post-response script'i ve başarısız test sonucu: 400 status kodu beklenirken 200 geldi](images/postman-post-response-test.png)

### Authentication ve token yönetimi

Sonraki request'lerin authenticate olabilmesi için token'ları alıp saklayın:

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

### Temel response doğrulama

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

### Alan doğrulama

**Varlık ve tip:**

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

**Uzunluklar ve boyutlar:**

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

**Boolean'lar ve koşullu kontroller:**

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

### Karmaşık veri doğrulama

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

**Schema doğrulama** (contract testing için en iyisi — bütün yapıyı tek seferde doğrular):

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

### Pagination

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

### Veri çıkarma ve saklama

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

## Request zincirleme (iş akışları)

Temel kalıp: **bir request bir değeri kaydeder, sonraki request onu kullanır.** ID'leri elle kopyalamadan gerçekçi bir akış böyle kurulur.

```
Login ──saves──▶ {{authToken}} ──used by──▶ Get Users ──saves──▶ {{userId}}
                                                                     │
                                                            used by  ▼
                                                Update User / Delete User
```

**Login → Tests** içinde:

```javascript
const res = pm.response.json();
pm.collectionVariables.set("authToken", res.token);
```

**Get Users → Tests** içinde (ilk id'yi yakala):

```javascript
const res = pm.response.json();
if (res.users.length) pm.collectionVariables.set("userId", res.users[0].id);
```

**Update User → URL** içinde: `{{baseUrl}}/users/{{userId}}` — elle kopyala/yapıştır yok.

### `pm.execution.setNextRequest` ile dallanma

Collection Runner içinde akışı yönetebilirsiniz:

```javascript
// Skip to a named request, or stop the run
if (pm.response.code === 401) {
  pm.execution.setNextRequest("Login");   // re-auth then continue
} else if (pm.response.code >= 500) {
  pm.execution.setNextRequest(null);      // abort the run
}
```

> `setNextRequest` yalnızca Collection Runner / Newman'i etkiler, tek tek **Send** tıklamalarını etkilemez.

---

## Dinamik değişkenler (Faker)

Postman yerleşik Faker veri üreteçleriyle gelir. `{{$var}}` ifadesini doğrudan URL/body/header içinde ya da script'te `pm.variables.replaceIn()` ile kullanın.

```json
{
  "name": "{{$randomFullName}}",
  "email": "{{$randomEmail}}",
  "id": "{{$randomUUID}}",
  "createdAt": "{{$isoTimestamp}}"
}
```

Sık kullanılanlar:

| Değişken | Örnek |
| --- | --- |
| `{{$randomUUID}}` | `f8c3de3d-1fea-4d7c-a8b0-29f63c4c3454` |
| `{{$randomEmail}}` | `Garett.Bode@yahoo.com` |
| `{{$randomFullName}}` | `Maximus Hane` |
| `{{$randomInt}}` | `1..1000` |
| `{{$timestamp}}` / `{{$isoTimestamp}}` | unix / ISO 8601 |
| `{{$guid}}` | bir v4 GUID |

Script içinde:

```javascript
const email = pm.variables.replaceIn("{{$randomEmail}}");
pm.environment.set("testEmail", email);
```

---

## pm.sendRequest — setup ve teardown

Herhangi bir script'in içinden ayrı bir HTTP çağrısı yapar. **Pre-request script'inde login olmak** için idealdir; böylece Login'i hiç elle çalıştırmanız gerekmez.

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

Bunu oluşturulan kayıtları temizlemek için bir **teardown** testinde de kullanabilirsiniz (örneğin az önce oluşturduğunuz kullanıcıyı silmek).

---

## Collection ve klasör seviyesinde script'ler

Bir **collection**'a ya da **klasöre** tanımlanan script'ler içindeki *her* request için çalışır; auth'u ve ortak assertion'ları tekrar etmekten kurtarır.

**Collection → Scripts → Pre-request** (bearer header'ını tüm request'ler için bir kez set et):

```javascript
const token = pm.collectionVariables.get("authToken");
if (token) {
  pm.request.headers.upsert({ key: "Authorization", value: "Bearer " + token });
}
```

**Collection → Scripts → Post-response** (her response için temel bir assertion):

```javascript
pm.test("No server error", () => pm.expect(pm.response.code).to.be.below(500));
```

Tek bir request için çalışma sırası:

```
Collection pre-request → Folder pre-request → Request pre-request
        → SEND →
Collection tests → Folder tests → Request tests
```

> Daha da temizi: Authorization sekmesinde collection seviyesinde **Authorization → Bearer Token = `{{authToken}}`** ayarlayın ve alt request'lerin bunu *miras almasına* (inherit) izin verin. O zaman header script'ine hiç gerek kalmaz.

---

## Bütün collection'ı çalıştırmak

### Collection Runner (arayüz)

1. Collection'a tıklayın → **Run**.
2. Sırayı, iterasyon sayısını, gecikmeyi ve (isteğe bağlı) veri odaklı çalıştırmalar için bir **data file** (CSV/JSON) seçin.
3. **Run** → her request için başarılı/başarısız sonucu görün.

**Veri odaklı örnek** — bir CSV:

```csv
email,password,expectedStatus
alice@example.com,x,200
nobody@example.com,x,401
```

Login testinde kolonlara `pm.iterationData` ile erişin:

```javascript
pm.test("Status matches data row", function () {
  const expected = Number(pm.iterationData.get("expectedStatus"));
  pm.expect(pm.response.code).to.equal(expected);
});
```

### Newman (CLI / CI)

[Newman](https://github.com/postmanlabs/newman) collection'ları terminalden çalıştırır; CI'da API testlerinin anahtarıdır. Aşağıdaki komutlar `examples/testing/postman` içinden çalıştırılır.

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

En sade **GitHub Actions** adımı:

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

Sıfırdan farklı bir çıkış kodu (herhangi bir başarısız test) pipeline'ı kırar.

---

## WebSocket testi

Mock sunucu `ws://localhost:3000/ws` adresini açar. Desteklenenler:

| Gönderilen | Sunucunun cevabı |
| --- | --- |
| *(bağlanınca)* | `{ "type": "welcome", ... }` |
| herhangi bir metin | `{ "type": "echo", "data": ... }` |
| `{ "type": "ping" }` | `{ "type": "pong", "time": ... }` |
| `{ "type": "subscribe" }` | `{ "type": "subscribed" }`, ardından her saniye bir `tick` |
| `{ "type": "unsubscribe" }` | `{ "type": "unsubscribed" }` (ticker durur) |

### Postman'de bağlanmak

1. **New** → **WebSocket Request** (Socket.IO değil, ham WebSocket).
2. URL: `{{wsUrl}}` (ya da `ws://localhost:3000/ws`) → **Connect**.
3. **Messages** panelinde `welcome` mesajının geldiğini görürsünüz.
4. **Compose** kutusundan şunu gönderin:
   ```json
   { "type": "ping" }
   ```
   → bir `pong` döner. Fiyat ticker'ının akışını izlemek için `{ "type": "subscribe" }`, durdurmak için `{ "type": "unsubscribe" }` deneyin.

### WebSocket mesajlarında assertion

WebSocket request'lerinin bir **on message** script'i vardır. Gelen her frame'i doğrulayın:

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

> Postman event tabanlı protokoller için **Socket.IO** ve **MQTT** request tiplerini de destekler. Yukarıdaki ham WebSocket tipi en basitidir ve bu mock'a uyar.

---

## Mock sunucular

Postman, kaydedilmiş örnek response'lardan bir **mock sunucu** barındırabilir; gerçek backend hazır değilken işe yarar.

1. Bir request'e **example** ekleyin: gönderin, ardından **Save Response → Save as Example**.
2. Collection **⋯ → Mock collection** → Postman size bir `https://<id>.mock.pstmn.io` URL'i verir.
3. `baseUrl`'i bu URL'e yönlendirin; Postman, path + query ile eşleşen kayıtlı örneklerinizi döner.

Bu, yerel `server.js`'i tamamlar: tam davranış/mantık için `server.js`'i, URL ile paylaşılabilen hızlı contract taslakları için Postman mock'larını kullanın.

---

## Response'ları görselleştirmek

**Visualize** sekmesi bir response'u özel bir HTML/şablon görünümüyle çizer; tablolar ve dashboard'lar için idealdir.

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

Ham JSON yerine çizilmiş bir tablo görmek için response'taki **Visualize** sekmesini açın.

---

## İpuçları ve sorun giderme

- **`{{var}}` request'te olduğu gibi görünüyor** → environment seçilmemiş (sağ üst) ya da değişken set edilmemiş. Mevcut değerleri görmek için **göz ikonunu** açın.
- **`pm.response.json()` hata fırlatıyor** → response JSON değil (HTML hata sayfası, boş body). Önce `pm.response.code` ile kontrol edin ya da `pm.response.text()` kullanın.
- **Token gönderilmiyor** → **Headers** sekmesinde gerçekten `Authorization: Bearer {{authToken}}` olduğunu kontrol edin ya da collection seviyesinde set edip miras aldırın.
- **`console.log` çıktısı** → **Postman Console**'u açın (`View → Show Postman Console` ya da sol alttaki terminal ikonu). Çözülmüş değişkenler ve gerçek header'lar dahil, gönderilen request'in tamamını gösterir.
- **Testler geçiyor ama hiçbir şeyi kontrol etmiyor** → içinde `pm.expect` olmayan bir `pm.test` her zaman "geçer". Her testin gerçekten assertion yaptığından emin olun.
- **Sandbox sınırları** → script'ler bir sandbox'ta çalışır: rastgele npm paketleri için `require` yoktur (`lodash`, `moment`, `ajv`, `cheerio` gibi seçilmiş bir set mevcuttur); dosya sistemine erişim yoktur.
- **Newman başarısız testlere rağmen 0 ile çıkıyor** → doğru collection/environment'ı çalıştırdığınızdan emin olun; ilk hatada durmak ve CI için sıfırdan farklı çıkış kodu almak için `--bail` ekleyin.

---

## Kısa referans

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

## İlgili dokümanlar

- [backend-testing.tr.md](backend-testing.tr.md) — backend kod tabanı içindeki entegrasyon testleri.
- [e2e-testing-playwright.tr.md](e2e-testing-playwright.tr.md) — aynı API'nin ve bir arayüzün Playwright ile kodda test edilmesi.
- [load-testing.tr.md](load-testing.tr.md) — yük ve performans testleri.
- [../api/rest/rest-api-design.tr.md](../api/rest/rest-api-design.tr.md) — bu testlerin kontrol ettiği API sözleşmesi.
