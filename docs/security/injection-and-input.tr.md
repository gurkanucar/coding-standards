# Injection ve Girdi İşleme

[🇬🇧 English](injection-and-input.md) | 🇹🇷 Türkçe

Bu doküman, güvenilmeyen girdi bir sınırdan geçmeden bir yorumlayıcıya veya dosya sistemine ulaştığında olanları anlatır: string birleştirmeyle kurulan SQL, doğrudan query string'den alınan sıralama kolonları, shell komutları, dosya yolları ve upload'lar, felaket düzeyinde yavaşlayan regex'ler, template'ler ve Java deserialization. Hepsinin kök nedeni aynıdır: veri, ayrı bir parametre olarak geçmek yerine koda (sorguya, komuta, yola, template'e) karıştırılır. Neredeyse hepsini önleyen kural: **doğrulamayı sunucuda yap, veriyi ve kodu ayrı tut.** İstek doğrulama kurallarının kendisi [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md)'nde (bölüm 9) tanımlanır.

## Hızlı kontrol listesi

- [ ] Her SQL değeri bir bind parametresidir (`$1`, `?`, `:name`); hiçbir sorgu `+`, `fmt.Sprintf` veya template literal ile kurulmaz.
- [ ] Parametre olamayan tanımlayıcılar (sıralama kolonu, yön, tablo) sunucudaki bir izin listesinden seçilir.
- [ ] Her request body'si, query ve path parametresi sunucuda bir şemayla doğrulanır; istemci doğrulaması sadece UX içindir.
- [ ] Dosya yolları kullanıcı girdisinden kurulmaz; dosyalara ID ile erişilir ve çözülen her yolun base klasörün içinde kaldığı kontrol edilir.
- [ ] Upload'ların boyut sınırı, içeriğe göre tip kontrolü ve sunucuda üretilmiş rastgele bir adı vardır; uygulamanın dışında saklanır ve sunulur.
- [ ] Shell çağrılmaz; harici programlar argüman dizisiyle ve kullanıcı kontrolünde flag olmadan başlatılır.
- [ ] Sorgu filtreleri sadece primitif değer kabul eder; operatör taşıyabilecek nesne kabul etmez.
- [ ] Kullanıcı girdisine uygulanan regex'ler doğrusal zamanlıdır veya girdi uzunluğu sınırlıdır.
- [ ] Kullanıcı girdisi template'e veri olarak verilir, asla template olarak derlenmez.
- [ ] Java XML parser'larında DTD kapalıdır; güvenilmeyen veride `ObjectInputStream` ve polimorfik default typing kullanılmaz.

## 1. String birleştirmeyle kurulan SQL

**Hata:** Request'ten gelen bir değer SQL'e string birleştirme, `fmt.Sprintf`, `String.format` veya template literal ile eklenir.

**Neden tehlikeli:** Veritabanı geliştiricinin SQL'ini saldırganınkinden ayırt edemez. Özel hazırlanmış bir değer `WHERE` koşulunu bütün satırları döndürecek şekilde değiştirebilir, başka tabloları okuyabilir ya da veriyi değiştirebilir. Unutulmuş bir admin endpoint'indeki tek bir böyle sorgu, parola hash'leri dahil bütün veritabanını dışarı aktarmaya yeter.

```go
// ❌ pgx: the email becomes part of the SQL text
q := fmt.Sprintf("SELECT id, email FROM users WHERE email = '%s'", email)
row := pool.QueryRow(ctx, q)
```

```go
// ✅ pgx: the value travels separately from the SQL text
row := pool.QueryRow(ctx, "SELECT id, email FROM users WHERE email = $1", email)

// LIKE search: keep the pattern in SQL, the user text as a parameter
rows, err := pool.Query(ctx,
	"SELECT id, name FROM products WHERE name ILIKE '%' || $1 || '%' LIMIT 50", term)
```

Spring'de `@Query` ve `JdbcTemplate`/`NamedParameterJdbcTemplate` içinde `:name` parametreleri kullanılır; JPQL string'i içinde birleştirme yapmak native SQL'deki kadar tehlikelidir. ORM'ler sadece parametreli API'leri üzerinden koruma sağlar; her `raw`, `native` veya `unsafe` kaçış yolu aynı özeni ister.

**Nasıl yakalanır:** Go'da `gosec` (G201/G202 kuralları), Java'da Semgrep veya SpotBugs/Find Security Bugs açılır. Review'da `+`, `%s`, `${` veya `.format(` içeren her SQL string'i, aksi kanıtlanana kadar bulgudur.

## 2. Dinamik ORDER BY ve kolon adları

**Hata:** Query string'deki sıralama alanı veya yönü (`?sort=createdAt&dir=desc`) SQL'e birleştirilir, çünkü tanımlayıcılar bind parametresi olamaz.

**Neden tehlikeli:** Her değeri parametreleyen geliştiriciler bile bu tek yeri çoğu zaman unutur. `ORDER BY` ifade kabul eder; saldırgan bunu veriyi bit bit çıkarmak ya da bilgi sızdıran hatalar üretmek için kullanabilir. Aynısı dinamik kolon listeleri, tablo adları ve `GROUP BY` için de geçerlidir.

```go
// ❌ identifiers from the request go straight into SQL
q := "SELECT id, total, created_at FROM orders WHERE customer_id = $1 ORDER BY " +
	r.URL.Query().Get("sort") + " " + r.URL.Query().Get("dir")
```

```go
// ✅ map public names to fixed SQL; unknown values are rejected with 400
var sortColumns = map[string]string{
	"createdAt": "created_at",
	"total":     "total",
}

col, ok := sortColumns[r.URL.Query().Get("sort")]
if !ok {
	col = "created_at"
}
dir := "DESC"
if r.URL.Query().Get("dir") == "asc" {
	dir = "ASC"
}
q := "SELECT id, total, created_at FROM orders WHERE customer_id = $1 ORDER BY " + col + " " + dir + ", id"
```

REST rehberi bilinmeyen bir sıralama alanının 400 dönmesini zaten zorunlu tutar; yukarıdaki izin listesi bu kuralın veritabanını da korumasını sağlar.

**Nasıl yakalanır:** Arkasından `+` veya bir format ifadesi gelen `ORDER BY`'lar aranır. `sort=` ile bilinmeyen bir değer gönderen test 400 (veya varsayılan sıralama) almalı, asla veritabanı hatası almamalıdır.

## 3. Sadece istemci tarafı doğrulamaya güvenmek

**Hata:** Doğrulama React formunda, Flutter formunda veya OpenAPI dokümanında yaşar; sunucu gelen her JSON'u kabul eder.

**Neden tehlikeli:** İstemci saldırganın kontrolündedir; herkes API'yi `curl` ile çağırabilir. Sunucu doğrulaması yoksa negatif miktarlar, istemcinin gönderdiği fiyatlar, 10 MB'lık string'ler, beklenmeyen alanlar ve yanlış tipler iş mantığına ve veritabanına ulaşır; orada mantık hatasına, injection vektörüne veya çökmeye dönüşür.

```ts
// ❌ Hono: the body is used as-is
app.post('/orders', async (c) => {
  const body = await c.req.json()
  const order = await orders.create({ ...body, customerId: c.get('userId') })
  return c.json(order, 201)
})
```

```ts
// ✅ Hono + zod: strict schema, bounded values, price computed on the server
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'

const CreateOrder = z
  .object({
    productId: z.string().uuid(),
    quantity: z.number().int().min(1).max(100),
    note: z.string().trim().max(500).optional(),
  })
  .strict()

app.post('/orders', zValidator('json', CreateOrder), async (c) => {
  const input = c.req.valid('json')
  const product = await products.get(input.productId)
  const order = await orders.create({
    customerId: c.get('userId'),
    productId: product.id,
    quantity: input.quantity,
    unitPrice: product.price, // never from the request
    note: input.note,
  })
  return c.json(order, 201)
})
```

Go'da request struct'larında `go-playground/validator`, Spring'de DTO'larda Bean Validation ile `@Valid` kullanılır. İstemcinin set etmemesi gereken alanları (`role`, `tenantId`) kabul etmek mass assignment'tır ve [API Açıkları](api-vulnerabilities.tr.md) dokümanında anlatılır.

**Nasıl yakalanır:** Body, query veya path parametresi okuyan her handler'ın önünde bir şema olmalıdır. Entegrasyon testlerinde UI'ı atlayan istekler (yanlış tipler, fazla alanlar, çok uzun string'ler, negatif sayılar) gönderilir.

## 4. Dosya indirme ve yüklemede path traversal

**Hata:** Request'ten gelen bir dosya adı veya yol bir base klasöre eklenir ve açılır.

**Neden tehlikeli:** `../` gibi diziler (ve encode edilmiş halleri) hedeflenen klasörün dışına çıkar. Saldırgan konfigürasyon dosyalarını, `.env`'i, private key'leri veya başka tenant'ların dosyalarını okur; upload'da ise çalıştırılacağı veya önemli bir şeyin üzerine yazacağı bir yere dosya yazar.

```java
// ❌ Spring: the request decides which file is read
@GetMapping("/files")
public ResponseEntity<Resource> download(@RequestParam String name) {
    Path file = Paths.get("/data/uploads/" + name);
    return ResponseEntity.ok(new FileSystemResource(file));
}
```

```java
// ✅ look the file up by ID; if a path must be resolved, verify it stays inside the base
private static final Path BASE = Path.of("/data/uploads").toAbsolutePath().normalize();

@GetMapping("/files/{id}")
public ResponseEntity<Resource> download(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
    StoredFile meta = files.findOwned(id, jwt.getSubject())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    Path file = BASE.resolve(meta.storageKey()).normalize();
    if (!file.startsWith(BASE)) {
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
    return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                    .filename(meta.originalName(), StandardCharsets.UTF_8).build().toString())
            .body(new FileSystemResource(file));
}
```

Go 1.24 ve sonrasında `os.OpenRoot`, symlink'ler dahil dışındaki hiçbir şeyi açmayan bir klasör handle'ı verir. Bütün dillerde en iyi çözüm kullanıcı girdisini hiç yol olarak kullanmamaktır: dosyalar üretilmiş bir key (UUID) altında saklanır, orijinal ad sadece metadata olarak tutulur.

**Nasıl yakalanır:** `gosec` G304 ve Semgrep, kirli yollarla yapılan dosya erişimlerini işaretler. Argümanı request'ten gelen her `Paths.get`, `filepath.Join`, `path.join` ve `fs.readFile` gözden geçirilir.

## 5. Güvensiz dosya upload'ları

**Hata:** Upload tipi dosya uzantısına veya istemcinin `Content-Type`'ına göre belirlenir, orijinal dosya adı korunur, boyut sınırı yoktur; dosyalar web root altında saklanır ya da uygulamanın domain'inden inline sunulur.

**Neden tehlikeli:** Aslında HTML veya script içeren SVG olan bir "resim", sizin domain'inizden sunulduğunda kullanıcılarınızın tarayıcısında onların session'ıyla çalışır (stored XSS). Sunucunun çalıştırdığı bir klasöre konan dosya uzaktan kod çalıştırmaya dönüşür. Çok büyük dosyalar veya decompression bomb'lar diski doldurur ya da belleği tüketir.

```ts
// ❌ trusts the extension, keeps the user's name, writes into the public folder
app.post('/avatars', async (c) => {
  const body = await c.req.parseBody()
  const file = body['file'] as File
  if (!file.name.endsWith('.png')) return c.json({ code: 'UNSUPPORTED_FILE_TYPE' }, 415)
  await writeFile(`./public/uploads/${file.name}`, Buffer.from(await file.arrayBuffer()))
  return c.json({ url: `/uploads/${file.name}` }, 201)
})
```

Güvenli handler her upload'u sırasıyla bu kontrollerden geçirir:

```mermaid
flowchart LR
    U["POST /avatars"] --> B{"bodyLimit<br/>2 MB"}
    B -- "çok büyük" --> X["Reddedilir"]
    B --> F{"file bir File mı?"}
    F -- hayır --> E400["400 FILE_REQUIRED"]
    F -- evet --> T{"fileTypeFromBuffer<br/>ALLOWED içinde mi?"}
    T -- hayır --> E415["415 UNSUPPORTED_FILE_TYPE"]
    T -- evet --> K["Key: avatars/randomUUID.ext"]
    K --> S["storage.put (private)"]
    S --> OK["id ile 201"]
```

```ts
// ✅ size limit, type by content, random key, private storage
import { bodyLimit } from 'hono/body-limit'
import { fileTypeFromBuffer } from 'file-type'

const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp'])

app.post('/avatars', bodyLimit({ maxSize: 2 * 1024 * 1024 }), async (c) => {
  const body = await c.req.parseBody()
  const file = body['file']
  if (!(file instanceof File)) return c.json({ code: 'FILE_REQUIRED' }, 400)

  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = await fileTypeFromBuffer(bytes)
  if (!type || !ALLOWED.has(type.mime)) return c.json({ code: 'UNSUPPORTED_FILE_TYPE' }, 415)

  const key = `avatars/${crypto.randomUUID()}.${type.ext}`
  await storage.put(key, bytes, { contentType: type.mime })
  return c.json({ id: key }, 201)
})
```

Upload'lar sunulurken `X-Content-Type-Options: nosniff`, saklanan `Content-Type` ve güvenli olduğu bilinen resimler dışındaki her şey için `Content-Disposition: attachment` gönderilir. Dosyalar imzalı URL'lerle object storage'dan ya da ayrı bir domain'den sunulur, asla API'nin origin'inden değil. Sanitize edilmedikçe SVG veya HTML kabul edilmez; resimleri yeniden encode etmek de gizli içeriği temizler. Kullanıcılar birbirlerinin dosyalarını indiriyorsa antivirüs taraması yapılır.

**Nasıl yakalanır:** Her upload handler'ında şunlar kontrol edilir: boyut sınırı, içeriğe dayalı tip kontrolü, üretilmiş ad, saklama yeri ve indirmedeki response header'ları.

## 6. OS command injection

**Hata:** Kullanıcı girdisinden bir komut satırı kurulur ve bir shell üzerinden çalıştırılır (Node'da `exec`, Go'da `sh -c`, Java'da `Runtime.exec(String)`).

**Neden tehlikeli:** Shell `;`, `|`, `$()` ve backtick gibi karakterleri yorumlar; özel hazırlanmış bir dosya adı veya parametre, uygulamanın yetkileriyle istenen komutu çalıştırır: secret'ları okumak, dışarıya bağlantı açmak ya da Docker ağı içinde başka servislere geçmek. Shell olmasa bile `-` ile başlayan bir değer hedef program tarafından seçenek olarak okunabilir (argument injection).

```ts
// ❌ Node: the string is parsed by /bin/sh
import { exec } from 'node:child_process'

exec(`magick ${uploadPath} -resize 256x256 ${outPath}`)
```

```ts
// ✅ no shell; fixed program, arguments as an array, paths generated by the server
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const inPath = `/tmp/work/${crypto.randomUUID()}.png`
const outPath = `/tmp/work/${crypto.randomUUID()}.png`
await run('magick', [inPath, '-resize', '256x256', outPath], { timeout: 10_000 })
```

Go'da `exec.CommandContext(ctx, "magick", inPath, "-resize", "256x256", outPath)` aynı şekilde güvenlidir; `exec.Command("sh", "-c", ...)` değildir. Mümkünse process başlatmak yerine bir kütüphane tercih edilir. Bir kullanıcı değerinin argüman olması gerekiyorsa sıkı bir desene göre doğrulanır ve `-` ile başlayan her şey reddedilir.

**Nasıl yakalanır:** `exec(`, `shell: true` ile `spawn(`, `sh -c`, `bash -c`, `Runtime.getRuntime().exec` aranır. `gosec` G204 ve `eslint-plugin-security` (`detect-child-process`) bunları işaretler.

## 7. NoSQL ve JSON operatör injection'ı

**Hata:** Bir request alanı doğrudan bir sorgu filtresi nesnesine konur; böylece istemci string beklenen yere bir nesne (`{ "$ne": null }`) gönderebilir.

**Neden tehlikeli:** Değer bir sabit yerine operatöre dönüşür: login sorgusu herhangi bir kullanıcıyla eşleşir, bir filtre başka kullanıcıların kayıtlarını döndürür. Bu durum MongoDB driver'larını ve bir alan için filtre nesnesi kabul eden her query builder'ı etkiler.

```ts
// ❌ body.email may be an object with operators
const user = await db.collection('users').findOne({ email: body.email })
```

```ts
// ✅ the schema guarantees a plain string before it reaches the query
const { email } = z.object({ email: z.string().email().max(254) }).parse(body)
const user = await db.collection('users').findOne({ email })
```

**Nasıl yakalanır:** Şema olmadan `req.body` veya `req.query`'den kurulan her filtre bulgudur. Endpoint'ler string yerine nesne ve dizi değerleriyle test edilir.

## 8. Regex ile servis dışı bırakma (ReDoS)

**Hata:** İç içe veya çakışan quantifier'lara sahip (`(a+)+` ya da `(\w+\s?)*` gibi) backtracking yapan bir regex, uzunluğu sınırsız kullanıcı girdisine uygulanır.

**Neden tehlikeli:** Bazı girdilerde backtracking motorları (JavaScript, Java, PCRE) üstel zaman harcar. Birkaç düzine karakterlik tek bir istek, bir Node event loop'unu ya da bir Java worker thread'ini saniyelerce veya dakikalarca kilitleyebilir; birkaç tanesi servisi düşürür.

```ts
// ❌ nested quantifiers, no length limit
const EMAIL = /^([a-zA-Z0-9_.+-])+@(([a-zA-Z0-9-])+\.)+([a-zA-Z0-9]{2,4})+$/
if (!EMAIL.test(input)) throw new Error('invalid email')
```

```ts
// ✅ a maintained validator plus a length bound before any regex runs
const Email = z.string().max(254).email()
```

Go'nun `regexp` paketi RE2 semantiğini kullanır ve doğrusal zamanda çalışır; bu hata sınıfı orada geçerli değildir. Java'nın `java.util.regex`'i ve Node için ise geçerlidir. Eşleştirmeden önce girdi uzunluğu her zaman sınırlanır.

**Nasıl yakalanır:** `eslint-plugin-regexp` (`regexp/no-super-linear-backtracking`) ve `eslint-plugin-security` (`detect-unsafe-regex`) riskli desenleri işaretler. Request yolundaki elle yazılmış regex'ler gözden geçirilir.

## 9. Server-side template injection

**Hata:** Kullanıcı girdisi sabit bir template'e veri olarak verilmek yerine template kaynağı olarak kullanılır (derlenir).

**Neden tehlikeli:** Template motorları metot çağırabilir ve nesnelere erişebilir. Template metnini saldırgan kontrol ettiğinde sunucudaki veriyi okuyabilir ve birçok motorda (FreeMarker, Velocity, Thymeleaf ifadeleri, Jinja) sunucuda kod çalıştırabilir.

```ts
// ❌ Handlebars: the user's text becomes template code
const html = Handlebars.compile(`<p>Hello ${req.name}</p>`)({})
```

```ts
// ✅ fixed template, user input only as escaped data
const greeting = Handlebars.compile('<p>Hello {{name}}</p>')
const html = greeting({ name: req.name })
```

Kullanıcıların e-postaları veya dokümanları özelleştirmesi gerekiyorsa küçük bir placeholder seti sunulur ve yer değiştirme kodla yapılır, ya da sandbox'lı, mantıksız (logic-less) bir motor kullanılır. Thymeleaf'te ifadeler veya view adları asla request değerlerinden kurulmaz.

**Nasıl yakalanır:** `compile(`, `new Template(`, `processTemplate` ve request verisinden kurulan view adları aranır.

## 10. XXE ve güvensiz deserialization (Java)

**Hata:** XML varsayılan parser ayarlarıyla parse edilir ya da güvenilmeyen byte'lar `ObjectInputStream` veya Jackson polimorfik default typing ile deserialize edilir.

**Neden tehlikeli:** DTD açıkken bir XML dokümanı harici entity'lere referans verip sunucuya yerel dosyaları okutabilir ya da iç URL'leri çağırtabilir (XXE, çoğu zaman SSRF'e yol açar). Java native deserialization ve polimorfik typing, hangi sınıfların oluşturulacağını gönderene seçtirir; classpath'te uygun sınıflar varsa bu uzaktan kod çalıştırmaya varır.

```java
// ❌ default factory (DTDs allowed), native deserialization, default typing
DocumentBuilder db = DocumentBuilderFactory.newInstance().newDocumentBuilder();
Object obj = new ObjectInputStream(request.getInputStream()).readObject();
mapper.activateDefaultTyping(mapper.getPolymorphicTypeValidator());
```

```java
// ✅ DTDs disabled; JSON bound to concrete DTOs with a closed set of subtypes
DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
dbf.setXIncludeAware(false);
dbf.setExpandEntityReferences(false);

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes({
    @JsonSubTypes.Type(value = CardPayment.class, name = "CARD"),
    @JsonSubTypes.Type(value = BankTransfer.class, name = "BANK_TRANSFER"),
})
public sealed interface PaymentMethod permits CardPayment, BankTransfer {}
```

**Nasıl yakalanır:** Find Security Bugs ve Semgrep'in XXE ve güvensiz deserialization için kuralları vardır. `ObjectInputStream`, `readObject`, `activateDefaultTyping`, `enableDefaultTyping` ve `JsonTypeInfo.Id.CLASS` aranır.

## Kaynaklar

- [OWASP Top 10 A03:2021 Injection](https://owasp.org/Top10/A03_2021-Injection/)
- [OWASP Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Injection_Prevention_Cheat_Sheet.html)
- [OWASP SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
- [OWASP Query Parameterization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Query_Parameterization_Cheat_Sheet.html)
- [OWASP Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)
- [OWASP OS Command Injection Defense Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [OWASP Path Traversal](https://owasp.org/www-community/attacks/Path_Traversal)
- [OWASP Regular expression Denial of Service (ReDoS)](https://owasp.org/www-community/attacks/Regular_expression_Denial_of_Service_-_ReDoS)
- [OWASP XML External Entity Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/XML_External_Entity_Prevention_Cheat_Sheet.html)
- [OWASP Deserialization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Deserialization_Cheat_Sheet.html)
- [Go `os.Root`](https://pkg.go.dev/os#Root)
- [Go `regexp` (RE2 syntax, linear time)](https://pkg.go.dev/regexp)
- İlgili: [REST API Tasarım Rehberi](../api/rest/rest-api-design.tr.md) (bölüm 9 ve 13), [API Açıkları](api-vulnerabilities.tr.md), [Frontend Güvenliği](frontend-security.tr.md)
