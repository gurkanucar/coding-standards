# REST API Design Guide

🇬🇧 English | [🇹🇷 Türkçe](rest-api-design.tr.md)

## 1. Purpose and core principles

This guide defines how to design an HTTP/JSON API, whatever language or framework it is written in. The goal is that every API from the same team behaves the same way, so a client can use what it learns once everywhere. The examples use a domain-neutral order system (`orders`, `customers`, `products`).

The guide rests on eight principles:

1. **A contract is recommended.** An API should have an OpenAPI contract, but this is not required. The contract can be written first (contract-first) or generated from code (code-first). If a contract exists, it must match the actual behavior (section 15).
2. **Use HTTP's own semantics.** Success and failure are expressed with the status code, caching with ETags, retry safety with the method. These are not reinvented inside the body.
3. **Consistency beats cleverness.** The same problem is solved the same way on every endpoint: the same envelope, the same error format, the same pagination, the same naming.
4. **Codes for machines, messages for humans.** Every error and warning has a fixed `code` field. Client logic relies on this code; the text is for display only.
5. **Nothing is unbounded.** Every list is paginated or has a structural upper bound; every file and every batch operation has a limit. If all of the data is needed, a separate purpose-built endpoint is provided (section 7).
6. **No unvalidated input.** Every field in the request (body, query, path, header) is validated on the server, with limits that fit its type and business rules. No field gets in without validation (section 9).
7. **Don't leak.** Errors do not expose internals (stack traces, SQL, the existence of another tenant's data).
8. **Backward compatibility is recommended.** Prefer extending a published contract over breaking it. If a breaking change is needed, make it deliberately; section 14 explains when a new version is required.

**Wording in this guide:** Rules marked *Required* are followed without exception. Rules marked *Recommended* may be departed from only with a written justification.

## 2. URL and resource design

A URL identifies a **resource** (a noun); the HTTP method says what to do with it.

| Rule | Correct | Wrong |
| --- | --- | --- |
| Plural nouns | `/orders` | `/order`, `/getOrders` |
| kebab-case paths | `/order-items` | `/orderItems`, `/order_items` |
| camelCase JSON fields | `createdAt`, `totalAmount` | `created_at`, `TotalAmount` |
| UPPER\_SNAKE\_CASE enum values | `"status": "IN_TRANSIT"` | `"in_transit"`, `"InTransit"`, `"IN-TRANSIT"` |
| No verbs in the URL (for CRUD) | `DELETE /orders/42` | `POST /orders/42/delete` |
| At most one level of nesting | `/orders/42/items` | `/customers/7/orders/42/items/3` |
| No trailing slash | `/orders` | `/orders/` |

**Why uppercase enum values?** Error codes (`ORDER_ALREADY_SHIPPED`) are written the same way, so every constant value in the API follows a single spelling rule. This spelling also maps one-to-one to Java, Kotlin and C# enum names and needs no extra conversion (such as `@JsonValue`). Field names stay camelCase; only the values are uppercase.

**Nested paths:** A sub-resource sits under its parent when it is listed and created (`GET/POST /orders/42/items`). Once created, it is accessed through its own root path (`GET/PATCH/DELETE /order-items/9`). This keeps URLs short, and reaching a single resource does not require knowing its parent's ID.

**State transitions (action endpoints):** If a resource has a state machine (draft → pending approval → approved), each transition is called through its own verb sub-path with `POST`:

```http
POST /orders/42/confirm
POST /orders/42/cancel
POST /orders/42/ship
```

Do not use `PATCH /orders/42 { "status": "SHIPPED" }`. Each transition has its own authorization rule, precondition, optional body (such as a cancellation reason) and side effects (email, stock, accounting record). Hiding all of this behind a single `status` field blurs both authorization and the contract.

**Non-resource operations:** Operations that do not map to a resource, such as calculations or searches, get a verb-named root path and use `POST`: `POST /price-quotes`, `POST /search`. Where possible, model the operation as a resource: "create a price quote" instead of "calculate price".

**Tenant information does not go in the URL.** The company a user belongs to is read from the token. A structure like `/companies/5/orders` invites attempts with another company's ID.

## 3. HTTP methods

Each method has a fixed meaning; clients, proxies and retry mechanisms behave according to that meaning.

| Method | Use | Success response | Idempotent |
| --- | --- | --- | --- |
| GET | Read; no side effects | 200, 304 | Yes |
| POST | Create, action, start an async job | 201, 200, 202 | No (made safe with `Idempotency-Key`) |
| PUT | Replace a resource entirely, or upsert | 200, 201 | Yes |
| PATCH | Partial update | 200 | No |
| DELETE | Delete | 204 | Yes |

**The difference between PUT and PATCH:** With PUT, a field that is not sent reverts to its default value; with PATCH, a field that is not sent stays as it is. PUT fits cases where the client knows the entire resource (user settings, the pivot record of an N-N relationship). Use PATCH for general updates.

**PATCH format: JSON Merge Patch (RFC 7396).** The content type is `application/merge-patch+json`. It has three rules:

- A field that is not sent does not change.
- A field sent as `null` is cleared.
- An empty body (`{}`) returns 422; the contract states this with `minProperties: 1`.

```http
PATCH /orders/42
Content-Type: application/merge-patch+json
If-Match: "7"

{ "note": null, "shippingAddress": { "line2": "Apt 4" } }
```

This request clears the `note` field, updates only the `line2` field of the address, and touches nothing else.

**DELETE is idempotent.** The recommended behavior is to return 404 for a request that tries to delete an already deleted record; but the second call breaks nothing. Operations such as "log out" or "mark notification as read" always return 204, even if the operation has already been done.

**GET changes nothing.** A GET request does not create records, increment counters or change state. Browsers, crawlers and caches may repeat a GET as often as they like.

## 4. Status codes

The status code tells the **category** of the error; the `code` field in the body tells the error itself. HTTP has no code for "insufficient stock" or "credit limit exceeded", and it does not need one:

```text
409 Conflict  +  "code": "INSUFFICIENT_STOCK"
 ↑ category        ↑ actual error
```

### Codes in use

| Code | When |
| --- | --- |
| 200 OK | Successful read, update or action (with a body) |
| 201 Created | Record created; returns the `Location` header and the created record |
| 202 Accepted | Job queued, not finished yet; tracked via `Location` |
| 204 No Content | Successful, no body to return |
| 302 Found | File download; redirect to a signed storage URL |
| 304 Not Modified | `If-None-Match` matched, data unchanged |
| 400 Bad Request | The request could not be parsed: malformed JSON, wrongly typed query parameter, out-of-range `size`, unknown sort field |
| 401 Unauthorized | Credentials missing, invalid or expired |
| 402 Payment Required | Plan or billing limit (optional; 403 may be chosen instead, as long as it is consistent) |
| 403 Forbidden | Identity is valid but lacks permission for this operation |
| 404 Not Found | The resource does not exist **or belongs to a tenant the user is not allowed to see** |
| 405 Method Not Allowed | The path exists but does not support this method; returns the `Allow` header |
| 409 Conflict | The data is valid but the resource's current state does not allow the operation |
| 410 Gone | The resource existed but is no longer available (expired link, invitation, export) |
| 412 Precondition Failed | `If-Match` did not match; the record changed after you read it |
| 413 / 415 | File or body too large / unsupported content type |
| 422 Unprocessable Content | The JSON is valid but fails validation or a business rule |
| 428 Precondition Required | This operation requires `If-Match`, but it was not sent |
| 429 Too Many Requests | Rate limit or quota; returns the `Retry-After` header |
| 500 Internal Server Error | Unexpected error; returns only the `traceId` |
| 502 / 503 / 504 | Upstream service error / temporarily unavailable (with `Retry-After`) / timeout |

### Decision tree for business errors

When choosing a code for a business rule violation, ask the questions in order; the first "yes" determines the code:

1. Is the identity unknown? → **401**
2. Does this user lack the right to do this? → **403** (`SELF_APPROVAL_FORBIDDEN`, `EMAIL_NOT_VERIFIED`)
3. Does the resource not exist, or can the user not see it? → **404**
4. Does the submitted data violate a rule? Would the same request pass with different data? → **422** (`PRODUCT_DISCONTINUED`, `DELIVERY_DATE_IN_PAST`)
5. Is the data valid, but the resource's **current state** does not allow it? Could the same request pass at another time? → **409** (`ORDER_ALREADY_SHIPPED`, `INSUFFICIENT_STOCK`)
6. Was a quota or rate limit hit? → **429**
7. Was a paid plan limit hit? → **402** or **403**

In practice, almost all business errors fall into the 403, 409 and 422 categories.

### Commonly confused pairs

**400 vs 422:** If the body or a parameter cannot be parsed (malformed JSON, text where a number is expected, `size=500`), return 400. If it was parsed but the content breaks a rule (required field missing, negative amount, date in the past), return 422. The benefit of the distinction: 400 usually means a bug in the client code, while 422 is a condition to show to the user on the form.

**409 vs 422:** The question is "is the data wrong, or the timing?" A user who wants to cancel an order sends a valid request, but gets 409 if the order has already been shipped. If the same user sends a delivery date in the past, they get 422 regardless of timing.

**401 vs 403:** 401 means "I don't know who you are"; 403 means "I know who you are, but I won't allow it". A client that gets 401 refreshes its token or redirects to the login screen; a client that gets 403 does not retry.

**403 vs 404:** If the user must **not know that a resource exists** (another tenant's data), return 404. If they can see it exists but cannot act on it, return 403.

### Prohibitions

- **No made-up status codes** (460, 499, 7xx). HTTP defines only the 100–599 range. Unknown codes throw exceptions in some clients and count as success in others. Gateways may convert them to 502, and monitoring miscalculates the error rate.
- **Never return `{ "success": false }` with `200`.** Caches, retries, logs and code generators all treat such a request as successful.
- **Do not return 400 for everything.** It is not wrong as such, but it gives the client no information.

## 5. Success response structure

Every success response uses the same envelope: `{ "data": ..., "meta": ... }`. Errors do not use this envelope; they are returned in the RFC 9457 Problem format (section 6). The status code, not the body, tells success from failure.

| Field | Required | Content |
| --- | --- | --- |
| `data` | Yes | A single record (object), a list (array) or an operation result |
| `meta` | No | Pagination info, totals, report generation time, `notice` |
| `meta.notice` | No | A single warning or info message that the client cannot know on its own |

### Single record

```http
GET /orders/42
```

```json
{
  "data": {
    "id": 42,
    "status": "CONFIRMED",
    "total": { "amount": "1250.50", "currency": "TRY" },
    "createdAt": "2026-11-20T09:30:00Z"
  }
}
```

### List

```json
{
  "data": [ { "id": 42, "...": "..." }, { "id": 41, "...": "..." } ],
  "meta": { "page": 1, "size": 20, "totalItems": 137, "totalPages": 7 }
}
```

### Empty list

An empty list is not an error: it returns **200**, **not 404**. The client shows the "No records found" text itself, by checking `data.length === 0`.

```json
{ "data": [], "meta": { "page": 1, "size": 20, "totalItems": 0, "totalPages": 0 } }
```

If the UI needs to distinguish between empty because of a filter and empty because there are no records at all ("You have no orders yet" vs "No orders match this filter"), `"filtered": true` can be added to `meta`. When a single record (`GET /orders/42`) is not found, return 404; that is a real error.

### Messages from the backend: `meta.notice`

Messages shown on every success, such as "Record added", are UI text and belong to the client. The client knows which operation it performed; it produces the text from its own i18n file. If the backend puts a message in every response, the same text has to be written on both server and client and kept in sync.

A message from the backend makes sense only when it is something the client **cannot know on its own**: a warning, a side effect, something that only partially happened. Its place is the `meta.notice` field:

```http
POST /orders/42/confirm
```

```json
{
  "data": { "id": 42, "status": "CONFIRMED" },
  "meta": {
    "notice": {
      "code": "STOCK_LOW",
      "level": "WARNING",
      "message": "Only 2 units of this product are left in stock.",
      "field": "items[0].productId"
    }
  }
}
```

| Field | Description |
| --- | --- |
| `code` | Required, fixed. The client uses it as an i18n key. |
| `level` | `INFO`, `WARNING` or `SUCCESS`. Notices are not used for errors; errors return 4xx/5xx. |
| `message` | Default text translated according to the `Accept-Language` header. The client shows it if it cannot find its own translation. |
| `field` | Optional; the JSON path of the field the message refers to. |

**A response carries at most one message.** Showing the user several messages at once does not work in practice; the UI has a single toast or alert box. If several conditions occur, the server picks the most important one: `WARNING` comes before `INFO`. If other information is needed, it is returned as a field in `data`, not as a message (for example `"invoiceEmailStatus": "QUEUED"`).

### Partial success (batch operations)

In a batch operation each item is evaluated separately. The HTTP response is **200** and each item's result is returned individually. 207 Multi-Status is not used, because it belongs to WebDAV.

```json
{
  "data": {
    "results": [
      { "id": 41, "success": true },
      { "id": 42, "success": false,
        "error": { "status": 409, "code": "ORDER_ALREADY_SHIPPED", "title": "Order already shipped" } }
    ],
    "summary": { "succeeded": 1, "failed": 1 }
  }
}
```

The `success` field here is an exception: because a single HTTP response carries several operations, each item's result has to be stated separately.

### Responses without a body

- **204:** operations with no data to return, such as delete, "mark as read" or logout.
- **Updates and actions** return the updated record in `data` (200). This lets the client update the screen without an extra GET.

### Why not `{ success, message, data }`?

The common pattern `{ "success": true, "message": "...", "data": ... }` is not used in this guide:

- The `success` field repeats the status code, and the two sources can contradict each other (`200` + `success: false`).
- A required `message` field forces producing text for every operation; most of these texts are things the client already knows.
- When errors and successes share the same shape, code generators cannot produce correct types.

### Why are single records enveloped too?

If a single record is returned bare (without an envelope), adding a `notice` or other meta information to that response later becomes a breaking change. With the envelope in place from the start, the API can grow in a backward-compatible way. A single response helper on the server side and a single `unwrap` function on the client side are enough.

## 6. Error format and error catalog

All errors are returned in RFC 9457 (Problem Details) format with the `application/problem+json` content type. Errors do not use the `{ data, meta }` envelope.

```http
POST /orders
Content-Type: application/json

{ "customerId": 7, "items": [ { "productId": 15, "quantity": 0 } ], "deliveryDate": "2025-01-01" }
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Validation error",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "2 fields are invalid.",
  "instance": "/orders",
  "traceId": "01JD3K9Z6Q2W8",
  "errors": [
    { "field": "items[0].quantity", "code": "OUT_OF_RANGE", "message": "Quantity must be between 1 and 999.", "params": { "min": 1, "max": 999 } },
    { "field": "deliveryDate", "code": "DATE_IN_PAST", "message": "Delivery date cannot be in the past." }
  ]
}
```

| Field | Required | Description |
| --- | --- | --- |
| `type` | Yes | A URI identifying the error type. It should point to a documentation page. |
| `title` | Yes | A short, fixed title for the error type. |
| `status` | Yes | Same as the HTTP status code. |
| `code` | Yes | A fixed, machine-readable code. Client logic relies on it. |
| `detail` | No | An explanation specific to this occurrence. |
| `instance` | No | The request path where the error occurred. |
| `traceId` | Yes | For finding the same request in the logs. Same as the `X-Request-Id` header. |
| `errors[]` | No | Field-level errors: `field` (JSON path), `code`, `message` and optional `params` (section 9). |

**One error format, four separate examples:**

```json
{ "type": "https://errors.example.com/conflict", "title": "Order already shipped",
  "status": 409, "code": "ORDER_ALREADY_SHIPPED", "traceId": "01JD3M..." }
```

```json
{ "type": "https://errors.example.com/forbidden", "title": "You are not authorized to perform this action",
  "status": 403, "code": "INSUFFICIENT_ROLE", "detail": "Approving a refund requires the 'manager' role.", "traceId": "01JD3N..." }
```

```json
{ "type": "https://errors.example.com/precondition-failed", "title": "Record has changed",
  "status": 412, "code": "VERSION_MISMATCH", "detail": "Refresh the page and try again.", "traceId": "01JD3P..." }
```

```json
{ "type": "https://errors.example.com/internal", "title": "An unexpected error occurred",
  "status": 500, "code": "INTERNAL_ERROR", "traceId": "01JD3Q..." }
```

**500 errors never** contain stack traces, SQL, file paths, class names or the raw error message of an upstream service. The details are found in the logs via the `traceId`.

### Error code catalog

Error codes are kept in a single catalog file (for example `errors.yaml`), not as scattered constants. Server-side enums and the client's i18n keys are generated from this file. That way the question "which status did this error return?" has a single answer.

| code | status | Default message | What the client does |
| --- | --- | --- | --- |
| `MALFORMED_REQUEST` | 400 | The request could not be read | Client code bug; logged |
| `VALIDATION_FAILED` | 422 | Validation error | Marks the fields in `errors[]` on the form |
| `INVALID_CREDENTIALS` | 401 | Incorrect email or password | Shows the error without clearing the form |
| `TOKEN_EXPIRED` | 401 | Session expired | Silently refreshes the token and retries the request |
| `INSUFFICIENT_ROLE` | 403 | You are not authorized to perform this action | Hides or disables the button |
| `RESOURCE_NOT_FOUND` | 404 | Record not found | Redirects to the list page |
| `ORDER_ALREADY_SHIPPED` | 409 | Order already shipped | Reloads the record, removes the "cancel" button |
| `INSUFFICIENT_STOCK` | 409 | Not enough stock | Marks the quantity field, shows the available stock |
| `DUPLICATE_EMAIL` | 409 | This email is already registered | Marks the email field |
| `VERSION_MISMATCH` | 412 | The record was changed by someone else | Fetches the current data, shows the user the difference |
| `IF_MATCH_REQUIRED` | 428 | Version information missing | Client code bug; logged |
| `SYNC_CURSOR_EXPIRED` | 410 | Sync state is out of date | Deletes local data and syncs from scratch |
| `RATE_LIMITED` | 429 | Too many requests | Waits for `Retry-After` and retries |
| `INTERNAL_ERROR` | 500 | An unexpected error occurred | Shows a generic error screen and the `traceId` |

**Catalog rules:**

- Codes are written in `SCREAMING_SNAKE_CASE` and describe the event: `ORDER_ALREADY_SHIPPED`, not `ERR_1042`.
- Once a code is published, its meaning and status do not change. If needed, a new code is added.
- The same code always returns with the same status.
- If the client encounters a code it does not know, it applies the generic behavior for the status category.

### Message language

- The server translates the `title`, `message` and `detail` fields according to the `Accept-Language` header. If an unsupported language is requested, the default language is used. Details of language selection are in section 8.
- The client first looks up the `code` in its own i18n file; if it cannot find it, it shows the text from the server.
- The `code` and `field` fields are never translated.

## 7. Lists: pagination, filtering, sorting

Every list endpoint uses one of three strategies. The strategy is chosen based on the **upper bound the list can grow to** and the needs of the UI.

| Strategy | When | Examples |
| --- | --- | --- |
| Offset | Admin tables that need page numbers and a total record count | Orders, customers, products |
| Cursor | Feeds with constantly added records, or large tables where a total count is expensive | Notifications, comments, activity history, audit log |
| Unpaginated | Small lists with a structural upper bound, and purpose-built endpoints where all of the data is needed | Categories, currencies, the items of an order, dropdown options, stores on a map |

### Offset pagination

```http
GET /orders?page=2&size=20&status=PENDING&status=CONFIRMED&sort=-createdAt
```

```json
{
  "data": [ "...20 records..." ],
  "meta": { "page": 2, "size": 20, "totalItems": 137, "totalPages": 7 }
}
```

- `page` starts at 1. `size` defaults to 20, with an upper limit of 100.
- An out-of-range value such as `size=500` **returns 400**; it is not silently reduced to 100. Silent correction leaves the client unaware that it is working with incomplete data.
- Past the last page (`page=99`), return 200 with an empty `data` and correct `meta`.
- **Sorting must be deterministic.** The server always appends `id` to the end of the given sort. Otherwise records with the same `createdAt` value shift between pages; one appears twice, another never appears.
- If totals across all records matching the filter are needed (not just that page's), they are returned in `meta.totals`.

### Cursor pagination

```http
GET /notifications?limit=20
GET /notifications?limit=20&cursor=eyJjIjoiMjAyNi0xMS0yMFQwOTozMDowMFoiLCJpIjo5ODd9
```

```json
{
  "data": [ "...20 records..." ],
  "meta": { "nextCursor": "eyJjIjoiMjAyNi0xMS0yMFQwOToxMjowMFoiLCJpIjo5NjF9", "hasMore": true }
}
```

- The cursor is an **opaque** string. The client does not interpret its content; it only sends it back. On the server side it is usually the base64 form of the last record's sort values and `id`.
- The query does not use `OFFSET`: `WHERE (created_at, id) < (:c, :i) ORDER BY created_at DESC, id DESC LIMIT :limit`. That is why it stays fast even over millions of rows, and nothing shifts when new records are inserted in between.
- The total record count is not computed. On the last page, `nextCursor: null` and `hasMore: false` are returned.
- An invalid or corrupted cursor returns 400.

### When all of the data is needed

Sometimes pagination does not help and all of the data is needed: all options in a dropdown, all stores on a map, the product catalog a mobile app downloads to work offline, a list to export to Excel. These needs are met with a **separate purpose-built endpoint**, not by adding a parameter to the paginated list endpoint.

**There is no `?size=all` or `?paginate=false` option.** Adding a "give me everything" parameter to a paginated endpoint means: a single request loads the whole table into memory, the shape of the response depends on the parameter, and the endpoint's limit effectively disappears. A separate endpoint gets its own schema, its own field set, its own limit and its own caching rule.

| Need | Solution | Example | Limit |
| --- | --- | --- | --- |
| Small, fixed reference data (categories, cities, currencies, roles) | Unpaginated list; cached with ETag and `Cache-Control` | `GET /categories`, `GET /currencies` | Structural upper bound; hard limit on the server (for example 1000) |
| Picking from a large table (pick a customer, pick a product) | Lookup: lightweight fields and search with `q` | `GET /customers/lookup?q=ayşe` | At most 50 results |
| A screen that works with all records (stores on a map, a small table filtered on the client) | Summary endpoint: only the fields the screen needs, unpaginated | `GET /stores/summary` | Hard limit (for example 5000) |
| Mobile offline use, sync to another system | Sync endpoint: all pages are walked with a cursor; later runs fetch only what changed | `GET /products/sync?cursor=...` | 500–1000 records per page |
| Excel, CSV, PDF reports | Async export (section 11) | `POST /exports` | A file; generated in a queue |
| Bulk data transfer between services | Streaming NDJSON; internal APIs only | `GET /internal/products/stream` | Identity and rate limit per internal service |

#### Naming

- A list that returns everything is exposed as a sub-path under the resource: `/customers/lookup`, `/stores/summary`, `/products/sync`. The path says what the endpoint is for.
- These sub-paths are defined before the `/{id}` path; since IDs are numbers or ULIDs, they do not clash with a word like `lookup`.
- Resources that are small by nature (categories, currencies) do not need a separate sub-path; `GET /categories` is already unpaginated, and the contract says so.

#### Unpaginated response

The response still uses the same envelope, so the contract does not break if pagination is needed later:

```http
GET /stores/summary
If-None-Match: "a91f"
```

```http
HTTP/1.1 200 OK
ETag: "b07c"
Cache-Control: private, max-age=300

{
  "data": [
    { "id": 3, "name": "Kadıköy", "lat": 40.9903, "lng": 29.0290, "isOpen": true },
    { "id": 8, "name": "Beşiktaş", "lat": 41.0422, "lng": 29.0083, "isOpen": false }
  ],
  "meta": { "totalItems": 214, "truncated": false }
}
```

- Only the fields the screen needs are returned. For the full record, use the detail endpoint (`GET /stores/3`).
- If the data has not changed, `If-None-Match` makes the server return `304` and the body is not sent again.
- **The hard limit is never exceeded silently.** The server reads one record more than the limit (`LIMIT 5001`). If the limit is exceeded, it returns the first 5000 records with `"truncated": true` and raises an alert. In that case the client asks the user to apply a filter. The alert is a sign that the endpoint should move to pagination or the sync model.
- Authorization and tenant filters apply as usual; "all" means all the records the user can see.

#### Lookup

A separate **lookup** endpoint is provided for autocomplete and dropdowns: it returns only lightweight fields such as `id` and `name`, is filtered with `q`, and is limited by a fixed `limit` (at most 50).

```http
GET /customers/lookup?q=ayşe&limit=10
```

```json
{ "data": [ { "id": 7, "name": "Ayşe Yılmaz" }, { "id": 31, "name": "Ayşe Demir" } ] }
```

To show the selected value on an edit screen (the record may not be in the first 50 of the list), the same endpoint can also be called by ID: `GET /customers/lookup?ids=7,31`.

#### Sync (walking all records)

If a mobile app or another system needs all of the data, it moves page by page with a cursor instead of fetching one giant response. The first sync walks all pages; later syncs receive only the records that changed since the last sync:

```http
GET /products/sync?limit=500
GET /products/sync?limit=500&cursor=eyJ1IjoiMjAyNi0xMS0yMFQwOTozMDowMFoiLCJpIjo5ODd9
```

```json
{
  "data": [
    { "id": 15, "name": "Wireless mouse", "price": { "amount": "450.00", "currency": "TRY" },
      "updatedAt": "2026-11-20T09:30:00Z", "deleted": false },
    { "id": 16, "deleted": true, "updatedAt": "2026-11-20T09:31:00Z" }
  ],
  "meta": { "nextCursor": "eyJ1Ijoi...", "hasMore": true }
}
```

- Sorting is on `updatedAt, id`, so records that change during the sync are not missed.
- Deleted records are returned with `"deleted": true`. Otherwise the client could never learn that a record was deleted.
- The `nextCursor` from the last page is stored on the client, and the next sync starts from that point. `hasMore: false` means "that's all for now"; on the next sync the same cursor brings in new changes.
- If the stored cursor is too old (for example, the traces of deleted records have been purged), the server returns 410 `SYNC_CURSOR_EXPIRED` and the client syncs from scratch.

**Under no circumstances** is an unbounded query run inside an HTTP request.

### Filtering

| Need | Syntax | Example |
| --- | --- | --- |
| Equality | `field=value` | `?customerId=7` |
| Multiple values (OR) | Repeat the parameter | `?status=PENDING&status=CONFIRMED` |
| Date range (both ends inclusive) | `<field>From`, `<field>To` | `?createdFrom=2026-01-01&createdTo=2026-01-31` |
| Number range | `<field>Min`, `<field>Max` | `?totalMin=100&totalMax=500` |
| Free text | `q` (at least 2 characters) | `?q=laptop` |
| Boolean | `true` / `false` | `?hasInvoice=true` |
| Visibility scope | `scope` | `?scope=MINE`, `?scope=TEAM`, `?scope=ALL` |
| Include deleted records | `includeDeleted` | `?includeDeleted=true` (requires permission) |

Rules:

- Different filters are combined with **AND**; multiple values of the same filter are combined with **OR**. `?status=A&status=B&customerId=7` means: (status A or B) and customer 7.
- An inconsistent range such as `createdFrom > createdTo` returns 400.
- A `scope` value the user's role does not allow returns 403. Authorization does not depend on the filter; even if no filter is sent, the user only receives the records they can see.
- Unknown query parameters are ignored.
- If filters are too complex to fit in a URL (nested AND/OR, filters saved by the user), they are sent in a JSON body with `POST /orders/search`. This endpoint changes nothing.

### Sorting

```http
GET /orders?sort=-total,createdAt
```

- A comma-separated list of fields. A field prefixed with `-` is sorted descending; without it, ascending.
- The sort fields each endpoint allows are written in the contract. A field not on the list **returns 400.** This whitelist also protects against SQL injection; the `sort` value is never written directly into SQL.
- Every list has a default sort order specified in the contract.

## 8. Data types and formats

The same kind of data is carried in the same format on every endpoint.

| Data | Format | Example | Note |
| --- | --- | --- | --- |
| Money | `{ amount: string, currency: string }` | `{ "amount": "1250.50", "currency": "TRY" }` | Never use float |
| Timestamp | ISO 8601, UTC, with `Z` | `"2026-11-20T09:30:00Z"` | Converting to local time is the client's job |
| Calendar date | `YYYY-MM-DD` | `"2026-11-20"` | No time zone (birthday, delivery day) |
| Duration | Integer with the unit in the field name | `"timeoutSeconds": 30` | Recommended over the ISO 8601 duration format (`PT30S`) |
| ID | int64 or string | `42`, `"ord_01JD3K..."` | Pick one type per API |
| Currency | ISO 4217 | `"TRY"`, `"EUR"` |  |
| Country | ISO 3166-1 alpha-2 | `"TR"` |  |
| Language | BCP 47 | `"tr"`, `"en-US"` |  |
| Phone | E.164 | `"+905321234567"` |  |
| Enum | UPPER\_SNAKE\_CASE string | `"IN_TRANSIT"` | No numeric codes (`3`) |
| Boolean | `true` / `false` | `"isActive": true` | No `"Y"`, `1`, `"true"` |
| Percentage | Number between 0 and 100 | `"discountPercent": 12.5` | The field name states the unit |

**Why is money a string?** Most languages read JSON numbers as floating point, and operations like `0.1 + 0.2` give wrong results. Amounts are carried as strings and converted to a decimal type such as `NUMERIC(15,2)` in the database, `BigDecimal` in Java, `shopspring/decimal` in Go or `decimal.js` in JavaScript. The currency always sits next to the amount, so nobody ever has to ask "which currency is this field in?"

**A warning about IDs:** JavaScript cannot hold integers larger than 2^53 accurately. Large numeric IDs such as Snowflake IDs are carried as strings. Sequential IDs leak the record count and creation rate; if that is a problem, prefer IDs that are unguessable but sortable, such as ULID or UUIDv7. Make this decision up front; changing it later is a breaking change.

**`null`, empty and missing:**

- **In responses**, every field in the contract is always present. If it has no value, it returns `null`; omitting the field leaves the client asking "is the field missing, or is there no value?"
- **Arrays** are never `null`; an empty array returns `[]`.
- **In PATCH requests**, a missing field means "leave it alone" and a `null` field means "clear it" (section 3).
- An empty string (`""`) is not the same as `null`. If a field is optional and has no value, use `null`.

**Related records:** When a record references another record, the response returns not just the ID but enough summary information to display it. This saves the client from sending a separate request for every row (N+1):

```json
"customer": { "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com" }
```

Requests send only the ID: `"customerId": 7`.

### Language and localization (i18n)

The API supports more than one language. The language is selected on every request with the `Accept-Language` header.

#### Selecting the language

```http
GET /api/v1/orders/42
Accept-Language: en-GB,en;q=0.9,tr;q=0.8
```

```http
HTTP/1.1 200 OK
Content-Language: en
Vary: Accept-Language
```

- The supported languages are listed in the contract (for example `tr` and `en`), and one of them is the **default language**.
- The server tries the languages in the header in order of their `q` values: first an exact match (`en-GB`), then the primary language (`en`). If none is supported, the default language is used. If the header is missing, the default language is used as well.
- An unsupported language is not an error; **do not return 406**, fall back to the default language.
- The response states which language was used in the `Content-Language` header.
- If the response content varies by language, return `Vary: Accept-Language`. Otherwise a cache may serve a Turkish response to a user who asked for English.
- The language is not selected with a query parameter such as `?lang=tr`. The only exception is shared links where the header cannot be controlled (such as a download link in an email).

**Header or profile?** The user may have a language preference saved in their profile. The two sources serve different purposes:

| Case | Language used |
| --- | --- |
| A response to a request (error, `notice`, resolved content) | `Accept-Language`. The client sends this header based on its own UI language |
| Content produced without a request (email, push notification, export generated in a queue) | The language in the user's profile; if none, the tenant's default language |

When the user changes the language in the UI, the client both changes the header and updates the profile preference (`PATCH /me { "language": "en" }`). This way, emails sent in the background also go out in the new language.

#### What gets translated

| Translated | Not translated |
| --- | --- |
| `title`, `detail`, `errors[].message` in errors | `code`, `field`, `params` |
| `meta.notice.message` | Enum values (`"CONFIRMED"`) |
| Content generated by the server (export file, email, PDF) | Field names, IDs, date and number values |
| Multilingual content entered by users (below) | Single-language content entered by users (order note, comment) |

**The display text for enums** lives in the client's i18n file (`orderStatus.CONFIRMED` → "Onaylandı"). If the enum values are also managed by other systems or change very often, the server returns the translated labels from a reference endpoint:

```http
GET /order-statuses
Accept-Language: tr
```

```json
{ "data": [ { "code": "DRAFT", "label": "Taslak" }, { "code": "CONFIRMED", "label": "Onaylandı" } ] }
```

#### Multilingual content

When content such as a product name or category description can be entered in more than one language, reading and editing use different formats.

**When reading**, the field is returned as a single string resolved for the requested language. If there is no translation in that language, the value in the default language is returned:

```http
GET /products/15
Accept-Language: en
```

```json
{ "data": { "id": 15, "name": "Wireless mouse", "description": "2.4 GHz, 3 buttons" } }
```

**When editing** (admin screen), all translations are requested with `include=translations`:

```http
GET /products/15?include=translations
```

```json
{
  "data": {
    "id": 15,
    "name": "Kablosuz mouse",
    "translations": {
      "name": { "tr": "Kablosuz mouse", "en": "Wireless mouse" },
      "description": { "tr": "2.4 GHz, 3 tuşlu", "en": null }
    }
  }
}
```

Updates use JSON Merge Patch; only the languages sent are changed, and a translation sent as `null` is deleted:

```http
PATCH /products/15
Content-Type: application/merge-patch+json

{ "translations": { "description": { "en": "2.4 GHz, 3 buttons" } } }
```

- The value in the default language is required; other languages are optional.
- Language keys must be supported languages; if `"de"` is sent, `INVALID_ENUM` is returned.
- The value in each language is subject to the field's own validation rules (length, single line, etc.).

#### Formatting, time zone and search

- **The API does not return localized values.** It does not return text such as `"1.250,50 ₺"` or `"20 Kasım 2026"`; it returns the raw value (`"1250.50"`, `"2026-11-20"`). The client formats it for the user's language (`Intl.NumberFormat`, `Intl.DateTimeFormat`).
- The exception is files generated by the server (Excel, PDF, email). These are formatted for the user's language and time zone. The export request can carry this information explicitly: `{ "locale": "tr-TR", "timeZone": "Europe/Istanbul" }`.
- **Language and time zone are separate things.** The time zone is not derived from `Accept-Language`. Calculations such as "today", "from tomorrow" or "this month" use the IANA time zone in the user's profile (`Europe/Istanbul`); if the profile has none, the tenant's time zone is used.
- **Watch out for Turkish characters:** Case-insensitive search and sorting by name use a collation that fits the language. A search for `q=istanbul` must find the "İstanbul" record; the "ı/I" and "i/İ" conversions must be done correctly. `LOWER()` with the default (English) rules gives wrong results for these letters.

## 9. Request validation

Every field in a request is validated on the server: body, query parameters, path parameters and headers. Client-side validation is for user experience; security and data integrity rely on server-side validation. No field reaches business logic or the database without being validated.

### General rules

- **Every field has a limit.** Every string has a minimum and maximum length, every number a minimum and maximum value, and every array a maximum number of items. "The database column is 255 characters anyway" is not a limit; the limit comes from the business rule.
- **The limit is chosen based on what the field is.** A product name and an order note are both strings, but they do not get the same rules (see the example table below).
- **All errors are returned at once.** Do not stop at the first error. The user must be able to fix the form once and resubmit; so all field errors are returned together in `errors[]`.
- **Validation has two stages.** First the structure is validated: type, presence, length, format, range. This stage does not touch the database. Then the rules that need records are checked: does the referenced record exist, does it belong to the same tenant. The second stage runs only if the first stage passes cleanly.
- **Unknown body fields are rejected.** A field that is not in the schema gets an `UNKNOWN_FIELD` error. This catches typos (`delivery_date`) and prevents mass assignment (section 13). Unknown query parameters, on the other hand, are ignored (section 7).
- **No silent correction.** The server trims leading and trailing whitespace from strings and lowercases emails. Otherwise it does not change the value: it does not truncate text that is too long or clamp an out-of-range number to the limit; it returns an error. A required field that is empty after trimming gets `REQUIRED`.
- **The status code is chosen according to section 4.** If the body cannot be read (malformed JSON) or a field has the wrong type (`"quantity": "two"`), return **400**. If the type is correct but the value breaks a rule, return **422**. In both cases the offending fields are listed in `errors[]`.

### Rules by type

| Type | Always checked | Note |
| --- | --- | --- |
| String | `minLength`, `maxLength`; empty after trimming; contains control characters (such as `\u0000`) | Line breaks are rejected in single-line fields. They are allowed in multi-line fields such as notes and descriptions |
| Formatted string | Regex or a known format: email, phone, IBAN, SKU, postal code | Regexes are always anchored at both ends: `^...$` |
| Integer | `minimum`, `maximum`; decimal values are rejected | `"quantity": 2.5` → 400 `INVALID_TYPE` |
| Decimal and money | Sign (positive or not), upper limit, number of decimal places | `"amount": "10.999"` → `INVALID_SCALE` (at most 2 places for TRY) |
| Date and time | Format; allowed range relative to today; start ≤ end; maximum length of the range | A birth date cannot be in the future; a report range is at most 1 year |
| Enum | Only defined values; case-sensitive | `"gold"` → `INVALID_ENUM`, the correct value is `"GOLD"` |
| Boolean | Only `true` / `false` | `"true"`, `1`, `"Y"` → 400 `INVALID_TYPE` |
| ID and reference | Format (positive number, valid ULID); does the record exist; does it belong to the same tenant | A reference in the body that is not found → 422 `NOT_FOUND`; an ID in the path that is not found → 404 |
| Array | `minItems`, `maxItems`; duplicate items; each item is validated separately | The error path points to the item: `items[2].quantity` |
| Nested object | Whether the object itself is required; each field inside with its own rule | If an address is sent, `line1`, `city`, `postalCode` are required |
| URL | `https` scheme; at most 2048 characters | If the server will send requests to this address, internal network addresses (`localhost`, `10.x`, `169.254.x`) are rejected (SSRF) |
| File | Size, real type based on content | Section 11 |

### Limits come from business rules

The table below is an example for a typical customer and order system. The numbers vary from product to product; what matters is that such a decision has been made for every field and written down in the contract or the DTO.

| Field | Rule | Why |
| --- | --- | --- |
| `fullName` | 2–100 characters, single line, contains at least one letter | A single-letter name or a name made only of digits is not a real name |
| `email` | At most 254 characters, email format, lowercased | 254 is the practical limit from RFC 5321 |
| `phone` | E.164: `^\+[1-9][0-9]{7,14}$` | SMS cannot be sent to a number without a country code |
| `birthDate` | `YYYY-MM-DD`; after 1900-01-01; at least 18 years before today | The age limit is a business rule |
| `taxNumber` | Turkish national ID (TCKN): 11 digits and the check digit algorithm; tax number (VKN): 10 digits | A number with the right format but a wrong check digit is also rejected |
| `iban` | Whitespace is stripped; `^TR[0-9]{24}$`; mod-97 check | A payment to a wrong IBAN bounces back |
| `password` | 12–128 characters; must not be in a list of common passwords | The upper limit prevents sending huge input to the hash function |
| `sku` | `^[A-Z0-9-]{3,32}$` | Barcode and warehouse systems expect this format |
| `productName` | 2–150 characters, single line | Must fit in lists and invoice lines |
| `description` | 0–5000 characters, multi-line; HTML is not accepted | If rich text is needed, a separate field is added and sanitized |
| `price.amount` | Greater than `0`, at most `9999999.99`, at most 2 decimal places | Catches negative prices and extra zeros typed by mistake |
| `items` | 1–100 items; the same `productId` does not appear twice | An empty order is meaningless; the same product is expressed with a quantity, not twice |
| `items[].quantity` | Integer, 1–999 | A quantity of 0 is meaningless; 10,000 is most likely a typo |
| `discountPercent` | 0–100, at most 2 decimal places | There is no 150% discount |
| `deliveryDate` | From tomorrow up to at most 90 days ahead | A past date or a date too far away to plan is rejected |
| `note` | 0–500 characters, multi-line | Printed on the shipping label |
| `reason` (cancellation) | 5–500 characters | Blocks meaningless reasons such as "x" |
| `createdFrom` / `createdTo` (query) | Valid date; `from ≤ to`; range at most 366 days | An unbounded range makes the report query heavy |
| `q` (query) | 2–100 characters | A single-character search scans the whole table |
| `Idempotency-Key` (header) | UUID format | Random strings can collide |

### Cross-field rules

Some rules depend not on a single field but on the combined state of several fields. These errors are also returned per field; `field` points to the field the user needs to fix.

| Rule | `field` · `code` |
| --- | --- |
| `endDate` must be after `startDate` | `endDate` · `MUST_BE_AFTER` |
| If `paymentMethod` is `BANK_TRANSFER`, `iban` is required | `iban` · `REQUIRED` |
| If `shippingMethod` is `PICKUP`, `shippingAddress` is not sent | `shippingAddress` · `MUST_BE_NULL` |
| `minPrice` ≤ `maxPrice` | `maxPrice` · `MUST_BE_AFTER_OR_EQUAL` |
| The discount amount cannot exceed the order total | `discount.amount` · `OUT_OF_RANGE` |

**Validation or state?** If the same request could succeed at another time, the problem is not the data but the state of the resource. Insufficient stock, an email that is already registered or an order in a different state returns 409 and uses the code from the error catalog (`INSUFFICIENT_STOCK`, `DUPLICATE_EMAIL`). Validation looks only at the submitted data itself.

### Field error codes

Field errors also carry fixed codes. Limit values are returned in `params`, so the client can build the message in its own language ("Must be at least {min} characters").

| code | Meaning | params |
| --- | --- | --- |
| `REQUIRED` | A required field is missing, `null`, or empty after trimming | |
| `INVALID_TYPE` | Wrong type (text instead of a number, decimal instead of an integer) | `expected` |
| `TOO_SHORT` / `TOO_LONG` | String length is outside the limit | `min` / `max` |
| `OUT_OF_RANGE` | Number or date is outside the allowed range | `min`, `max` |
| `INVALID_FORMAT` | Format or regex does not match | `format` or `pattern` |
| `INVALID_CHECKSUM` | Format is correct but the check digit is wrong (TCKN, IBAN) | |
| `INVALID_SCALE` | Too many decimal places | `maxScale` |
| `INVALID_ENUM` | Undefined value | `allowed` |
| `TOO_FEW_ITEMS` / `TOO_MANY_ITEMS` | Number of items in the array is outside the limit | `min` / `max` |
| `DUPLICATE_ITEM` | Duplicate item in the array | |
| `UNKNOWN_FIELD` | Field not in the schema | |
| `MUST_BE_AFTER` / `MUST_BE_AFTER_OR_EQUAL` | Cross-field ordering rule | `other` |
| `MUST_BE_NULL` | Field that must not be sent under this condition | |
| `NOT_FOUND` | The referenced record does not exist or the user cannot see it | |

If a generic code is not clear enough, a more meaningful code may be used (`DATE_IN_PAST`, `UNDERAGE`). New codes are also added to the error catalog.

### Example: a request with many errors

```http
POST /api/v1/customers
Content-Type: application/json

{
  "fullName": " A ",
  "email": "ayse@example",
  "phone": "05321234567",
  "birthDate": "2015-03-10",
  "taxNumber": "12345678901",
  "segment": "gold",
  "marketingConsent": true,
  "addresses": [
    { "type": "SHIPPING", "line1": "  ", "city": "İstanbul", "postalCode": "3400", "countryCode": "TR" }
  ],
  "role": "ADMIN"
}
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Validation error",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "detail": "9 fields are invalid.",
  "traceId": "01JD4A2B7N5X3",
  "errors": [
    { "field": "fullName", "code": "TOO_SHORT", "message": "Full name must be at least 2 characters.",
      "params": { "min": 2 } },
    { "field": "email", "code": "INVALID_FORMAT", "message": "Enter a valid email address.",
      "params": { "format": "email" } },
    { "field": "phone", "code": "INVALID_FORMAT", "message": "Enter the phone number with the country code (+90...).",
      "params": { "format": "e164" } },
    { "field": "birthDate", "code": "UNDERAGE", "message": "Users under 18 cannot register.",
      "params": { "max": "2008-12-04" } },
    { "field": "taxNumber", "code": "INVALID_CHECKSUM", "message": "Invalid Turkish national ID number." },
    { "field": "segment", "code": "INVALID_ENUM", "message": "Invalid segment.",
      "params": { "allowed": ["STANDARD", "SILVER", "GOLD"] } },
    { "field": "addresses[0].line1", "code": "REQUIRED", "message": "Address line is required." },
    { "field": "addresses[0].postalCode", "code": "INVALID_FORMAT", "message": "Postal code must be 5 digits.",
      "params": { "pattern": "^[0-9]{5}$" } },
    { "field": "role", "code": "UNKNOWN_FIELD", "message": "This field is not accepted." }
  ]
}
```

Points to note:

- `fullName` becomes `"A"` after trimming, and the length check runs on that value.
- `addresses[0].line1` consists only of whitespace, so it is empty after trimming and gets `REQUIRED`.
- `segment` is case-sensitive; `"gold"` does not pass.
- `role` is not in the customer creation schema. It is not silently ignored; it is rejected.
- Fields that are correct, such as `marketingConsent`, do not appear in the list.

### Example: type error (400)

```http
POST /api/v1/orders
Content-Type: application/json

{ "customerId": "seven", "items": [ { "productId": 15, "quantity": 2.5 } ] }
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/malformed-request",
  "title": "Request could not be read",
  "status": 400,
  "code": "MALFORMED_REQUEST",
  "traceId": "01JD4A9F2Q8L1",
  "errors": [
    { "field": "customerId", "code": "INVALID_TYPE", "message": "Must be a number.", "params": { "expected": "integer" } },
    { "field": "items[0].quantity", "code": "INVALID_TYPE", "message": "Must be an integer.", "params": { "expected": "integer" } }
  ]
}
```

### Where to write the rules?

If there is a contract, structural rules are written in the schema. This way the server and the client use the same rules:

```yaml
CustomerCreateRequest:
  type: object
  additionalProperties: false          # unknown field → UNKNOWN_FIELD
  required: [fullName, email, phone, segment, addresses]
  properties:
    fullName:  { type: string, minLength: 2, maxLength: 100 }
    email:     { type: string, format: email, maxLength: 254 }
    phone:     { type: string, pattern: '^\+[1-9][0-9]{7,14}$' }
    birthDate:
      type: [string, 'null']
      format: date
      description: At least 18 years old. Cannot be before 1900-01-01.
    taxNumber:
      type: string
      pattern: '^[0-9]{10,11}$'
      description: If 11 digits, the TCKN check digit algorithm is applied.
    segment:   { type: string, enum: [STANDARD, SILVER, GOLD] }
    marketingConsent: { type: boolean, default: false }
    addresses:
      type: array
      minItems: 1
      maxItems: 5
      items: { $ref: '#/components/schemas/AddressInput' }
```

- Rules that cannot be expressed in the schema (check digit, age, cross-field rules, database checks) are described in the `description` field and enforced in code.
- If there is no contract, the same rules are defined on the request DTO: Bean Validation in Java (`@Size`, `@Pattern`, `@Min`, `@Valid`), zod or class-validator in TypeScript, go-playground/validator in Go.
- Rules are not written as scattered `if` blocks inside controllers or services. Structural rules live in the DTO; rules that need records live in a single validation layer.
- The limit values of every rule are tested. For example, for `maxLength: 100`, 100 characters must pass and 101 characters must get `TOO_LONG`.

## 10. Concurrency and retry safety

Two users changing the same record at the same time, and the same request arriving twice because of a network error, are two situations every API will face sooner or later. Both have a standard solution.

### Optimistic locking: ETag and If-Match

Every mutable record carries a `version` field, returned as the `ETag` header in the GET response. Update and action requests send this value back in the `If-Match` header.

```http
GET /orders/42

HTTP/1.1 200 OK
ETag: "7"
```

```http
PATCH /orders/42
If-Match: "7"
Content-Type: application/merge-patch+json

{ "note": "Leave at the door" }

HTTP/1.1 200 OK
ETag: "8"
```

If someone else updated the record in the meantime (the version is now 8), the same request gets **412 Precondition Failed**. If the `If-Match` header is not sent at all, **428 Precondition Required** is returned.

```mermaid
sequenceDiagram
    participant A as Client A
    participant B as Client B
    participant API as API
    A->>API: GET /orders/42
    API-->>A: 200 OK, ETag: "7"
    B->>API: GET /orders/42
    API-->>B: 200 OK, ETag: "7"
    B->>API: PATCH /orders/42 (If-Match: "7")
    API-->>B: 200 OK, ETag: "8"
    A->>API: PATCH /orders/42 (If-Match: "7")
    API-->>A: 412 Precondition Failed
```

On the server this is a single query: `UPDATE orders SET ..., version = version + 1 WHERE id = :id AND version = :expected`. If the affected row count is 0, return 412.

### Pessimistic locking

If an operation consumes a shared resource (stock, budget, quota) and two concurrent requests could exceed the limit together, that resource is locked for the duration of the transaction: `SELECT ... FOR UPDATE`. This concerns the server internals, not the API contract; but the contract states "this operation returns 409 INSUFFICIENT\_STOCK if stock is not enough".

### Idempotency-Key

For `POST` requests that affect money or stock (order creation, payment, refund), the client sends an `Idempotency-Key` header. The key is a UUID generated by the client.

```http
POST /orders
Idempotency-Key: 5f1c2a9e-7b1d-4c3e-9a8f-2d6e4b0c1a77
Content-Type: application/json

{ "customerId": 7, "items": [ { "productId": 15, "quantity": 2 } ] }
```

| Case | Server behavior |
| --- | --- |
| The key arrives for the first time | The request is processed; the response is stored with the key for 24 hours |
| Same key, same body | The request is not processed again; the stored response is returned as is with the `Idempotent-Replayed: true` header |
| Same key, different body | 422 `IDEMPOTENCY_KEY_REUSED` |
| The first request with the same key is still being processed | 409 `REQUEST_IN_PROGRESS` |
| The header is required but missing | 400 |

The key is stored together with the user ID; another user's key means nothing. The client uses the same key for every retry of the same operation and generates a new key for a new operation.

A retry after a network error looks like this:

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    C->>API: POST /orders, Idempotency-Key: 5f1c...
    Note over API: First time: the request is processed,<br/>the response is stored with the key for 24 hours
    API--xC: 201 Created (lost to a network error)
    C->>API: Retry: POST /orders, same key, same body
    Note over API: Not processed again
    API-->>C: Stored response + Idempotent-Replayed: true
```

### Batch operations

```http
POST /orders/batch-cancel

{ "ids": [41, 42, 43], "reason": "Customer request" }
```

- Each item is processed in its own transaction; one failing does not roll back the others.
- The response is 200 and returns the result of each item separately (section 5, partial success).
- The number of items has an upper limit (for example 100). If it is exceeded, return 422.
- If "all or nothing" behavior is needed, this is not a batch operation but a single operation, and it returns a single status.
- `If-Match` is not used in batch operations. A record that changed in the meantime counts as a failure for that item.

## 11. Async jobs, files and events

If a request can take longer than a few seconds (report generation, bulk import, video processing), it is not done inside the HTTP request. The job is queued and the client gets a response immediately.

### Async job flow

The client starts the job, polls the address in `Location`, and downloads the file when it is ready:

```mermaid
sequenceDiagram
    participant C as Client
    participant API as API
    participant S as Storage
    C->>API: POST /exports
    API-->>C: 202 Accepted, Location: /exports/91, status QUEUED
    loop While the job is running (Retry-After: 3)
        C->>API: GET /exports/91
        API-->>C: 200 OK, status PROCESSING
    end
    C->>API: GET /exports/91
    API-->>C: status COMPLETED
    C->>API: GET /exports/91/download
    API-->>C: 302 Found, presigned URL
    C->>S: Downloads the file with the presigned URL
```

```http
POST /exports
Idempotency-Key: 9a7e...

{ "type": "ORDER_LIST", "format": "XLSX", "filters": { "createdFrom": "2026-10-01", "createdTo": "2026-10-31" } }

HTTP/1.1 202 Accepted
Location: /exports/91
Retry-After: 3

{ "data": { "id": 91, "status": "QUEUED", "progressPercent": 0 } }
```

```http
GET /exports/91

HTTP/1.1 200 OK
Retry-After: 3

{ "data": { "id": 91, "status": "PROCESSING", "progressPercent": 40 } }
```

```http
GET /exports/91

{ "data": { "id": 91, "status": "COMPLETED", "fileName": "orders-2026-10.xlsx",
            "expiresAt": "2026-11-27T09:30:00Z" } }
```

```http
GET /exports/91/download

HTTP/1.1 302 Found
Location: https://storage.example.com/exports/91.xlsx?signature=...&expires=...
```

- Job states: `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`, `EXPIRED`.
- While the job is running, `Retry-After` suggests when to ask again.
- Requesting a file that is not ready returns 409; requesting an expired file returns 410.
- When the job finishes, a notification or email can be sent to the user, so the client does not have to poll continuously.
- `DELETE /exports/91` cancels a running job or deletes the finished file.
- The number of jobs that can run at the same time per user is limited; if it is exceeded, return 429.

### File upload

Small files (for example up to 10 MB) are uploaded directly to the API with `multipart/form-data`:

```http
POST /orders/42/attachments
Content-Type: multipart/form-data; boundary=---x

---x
Content-Disposition: form-data; name="file"; filename="invoice.pdf"
Content-Type: application/pdf

<binary>
---x--
```

Large files use a two-step presigned URL flow. The file does not pass through the API server:

1. `POST /uploads` → the server returns an upload record and a presigned PUT URL valid for 15 minutes.
2. The client uploads the file directly to storage (S3, MinIO, GCS).
3. `POST /orders/42/attachments { "uploadId": "..." }` → the server verifies the file and attaches it to the record.

Rules for files:

- The file type is checked by the first bytes of the content (magic bytes), not by the extension or the `Content-Type` the client claims.
- If the size limit is exceeded, return 413; for an unsupported type, return 415.
- Operations such as thumbnail generation, virus scanning and OCR run in a queue. The upload response may be 202, and the record has a `processingStatus` field.
- The storage bucket is not public. Downloads use a 302 redirect to a short-lived presigned URL.

### Events: outbox and inbox

When an operation results in notifying another system (email, message queue, webhook), the API does not do it directly from inside the transaction.

```mermaid
flowchart LR
    A["API operation"] --> TX
    subgraph TX["Same transaction"]
        D["Business data"]
        O["outbox_messages"]
    end
    W["Worker"] -->|reads| O
    W -->|publishes| E["Email / message queue / webhook"]
    IN["Incoming webhook or<br/>queue message"] --> IB["inbox_messages<br/>UNIQUE (source, messageId)"]
    IB -->|new| P["Processed"]
    IB -->|"same message again"| X["Not processed"]
```

- **Transactional outbox:** The event is written to an `outbox_messages` table in the **same transaction** as the business data. A separate worker reads this table and publishes the event. This prevents "written to the database but the email was not sent" and "the email was sent but the operation was rolled back" situations.
- **Inbox (idempotent consumer):** Incoming webhooks and queue messages are first written to an `inbox_messages` table with a `(source, messageId)` UNIQUE constraint. If the same message arrives a second time, it is not processed. Sending systems may deliver the same message more than once; this is normal behavior, not an error.
- **Receiving webhooks:** Incoming webhooks are verified with an HMAC signature. If the signature is invalid, return 401. If it is valid, the request is stored quickly and 200 is returned; the actual processing happens in a queue.
- **Sending webhooks:** If the API sends webhooks itself, every event has a unique `id`, a `type` field and an `occurredAt` time. The body is signed with HMAC, and failed deliveries are retried with increasing intervals (exponential backoff).

## 12. Aggregating data from multiple sources and circular relationships

When a screen needs data from more than one source, there are three options: the client makes parallel calls, related records are embedded with `include`, or a view endpoint is written specifically for that screen. The choice depends on how many sources the data comes from and whether those sources live in the same database or in different services.

### Example: the customer 360 screen

When a customer service agent opens a customer, they see the following on one screen:

| Section | Source | Shown | Critical? |
| --- | --- | --- | --- |
| Profile | Customer service | Name, contact, segment, signup date | Yes; without it the screen is meaningless |
| Orders | Order service | Last 5 orders, total count and amount | No |
| Support tickets | Support service | Open tickets | No |
| Payment status | Billing service | Balance, overdue payment | No |
| Reviews | Review service | Average rating, last 3 reviews | No |
| Loyalty | Loyalty service | Points, tier | No |

Six sources mean six different speeds and six different ways to fail. The records are also linked to each other: an order has a customer, a support ticket has an order, a review has a product.

### Three options

| Option | When | Pros | Cons |
| --- | --- | --- | --- |
| Client calls in parallel | 2–3 sources; each section can load independently on screen | No extra server code; a failure in one section does not affect the others | Many requests on mobile; merge logic spreads across clients |
| Embedding with `include` | Related records are in the same service and database (order, its items, customer summary) | Single request; resource-oriented design is preserved | Left unchecked, risks heavy queries and cycles |
| View (composite) endpoint | Many sources, one screen; sources are in different services | Single request; timeouts, partial failures and caching are managed in one place | Tied to the screen; when the screen changes, the endpoint changes too |

If many different screens need different combinations of the same data, GraphQL can also be considered. This guide covers REST; the cycle, depth and partial failure rules below apply equally to GraphQL.

### 1. Parallel calls on the client

```http
GET /customers/7
GET /orders?customerId=7&sort=-createdAt&size=5
GET /tickets?customerId=7&status=OPEN
```

- Requests are sent at the same time, not one after another. Each section shows its own loading and error state.
- Records owned by another service are requested from the root collection with a filter, not through a nested path under the parent: `/orders?customerId=7`. Orders are the responsibility of the order service, not the customer service; the URL reflects this.

### 2. Embedding related records with `include`

The default response carries relationships only as a **summary**. If the client needs more, it asks for it with the `include` parameter:

```http
GET /orders/42?include=items.product,customer
```

```json
{
  "data": {
    "id": 42,
    "status": "CONFIRMED",
    "customer": { "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com", "segment": "GOLD" },
    "items": [
      { "id": 301, "quantity": 2,
        "product": { "id": 15, "name": "Wireless mouse", "sku": "MS-15", "imageUrl": "https://..." } }
    ]
  }
}
```

- The `include` values each endpoint accepts are listed in the contract. A value not on the list returns **400**.
- Depth is at most 2 (`items.product` is allowed, `items.product.supplier.country` is not).
- Embedded lists are bounded. A relationship that can have an unbounded number of items is not embedded; return the first N records and the total count, or point to a separate list endpoint.
- An embedded record sits in place inside the parent record. A separate `included` array, as in JSON:API, is also an option; whichever is chosen, the same shape is used across the whole API.
- `include` is used only for the service's own data. Joins that require a network call to another service belong in a view endpoint.

### 3. View (composite) endpoint

An endpoint that aggregates data from multiple services is not a resource but a **read model**. Its name makes this clear:

```http
GET /customers/7/overview
```

or, in a separate BFF (Backend for Frontend) layer:

```http
GET /views/customer-360/7
```

```json
{
  "data": {
    "profile": {
      "id": 7, "name": "Ayşe Yılmaz", "email": "ayse@example.com",
      "segment": "GOLD", "customerSince": "2023-04-12"
    },
    "orders": {
      "totalCount": 38,
      "lifetimeValue": { "amount": "48210.00", "currency": "TRY" },
      "recent": [
        { "id": 42, "status": "CONFIRMED", "total": { "amount": "1050.00", "currency": "TRY" },
          "createdAt": "2026-11-20T09:30:00Z" }
      ]
    },
    "openTickets": [
      { "id": 913, "subject": "Shipment delayed", "priority": "HIGH",
        "order": { "id": 40 }, "openedAt": "2026-11-18T16:05:00Z" }
    ],
    "billing": {
      "balance": { "amount": "0.00", "currency": "TRY" },
      "overdueInvoiceCount": 0
    },
    "reviews": {
      "averageRating": 4.6,
      "count": 12,
      "latest": [ { "id": 77, "rating": 5, "product": { "id": 15, "name": "Wireless mouse" } } ]
    },
    "loyalty": null
  },
  "meta": {
    "sections": {
      "profile": "OK", "orders": "OK", "openTickets": "OK",
      "billing": "OK", "reviews": "OK", "loyalty": "UNAVAILABLE"
    },
    "notice": {
      "code": "SECTION_UNAVAILABLE", "level": "WARNING", "field": "loyalty",
      "message": "Loyalty information could not be retrieved right now."
    },
    "generatedAt": "2026-11-20T09:31:02Z"
  }
}
```

Rules for view endpoints:

- Each section has its own shape and is defined as a separate schema in the contract.
- Lists are kept short (`recent`, `latest`) and return a total count alongside. The "See all" link goes to the normal list endpoint (`/orders?customerId=7`).
- Sources are called **in parallel**. Each source has its own timeout (for example 800 ms), and there is an overall time limit for all requests together (for example 2 seconds). A source that keeps failing is not called at all for a while, using a circuit breaker.
- A view endpoint only reads. Writes always go to the relevant resource's own endpoint.

### Partial failure

What happens when one of the sources does not respond is written in the contract, per section:

| Situation | Response |
| --- | --- |
| Critical source (profile) not found | 404 |
| Critical source did not respond | 502, 503 or 504; the whole request fails |
| A non-critical source did not respond | 200; that section is `null`, `UNAVAILABLE` in `meta.sections`, a warning in `meta.notice`. If more than one section could not be retrieved, a single summary warning is returned; which sections are missing is in `meta.sections` |
| The user has no permission to see a section | 200; that section is `null`, `FORBIDDEN` in `meta.sections` |
| The source responded but there is no data | 200; empty list `[]` or zero values, status `OK` |

The subtle but important distinction here: **`null` means "could not be retrieved", `[]` means "there is none".** For one the client shows "cannot be displayed right now, try again"; for the other it shows "no open tickets". Mixing them up leads the agent to give the customer wrong information.

207 Multi-Status is not used for partial success. The response is 200, with the details in `meta`.

### Circular relationships

Records are linked in both directions: a customer has orders, an order has a customer. A support ticket is linked to an order, the order to a customer, and the customer to support tickets. Embedding these without control produces infinite JSON or a very heavy query.

**1. Every resource has two schemas: full and summary.**

```yaml
Customer:              # GET /customers/7 response
  id, name, email, phone, segment, addresses[], createdAt, ...
CustomerRef:           # when it appears inside another record
  id, name             # carries no other relationships
```

Summary schemas carry no relationship fields. This makes cycles structurally impossible: `Order.customer` is a `CustomerRef`, and a `CustomerRef` has no orders.

**2. A back-reference is always a summary or an ID.** The customer inside an order is returned as a `CustomerRef`, and the order inside a support ticket as `{ "id": 40 }`. If the client needs more, it fetches that record from its own endpoint.

**3. `include` cannot loop back.** A request like `GET /customers/7?include=orders.customer` returns **400** because it loops back to the resource it started from. The depth limit (2) provides the same protection.

**4. Database objects are never returned directly.** ORM entities usually carry bidirectional relationships. Serialized directly to JSON, they either fall into an infinite loop (Jackson's `StackOverflowError` in Java is a well-known example) or fire a separate query for each relationship. Every endpoint returns a DTO that matches the schema in the contract.

### Circularly dependent creation

Sometimes two records cannot be created without each other. For example, for a guest checkout, the order depends on a customer and the customer record depends on the first order. There are two solutions:

- **Create them together in one request.** Write an operation endpoint that covers the dependent records and create them all in a single transaction: `POST /checkouts { "customer": {...}, "shippingAddress": {...}, "items": [...] }` → `201` with the created `customerId` and `orderId`.
- **Create a draft, then link.** One of the records is created as `DRAFT` with missing fields, the other is linked to it, and the draft is completed in the last step. This approach fits flows where the steps happen on different screens or at different times.

The client is not expected to send two separate requests in sequence and clean up a failure between them on its own.

### Cycles between services

If the order service calls the customer service to show the customer name, and the customer service calls the order service for "total orders", the services are locked to each other. When one slows down, the other slows down too; when one goes down, both go down.

The solution is to replace requests with events. The order service publishes an `OrderPlaced` event for every order. The customer service listens to this event and keeps a summary on its side (`orderCount`, `lastOrderAt`, `lifetimeValue`). The order service, in turn, copies the customer name into its own record at order time. This copied data may lag slightly; the screen shows a "last updated" time.

### N+1: one request per row in a list

To show the customer name of each order in a list of 20 orders, do not send 20 separate requests.

- **On the server:** Related records are fetched in a single query or a batched call (`WHERE id IN (...)`, the DataLoader pattern).
- **On the client:** A batch read endpoint is used: `GET /customers?ids=3,7,12,19` (at most 100 IDs; IDs that are not found are silently skipped and do not appear in the response).

### Decision summary

| Situation | Solution |
| --- | --- |
| Same service, close relationship (order + items) | `include`, depth at most 2 |
| Different services, one screen | View endpoint or BFF |
| 2–3 independent sections | Client calls in parallel |
| A section could not be retrieved | 200, section `null`, `meta.sections` and `notice` |
| Bidirectional relationship | Full and summary schema; back-reference is always a summary |
| Mutually dependent creation | Single operation endpoint, or draft and link |
| Services call each other | Events and copied data for reads |
| Related record for every row in a list | Batch loading or a `?ids=` endpoint |

## 13. Security, authorization and limits

### Authentication

- Every request carries an `Authorization: Bearer <access token>` header. The token is not carried in a query parameter (`?token=`); URLs end up in logs, browser history and the `Referer` header.
- Access tokens are short-lived (10–15 minutes). In browser clients, the refresh token is carried in an `HttpOnly; Secure; SameSite=Strict` cookie with its path restricted to `/auth`; JavaScript cannot access it.
- **Refresh token rotation:** Every refresh issues a new refresh token and invalidates the old one. If a revoked token is used again (suspected theft), all of the user's sessions are terminated.
- Changing or resetting a password terminates all other sessions.
- The API a token was issued for is stated in the `aud` claim. A token for one API is not accepted by another.

### Do not leak user existence

- At login, a wrong email and a wrong password get the same response: `401 INVALID_CREDENTIALS`.
- "Forgot password" and "resend verification email" requests return `202` whether or not the account exists.
- A record belonging to another tenant returns 404, not 403.

### Authorization

- Authorization is checked on the server on every request. The `permissions` or `allowedActions` fields returned to the client are only for showing buttons in the UI; security does not rely on them.
- Role checks ("is this a manager?") and ownership checks ("does this record belong to them?") are done separately. Forgetting the second is the number one vulnerability on the OWASP API Top 10 list (BOLA: Broken Object Level Authorization).
- Authorization fields are not accepted in the body sent by the client (mass assignment). A request like `PATCH /users/7 { "role": "admin" }` returns 422 unless the contract explicitly allows it. Bodies are validated against the schema in the contract; unknown fields are rejected.

### Multi-tenant systems

- The tenant ID is read from the token, not from the URL or the body.
- Every query must include a tenant filter. Instead of relying on every developer to remember this, enforce it in the data access layer: an ORM filter, a shared query helper, or PostgreSQL row-level security.
- For nested relationships (`/orders/42/items`), check that both the parent and the child belong to the same tenant.

### Rate limit

- Endpoints such as login, signup and password reset are limited both per IP and per account (for example 15 minutes after 5 failed attempts).
- General requests are limited per user or per API key (for example 300 per minute).
- Expensive operations (export, batch operations) have a separate, lower quota.
- Responses show the remaining quota:

```http
RateLimit-Limit: 300
RateLimit-Remaining: 287
RateLimit-Reset: 41
```

When the limit is exceeded, `429` is returned with a `Retry-After` header.

### Other rules

- Only HTTPS is used; HTTP requests are rejected, not redirected.
- CORS does not use `Access-Control-Allow-Origin: *`; allowed origins are listed.
- The request body has a size limit (for example 1 MB for JSON).
- Every response carries an `X-Request-Id` header. If the client sends its own ID, the server uses the same one.
- Sensitive fields such as passwords, tokens and card numbers are not logged; they are masked in logs.
- `GET /health` (liveness) and `GET /ready` (database, queue and storage connections) require no authentication and return no internal details.

## 14. API separation and versioning

### When is a separate API needed?

If the user base, security requirements or load profile differ significantly, APIs are split into separate contracts. A typical product has three APIs:

| API | Base path | Who uses it | Why separate |
| --- | --- | --- | --- |
| Application | `/api/v1` | End users and their administrators | The product itself; write-heavy |
| Reporting | `/reports/v1` | Manager roles | Heavy aggregate queries; can later move to a read replica or a separate service |
| Backoffice | `/admin/v1` | Platform operator (your own team) | Cross-tenant access, separate user table, 2FA, VPN or IP restriction |

Points to watch:

- **A company administrator and a platform admin are different people.** In-company administration (inviting users, editing roles) stays in the application API. The backoffice belongs to the team that sees all tenants and manages the infrastructure (queues, outbox, scheduled jobs, mail logs).
- **Contracts are separate; code can be shared at first.** The three APIs can run in a single application (modular monolith) with different route prefixes. If module boundaries are kept clean, splitting into separate services later is easy.
- **Tokens are separate.** An application token is not valid in the backoffice, and a backoffice token is not valid in the application.
- **Every write operation in the backoffice** requires a mandatory `reason` field and is written to the audit log.
- **If acting on behalf of a user (impersonation)** is needed, a short-lived, preferably read-only token is issued; the token also contains the identity of the admin performing the action.

### Versioning

The major version is in the URL: `/api/v1`. Small, backward-compatible changes do not need a new version.

| Change | Breaking? |
| --- | --- |
| Adding a new endpoint | No |
| Adding a new field to the response | No |
| Adding an optional field to the request | No |
| Adding a new value to an enum | No, if clients tolerate unknown values |
| Adding a new error code | No |
| Removing or renaming a field | Yes |
| Changing a field's type | Yes |
| Adding a new required field to the request | Yes |
| Removing a value from an enum | Yes |
| Changing an error's status code | Yes |
| Changing the default sort order or page size | Yes |

**When is a new version needed?** Backward compatibility is preferred but not required. The decision depends on who uses the API:

- If the API is used only by the same team's client that is deployed together with it (for example a single web frontend), breaking changes are allowed. Backend and frontend are updated together in the same release; there is no need for a new version.
- If the API is used by clients you do not control (a mobile app, an external integration, another team), a breaking change breaks old clients. In that case, the process below applies. Be careful with mobile apps: users may not update the app, and old versions keep running for months.

**When a breaking change is needed in an externally used API:**

1. The new behavior is published under `/v2`; `/v1` keeps working.
2. Old endpoints are marked with `Deprecation` and `Sunset` headers: `Sunset: Wed, 30 Jun 2027 00:00:00 GMT`.
3. Usage is monitored; the shutdown date is announced to clients in advance.
4. When the date arrives, the old version returns 410.

**Rule for clients:** Unknown fields are ignored. An unknown enum value is shown as a generic "other" state; the app does not crash.

## 15. Contract and tooling

An OpenAPI contract is recommended but not required. There are two ways to get one:

| Approach | How | When it fits |
| --- | --- | --- |
| Contract-first | The contract is written by hand; code and clients are generated from it | Frontend and backend are developed in parallel; there are multiple clients or external integrations; the API is implemented in more than one language |
| Code-first | Code is written; the contract is generated from the code (springdoc, NestJS Swagger, FastAPI, swag) | One team and one client; moving fast matters |

Whichever approach is chosen, the rule is the same: the published contract describes the real behavior. In code-first, the contract is generated from the code in CI and is not edited by hand.

### Contract-first workflow

1. **Write the contract.** Endpoints, request and response schemas, error responses and rules (in `description` fields) are written in the OpenAPI file.
2. **Review.** The contract is opened as a pull request. Frontend and backend developers agree on it before any code is written.
3. **Lint.** Most rules in this guide can be checked automatically: naming, error responses on every operation, `operationId` uniqueness.
4. **Generate code.** Client types and functions, and server-side DTOs and interfaces, are generated from the contract.
5. **Work in parallel with a mock.** The frontend is developed against a mock server generated from the contract, before the backend is ready.
6. **Test against the contract.** Automated tests verify that the real server's responses conform to the contract. If the same API has multiple implementations (in different languages), all of them must pass the same test suite.

### File layout

```text
api/
├── common.yaml          # shared schemas: Problem, Money, PageMeta, parameters, error responses
├── app-api.yaml         # application API
├── reports-api.yaml     # reporting API
├── admin-api.yaml       # backoffice API
├── errors.yaml          # error code catalog
├── redocly.yaml         # lint rules
└── dist/                # outputs bundled into a single file (for code generators)
```

Shared parts are referenced with refs like `$ref: './common.yaml#/components/schemas/Problem'`. Since most code generators want a single file, CI bundles the files first.

### Tools

| Task | Tool | Command |
| --- | --- | --- |
| Lint | Redocly CLI or Spectral | `npx @redocly/cli lint app-api.yaml` |
| Bundle into a single file | Redocly CLI | `npx @redocly/cli bundle app-api.yaml -o dist/app-api.yaml` |
| Documentation | Redocly, Swagger UI, Scalar | `npx @redocly/cli preview-docs app-api.yaml` |
| Mock server | Prism | `npx @stoplight/prism-cli mock dist/app-api.yaml` |
| TypeScript client | openapi-typescript, orval | `npx openapi-typescript dist/app-api.yaml -o src/api/app.d.ts` |
| Go | oapi-codegen, ogen | structs and server interface from schemas |
| Java / Kotlin | openapi-generator | DTOs and controller interfaces |
| Breaking change check | oasdiff | `oasdiff breaking old.yaml new.yaml` (runs on PRs in CI) |

Support for OpenAPI 3.1 varies from tool to tool. Constructs such as `type: [string, 'null']` and `if/then` in particular can cause problems in some code generators. If a generator chokes on a schema, writing that schema by hand is better than downgrading the whole contract to an older version.

### What every operation in the contract must have

- A unique `operationId` (it becomes the generated function name: `listOrders`, `confirmOrder`).
- A short `summary` and a `description` explaining the business rules.
- **All** status codes this operation can return, and in which situation it returns which `code`.
- Headers such as `If-Match` and `Idempotency-Key`, if needed.
- For lists, the allowed sort fields, the default sort order and the filters.
- The authorization requirement (which role or permission).

## 16. End-to-end example: the order resource

The set below shows how the rules in this guide are applied together on one resource. It can be used as a template when designing a new resource.

### Endpoint list

| Method | Path | Purpose | Success |
| --- | --- | --- | --- |
| GET | `/orders` | List (offset, filter, sort) | 200 |
| POST | `/orders` | Create (`Idempotency-Key` required) | 201 |
| GET | `/orders/{id}` | Detail (returns ETag) | 200 |
| PATCH | `/orders/{id}` | Partial update (`If-Match` required) | 200 |
| DELETE | `/orders/{id}` | Delete (only in `DRAFT` state) | 204 |
| POST | `/orders/{id}/confirm` | DRAFT → CONFIRMED | 200 |
| POST | `/orders/{id}/cancel` | CONFIRMED → CANCELLED (reason required) | 200 |
| POST | `/orders/{id}/ship` | CONFIRMED → SHIPPED | 200 |
| GET | `/orders/{id}/items` | Items (no pagination, at most 100) | 200 |
| GET | `/orders/{id}/activity` | Change history (cursor) | 200 |
| POST | `/orders/batch-cancel` | Batch cancel (per-item result) | 200 |
| POST | `/exports` | Export the order list | 202 |

The status transitions behind these endpoints:

```mermaid
stateDiagram-v2
    [*] --> DRAFT: POST /orders
    DRAFT --> CONFIRMED: confirm
    DRAFT --> [*]: DELETE
    CONFIRMED --> CANCELLED: cancel (reason required)
    CONFIRMED --> SHIPPED: ship
```

### Create

```http
POST /api/v1/orders
Authorization: Bearer eyJhbGciOi...
Idempotency-Key: 5f1c2a9e-7b1d-4c3e-9a8f-2d6e4b0c1a77
Content-Type: application/json
Accept-Language: en

{
  "customerId": 7,
  "items": [
    { "productId": 15, "quantity": 2 },
    { "productId": 22, "quantity": 1 }
  ],
  "deliveryDate": "2026-11-25",
  "note": "Leave at the door"
}
```

```http
HTTP/1.1 201 Created
Location: /api/v1/orders/42
ETag: "1"
Content-Language: en
X-Request-Id: 01JD3K9Z6Q2W8
Content-Type: application/json

{
  "data": {
    "id": 42,
    "status": "DRAFT",
    "customer": { "id": 7, "name": "Ayşe Yılmaz" },
    "items": [
      { "id": 301, "product": { "id": 15, "name": "Wireless mouse" }, "quantity": 2,
        "unitPrice": { "amount": "450.00", "currency": "TRY" } },
      { "id": 302, "product": { "id": 22, "name": "Mousepad" }, "quantity": 1,
        "unitPrice": { "amount": "150.00", "currency": "TRY" } }
    ],
    "total": { "amount": "1050.00", "currency": "TRY" },
    "deliveryDate": "2026-11-25",
    "note": "Leave at the door",
    "allowedActions": ["EDIT", "DELETE", "CONFIRM"],
    "version": 1,
    "createdAt": "2026-11-20T09:30:00Z",
    "updatedAt": "2026-11-20T09:30:00Z"
  }
}
```

### List

```http
GET /api/v1/orders?status=CONFIRMED&status=SHIPPED&createdFrom=2026-11-01&sort=-total&page=1&size=2
```

```json
{
  "data": [
    { "id": 40, "status": "SHIPPED", "customer": { "id": 3, "name": "Mehmet Kaya" },
      "total": { "amount": "8900.00", "currency": "TRY" }, "createdAt": "2026-11-12T14:02:00Z" },
    { "id": 38, "status": "CONFIRMED", "customer": { "id": 7, "name": "Ayşe Yılmaz" },
      "total": { "amount": "3200.00", "currency": "TRY" }, "createdAt": "2026-11-08T10:45:00Z" }
  ],
  "meta": {
    "page": 1, "size": 2, "totalItems": 14, "totalPages": 7,
    "totals": { "amount": "41250.00", "currency": "TRY" }
  }
}
```

### State transition and warning

```http
POST /api/v1/orders/42/confirm
If-Match: "1"
```

```json
{
  "data": { "id": 42, "status": "CONFIRMED", "allowedActions": ["CANCEL", "SHIP"], "version": 2, "...": "..." },
  "meta": {
    "notice": {
      "code": "STOCK_LOW", "level": "WARNING", "message": "Only 2 Wireless mouse left in stock.",
      "field": "items[0].productId"
    }
  }
}
```

### When two people change the same record at the same time

```http
PATCH /api/v1/orders/42
If-Match: "1"
Content-Type: application/merge-patch+json

{ "note": "Leave with the neighbor" }
```

```http
HTTP/1.1 412 Precondition Failed
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/precondition-failed",
  "title": "The record was changed by someone else",
  "status": 412,
  "code": "VERSION_MISMATCH",
  "detail": "The record is now at version 2. Refresh the page and try again.",
  "traceId": "01JD3M4R8T1Y5"
}
```

### Invalid state transition

```http
POST /api/v1/orders/40/cancel
If-Match: "5"
Content-Type: application/json

{ "reason": "Customer changed their mind" }
```

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/conflict",
  "title": "Order has already been shipped",
  "status": 409,
  "code": "ORDER_ALREADY_SHIPPED",
  "detail": "A shipped order cannot be cancelled; start the return process instead.",
  "traceId": "01JD3N7W2K9P4"
}
```

### Validation error

```http
POST /api/v1/orders
Idempotency-Key: 0b3e...
Content-Type: application/json

{ "customerId": 7, "items": [], "deliveryDate": "2026-11-18" }
```

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://errors.example.com/validation",
  "title": "Validation error",
  "status": 422,
  "code": "VALIDATION_FAILED",
  "traceId": "01JD3P1C6V3H8",
  "errors": [
    { "field": "items", "code": "TOO_FEW_ITEMS", "message": "At least one product must be added.", "params": { "min": 1 } },
    { "field": "deliveryDate", "code": "DATE_IN_PAST", "message": "Delivery date cannot be in the past." }
  ]
}
```

### An excerpt from the OpenAPI contract

```yaml
/orders/{id}/cancel:
  post:
    operationId: cancelOrder
    summary: Cancel the order (CONFIRMED → CANCELLED)
    description: |
      Only orders in `CONFIRMED` state can be cancelled.
      - If already shipped: 409 ORDER_ALREADY_SHIPPED
      - If the user is neither the order owner nor a manager: 403 INSUFFICIENT_ROLE
      Stock return and customer notification are done through the outbox.
    parameters:
      - $ref: './common.yaml#/components/parameters/Id'
      - $ref: './common.yaml#/components/parameters/IfMatch'
    requestBody:
      required: true
      content:
        application/json:
          schema:
            type: object
            required: [reason]
            properties:
              reason: { type: string, minLength: 5, maxLength: 500 }
    responses:
      '200':
        description: Cancelled.
        headers:
          ETag: { $ref: './common.yaml#/components/headers/ETag' }
        content:
          application/json:
            schema: { $ref: '#/components/schemas/OrderResponse' }
      '401': { $ref: './common.yaml#/components/responses/Unauthorized' }
      '403': { $ref: './common.yaml#/components/responses/Forbidden' }
      '404': { $ref: './common.yaml#/components/responses/NotFound' }
      '409': { $ref: './common.yaml#/components/responses/Conflict' }
      '412': { $ref: './common.yaml#/components/responses/PreconditionFailed' }
      '422': { $ref: './common.yaml#/components/responses/UnprocessableEntity' }
      '428': { $ref: './common.yaml#/components/responses/PreconditionRequired' }
```

## 17. Anti-patterns and checklist

### Don'ts

| Wrong | Right |
| --- | --- |
| `200` + `{ "success": false, "error": "..." }` | 4xx/5xx + Problem body |
| Made-up status code (460, 499, 7xx) | Standard code + `code` in the body |
| 400 for every error | 401, 403, 404, 409, 422 according to the decision tree |
| 404 for an empty list | 200 + `"data": []` |
| Mandatory `message` on every successful response | UI text lives in the client; `meta.notice` only when needed |
| `GET /getOrders`, `POST /orders/42/delete` | `GET /orders`, `DELETE /orders/42` |
| `PATCH { "status": "SHIPPED" }` | `POST /orders/42/ship` |
| `/companies/5/orders` (tenant in the URL) | Tenant is read from the token |
| Float for money: `"total": 1050.5` | `{ "amount": "1050.50", "currency": "TRY" }` |
| Local time: `"2026-11-20 12:30"` | UTC ISO 8601: `"2026-11-20T09:30:00Z"` |
| Number for an enum: `"status": 3` | `"status": "SHIPPED"` |
| `?size=all`, `?paginate=false` or an unbounded list | Purpose-specific endpoint: lookup, summary, sync or export |
| Silently correcting the `size` limit | Returning 400 |
| Writing the `sort` value directly into SQL | Whitelist; 400 for an unknown field |
| Doing a long operation inside the HTTP request | 202 + queue + polling |
| Sending mail or a queue message directly from inside a transaction | Transactional outbox |
| Carrying the token in a query parameter | `Authorization` header |
| Choosing the language with `?lang=tr` | `Accept-Language` header |
| Returning formatted values: `"1.250,50 ₺"`, `"20 Kasım 2026"` | Raw value; formatting happens in the client |
| Stack trace in a 500 response | Only `traceId` |
| 403 for another tenant's record | 404 |
| A contract that describes different behavior than the code | Contract-first, or generate the contract from the code in CI |
| Validating only on the client | Every field is validated on the server |
| String, number or array fields without limits | Min/max for every field according to the business rule |
| Stopping at the first error and returning a single error | All field errors at once in `errors[]` |

### New endpoint checklist

Before an endpoint is published:

**Design**

- [ ] Path is a plural noun in kebab-case; no verbs (except action endpoints).
- [ ] Method is correct; GET has no side effects.
- [ ] Any state change is defined as a separate action endpoint.
- [ ] `operationId`, `summary` and a `description` explaining the business rules are written.

**Request**

- [ ] Every field in the body, query, path and headers is validated: required, type, length or value limit, format and business rule (section 9).
- [ ] Unknown body fields are rejected.
- [ ] For PATCH, `application/merge-patch+json` and `minProperties: 1` are used.
- [ ] For a record that changes, `If-Match` is required.
- [ ] For a POST that affects money or stock, `Idempotency-Key` is required.
- [ ] Money, date, ID and enum fields use the formats in section 8.
- [ ] If content varies by language, `Accept-Language` is honored; the response returns `Content-Language` and `Vary: Accept-Language`.

**Response**

- [ ] Successful response is in the `{ data, meta? }` envelope.
- [ ] Create returns `201` + `Location`; async work returns `202` + `Location`.
- [ ] For a list, a pagination strategy is chosen; sort fields and the default sort order are documented.
- [ ] Related records are returned with just enough summary information to display on screen.

**Errors**

- [ ] All status codes that can be returned are listed.
- [ ] The `code` of every business error is added to the error catalog.
- [ ] The authorization rule (role and ownership) is documented.
- [ ] Tenant isolation is considered; another tenant's record returns 404.

**Limits and quality**

- [ ] List size, file size and batch operation item count have an upper limit.
- [ ] Whether a rate limit is needed has been evaluated.
- [ ] If there is a contract, it passes lint with no errors.
- [ ] Any breaking change is made deliberately; if external clients are affected, it is versioned (section 14).
- [ ] Tests are written: success case, every error code, boundary values of validation rules, unauthorized access and another tenant's data.

### References

- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) — methods, status codes, conditional requests
- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457) — error format
- [RFC 7396: JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) — PATCH body
- [RFC 8594: The Sunset HTTP Header](https://www.rfc-editor.org/rfc/rfc8594) — version retirement
- [OpenAPI Specification 3.1](https://spec.openapis.org/oas/v3.1.0) — contract format
- [OWASP API Security Top 10](https://owasp.org/API-Security/) — API security vulnerabilities
