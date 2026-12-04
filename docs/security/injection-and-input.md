# Injection and Input Handling

🇬🇧 English | [🇹🇷 Türkçe](injection-and-input.tr.md)

This document covers what happens when untrusted input reaches an interpreter or the file system without a boundary: SQL built with string concatenation, sort columns taken straight from the query string, shell commands, file paths and uploads, catastrophic regular expressions, templates and Java deserialization. The common root cause is the same everywhere: data is mixed into code (a query, a command, a path, a template) instead of being passed as a separate parameter. The rule that prevents almost all of it: **validate on the server, and keep data and code apart.** Request validation rules themselves are defined in the [REST API Design Guide](../api/rest/rest-api-design.md) (section 9).

## Quick checklist

- [ ] Every SQL value is a bind parameter (`$1`, `?`, `:name`); no query is built with `+`, `fmt.Sprintf` or template literals.
- [ ] Identifiers that cannot be parameters (sort column, direction, table) are chosen from a server-side allowlist.
- [ ] Every request body, query and path parameter is validated on the server with a schema; client validation is only UX.
- [ ] File paths are never built from user input; files are addressed by ID, and any resolved path is checked against the base directory.
- [ ] Uploads have a size limit, a type check by content, a random server-side name, and are stored and served outside the application.
- [ ] No shell is invoked; external programs are started with an argument array and no user-controlled flags.
- [ ] Query filters accept only primitive values, never objects that could carry operators.
- [ ] Regular expressions applied to user input are linear-time or bounded by input length.
- [ ] User input is passed into templates as data, never compiled as a template.
- [ ] Java XML parsers disable DTDs; `ObjectInputStream` and polymorphic default typing are not used on untrusted data.

## 1. SQL built by string concatenation

**Mistake:** A value from the request is inserted into SQL with string concatenation, `fmt.Sprintf`, `String.format` or a template literal.

**Why it is dangerous:** The database cannot tell the developer's SQL from the attacker's. A crafted value can change the `WHERE` clause to return every row, read other tables, or modify data. One such query in a forgotten admin endpoint is enough to dump the whole database, including password hashes.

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

In Spring, use `:name` parameters in `@Query` and `JdbcTemplate`/`NamedParameterJdbcTemplate`; concatenation inside a JPQL string is as dangerous as in native SQL. ORMs protect you only through their parameterized API; every `raw`, `native` or `unsafe` escape hatch needs the same care.

**How to catch it:** Enable `gosec` (rules G201/G202) in Go and Semgrep or SpotBugs/Find Security Bugs in Java. In review, any SQL string that contains `+`, `%s`, `${` or `.format(` is a finding until proven otherwise.

## 2. Dynamic ORDER BY and column names

**Mistake:** The sort field or direction from the query string (`?sort=createdAt&dir=desc`) is concatenated into the SQL, because identifiers cannot be bind parameters.

**Why it is dangerous:** Developers who parameterize every value often forget this one place. `ORDER BY` accepts expressions, so an attacker can use it to infer data one bit at a time or cause errors that leak information. The same applies to dynamic column lists, table names and `GROUP BY`.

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

The REST guide already requires that an unknown sort field returns 400; the allowlist above is how that rule also protects the database.

**How to catch it:** Search for `ORDER BY` followed by `+` or a format verb. A test that sends `sort=` with an unknown value must get 400 (or the default order), never a database error.

## 3. Trusting client-side validation only

**Mistake:** Validation lives in the React form, the Flutter form or the OpenAPI document, and the server accepts whatever JSON arrives.

**Why it is dangerous:** The client is under the attacker's control; anyone can call the API with `curl`. Without server validation, negative quantities, prices sent by the client, 10 MB strings, unexpected fields and wrong types reach the business logic and the database, where they become logic bugs, injection vectors or crashes.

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

In Go use `go-playground/validator` on request structs; in Spring use `@Valid` with Bean Validation on DTOs. Accepting fields that the client must not set (`role`, `tenantId`) is mass assignment, covered in [API Vulnerabilities](api-vulnerabilities.md).

**How to catch it:** Every handler that reads a body, query or path parameter must have a schema in front of it. Send requests that skip the UI (wrong types, extra fields, huge strings, negative numbers) in integration tests.

## 4. Path traversal in file download and upload

**Mistake:** A file name or path from the request is joined to a base directory and opened.

**Why it is dangerous:** Sequences such as `../` (and their encoded forms) walk out of the intended directory. The attacker reads configuration files, `.env`, private keys or other tenants' files, or, on upload, writes a file where it will be executed or overwrite something important.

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

In Go 1.24+, `os.OpenRoot` gives a directory handle that refuses to open anything outside it, including through symlinks. The best fix in all languages is not to use user input as a path at all: store files under a generated key (UUID) and keep the original name only as metadata.

**How to catch it:** `gosec` G304 and Semgrep flag file access with tainted paths. Review every `Paths.get`, `filepath.Join`, `path.join` and `fs.readFile` whose argument comes from a request.

## 5. Unsafe file uploads

**Mistake:** The upload type is decided by the file extension or the client's `Content-Type`, the original file name is kept, there is no size limit, and files are stored under the web root or served inline from the application's domain.

**Why it is dangerous:** An "image" that is really HTML or SVG with script, served from your domain, runs in your users' browsers with their session (stored XSS). A file stored in a directory the server executes becomes remote code execution. Huge or decompression-bomb files fill the disk or exhaust memory.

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

The safe handler runs each upload through these checks in order:

```mermaid
flowchart LR
    U["POST /avatars"] --> B{"bodyLimit<br/>2 MB"}
    B -- "too large" --> X["Rejected"]
    B --> F{"file is a File?"}
    F -- no --> E400["400 FILE_REQUIRED"]
    F -- yes --> T{"fileTypeFromBuffer<br/>in ALLOWED?"}
    T -- no --> E415["415 UNSUPPORTED_FILE_TYPE"]
    T -- yes --> K["Key: avatars/randomUUID.ext"]
    K --> S["storage.put (private)"]
    S --> OK["201 with id"]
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

When serving uploads, send `X-Content-Type-Options: nosniff`, the stored `Content-Type`, and `Content-Disposition: attachment` for anything that is not a known-safe image. Serve from object storage with signed URLs or a separate domain, never from the API's origin. Do not accept SVG or HTML unless you sanitize it; re-encoding images also strips hidden content. Scan with an antivirus if users download each other's files.

**How to catch it:** Review every upload handler for: size limit, content-based type check, generated name, storage location, and response headers on download.

## 6. OS command injection

**Mistake:** A command line is built from user input and run through a shell (`exec` in Node, `sh -c` in Go, `Runtime.exec(String)` in Java).

**Why it is dangerous:** The shell interprets characters such as `;`, `|`, `$()` and backticks, so a crafted file name or parameter runs arbitrary commands with the application's privileges: reading secrets, opening a reverse connection, or pivoting inside the Docker network. Even without a shell, a value that starts with `-` can be read as an option by the target program (argument injection).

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

In Go, `exec.CommandContext(ctx, "magick", inPath, "-resize", "256x256", outPath)` is safe in the same way; `exec.Command("sh", "-c", ...)` is not. Prefer a library over spawning a process at all. If a user value must be an argument, validate it against a strict pattern and reject anything starting with `-`.

**How to catch it:** Search for `exec(`, `spawn(` with `shell: true`, `sh -c`, `bash -c`, `Runtime.getRuntime().exec`. `gosec` G204 and `eslint-plugin-security` (`detect-child-process`) flag these.

## 7. NoSQL and JSON operator injection

**Mistake:** A request field is placed directly into a query filter object, so a client can send an object (`{ "$ne": null }`) where a string was expected.

**Why it is dangerous:** The value becomes an operator instead of a literal: a login lookup matches any user, a filter returns other users' records. This affects MongoDB drivers and any query builder that accepts filter objects for a field.

```ts
// ❌ body.email may be an object with operators
const user = await db.collection('users').findOne({ email: body.email })
```

```ts
// ✅ the schema guarantees a plain string before it reaches the query
const { email } = z.object({ email: z.string().email().max(254) }).parse(body)
const user = await db.collection('users').findOne({ email })
```

**How to catch it:** Any filter built from `req.body` or `req.query` without a schema is a finding. Test endpoints with object and array values in place of strings.

## 8. Regular expression denial of service (ReDoS)

**Mistake:** A backtracking regex with nested or overlapping quantifiers (such as `(a+)+` or `(\w+\s?)*`) is applied to user input of unbounded length.

**Why it is dangerous:** On certain inputs, backtracking engines (JavaScript, Java, PCRE) take exponential time. One request with a few dozen characters can block a Node event loop or a Java worker thread for seconds or minutes, and a handful of them take the service down.

```ts
// ❌ nested quantifiers, no length limit
const EMAIL = /^([a-zA-Z0-9_.+-])+@(([a-zA-Z0-9-])+\.)+([a-zA-Z0-9]{2,4})+$/
if (!EMAIL.test(input)) throw new Error('invalid email')
```

```ts
// ✅ a maintained validator plus a length bound before any regex runs
const Email = z.string().max(254).email()
```

Go's `regexp` package uses RE2 semantics and runs in linear time, so this class of bug does not apply there; it does apply to Java's `java.util.regex` and to Node. Always bound input length before matching.

**How to catch it:** `eslint-plugin-regexp` (`regexp/no-super-linear-backtracking`) and `eslint-plugin-security` (`detect-unsafe-regex`) flag risky patterns. Review hand-written regexes on request paths.

## 9. Server-side template injection

**Mistake:** User input is used as the template source (compiled), instead of being passed as data to a fixed template.

**Why it is dangerous:** Template engines can call methods and access objects. When the attacker controls the template text, they can read server data and, in many engines (FreeMarker, Velocity, Thymeleaf expressions, Jinja), execute code on the server.

```ts
// ❌ Handlebars: the user's text becomes template code
const html = Handlebars.compile(`<p>Hello ${req.name}</p>`)({})
```

```ts
// ✅ fixed template, user input only as escaped data
const greeting = Handlebars.compile('<p>Hello {{name}}</p>')
const html = greeting({ name: req.name })
```

If users must customize emails or documents, offer a small set of placeholders and substitute them yourself, or use a sandboxed, logic-less engine. In Thymeleaf, never build expressions or view names from request values.

**How to catch it:** Search for `compile(`, `new Template(`, `processTemplate` and view names built from request data.

## 10. XXE and unsafe deserialization (Java)

**Mistake:** XML is parsed with default parser settings, or untrusted bytes are deserialized with `ObjectInputStream` or Jackson polymorphic default typing.

**Why it is dangerous:** With DTDs enabled, an XML document can reference external entities and make the server read local files or call internal URLs (XXE, often leading to SSRF). Java native deserialization and polymorphic typing let the sender choose which classes are instantiated; with the right classes on the classpath this leads to remote code execution.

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

**How to catch it:** Find Security Bugs and Semgrep have rules for XXE and unsafe deserialization. Search for `ObjectInputStream`, `readObject`, `activateDefaultTyping`, `enableDefaultTyping` and `JsonTypeInfo.Id.CLASS`.

## References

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
- Related: [REST API Design Guide](../api/rest/rest-api-design.md) (sections 9 and 13), [API Vulnerabilities](api-vulnerabilities.md), [Frontend Security](frontend-security.md)
