# Code Structure and Layers

🇬🇧 English | [🇹🇷 Türkçe](code-structure.tr.md)

This document defines how backend code is split into layers and how classes and methods are kept small and readable. The examples use Spring Boot, but the rules are stack-agnostic: a Go+chi handler or a Hono route plays the role of the controller, and the same service and repository split applies. Response and error formats are defined in the [REST API Design Guide](../api/rest/rest-api-design.md); this document only shows where that format is produced in the code.

## Quick checklist

- [ ] Layers are controller → service → repository; business logic lives only in the service layer.
- [ ] Controllers are thin: they translate HTTP to DTOs and back, nothing else.
- [ ] Entities never leave the service layer; every response is a DTO.
- [ ] One global exception handler produces every error response in the REST guide format.
- [ ] 500 errors return no detail to the client; the full error is logged with the `traceId`.
- [ ] Irreversible operations (delete, bulk update) require a second, explicit confirmation step.
- [ ] No class over 1000 lines, no method over 150 lines, no method with more than 5 parameters.
- [ ] Guard clauses instead of nested `if` blocks; complex conditions are extracted into named methods.
- [ ] No abstraction is added "just in case".

## 1. Layers: controller → service → repository

Every request goes through three layers, and each layer has one job:

| Layer | Job | Must not |
| --- | --- | --- |
| Controller | Parse the request, validate the DTO, call one service method, map the result to the response | Contain business rules, call repositories, open transactions |
| Service | Business rules, transactions, orchestration of repositories and external clients | Know about HTTP (status codes, headers, `HttpServletRequest`) |
| Repository | Read and write data | Contain business decisions |

**Why:** When business logic sits in the service layer, the same rule is applied whether the call comes from a controller, a scheduler or a message consumer. A rule hidden in a controller is skipped the first time a job calls the service directly.

```mermaid
flowchart LR
    HTTP["HTTP request"] --> C["OrderController<br/>parse, validate DTO"]
    C --> S["OrderService<br/>business rules, @Transactional"]
    SCH["Scheduler"] --> S
    MQ["Message consumer"] --> S
    S --> R["OrderRepository<br/>read and write data"]
    R --> DB[("Database")]
```

```java
@RestController
@RequestMapping("/orders")
@RequiredArgsConstructor
class OrderController {

    private final OrderService orderService;

    @PostMapping("/{id}/cancel")
    OrderResponse cancel(@PathVariable long id, @Valid @RequestBody CancelOrderRequest request) {
        return orderService.cancel(id, request.reason());   // HTTP <-> DTO only
    }
}

@Service
@RequiredArgsConstructor
class OrderService {

    private final OrderRepository orderRepository;

    @Transactional
    public OrderResponse cancel(long id, String reason) {
        Order order = orderRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("ORDER_NOT_FOUND"));
        order.cancel(reason);                                // business rule lives here
        return OrderResponse.from(order);
    }
}
```

In Go or Hono the shape is the same: the handler decodes and validates the request, calls a service function, and encodes the result.

## 2. Entities never leave the service layer

Every response is a DTO built from the entity. The entity itself is never serialized to the client.

**Why:** An entity carries fields the client must not see (password hashes, internal flags, other tenants' references). Serializing it also triggers lazy loading outside the transaction, ties the API contract to the database schema, and can loop forever on bidirectional relationships. A DTO makes the contract explicit: a new column does not appear in the API until someone adds it on purpose.

```java
public record OrderResponse(long id, String status, MoneyDto total, Instant createdAt) {

    public static OrderResponse from(Order order) {
        return new OrderResponse(
                order.getId(),
                order.getStatus().name(),
                MoneyDto.from(order.getTotal()),
                order.getCreatedAt());
    }
}
```

The same applies to input: the controller receives a request DTO (`CreateOrderRequest`), never an entity. Binding a request straight into an entity lets the client set fields such as `id`, `status` or `ownerId` (mass assignment; see [API Vulnerabilities](../security/api-vulnerabilities.md)).

## 3. One response format, produced in one place

Responses follow one consistent format across the whole API. That format is defined in the [REST API Design Guide](../api/rest/rest-api-design.md): success responses use `{ data, meta }` (section 5) and errors use RFC 9457 Problem Details with a stable `code` (section 6). There is **no** `{ success, data, error }` envelope; the status code tells success from failure.

In code, every error response is produced by a single global exception handler. Services throw typed exceptions that carry the error code; they never build HTTP responses themselves.

```java
@RestControllerAdvice
@RequiredArgsConstructor
class GlobalExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    ProblemDetail handleBusiness(BusinessException ex) {
        ProblemDetail problem = ProblemDetail.forStatus(ex.status());
        problem.setTitle(ex.title());
        problem.setProperty("code", ex.code());
        problem.setProperty("traceId", MDC.get("traceId"));
        return problem;
    }
}
```

**Why one place:** If each controller formats its own errors, the format drifts within weeks. One handler guarantees that the client can rely on the same shape for every endpoint. Request validation rules and the `errors[]` array are covered in section 9 of the REST guide.

## 4. 500 errors: no detail to the client, full detail in the log

An unexpected error returns `500` with code `INTERNAL_ERROR` and the `traceId`, nothing else. The full exception, with stack trace, is logged at `error` level under the same `traceId`.

```java
@ExceptionHandler(Exception.class)
ProblemDetail handleUnexpected(Exception ex) {
    String traceId = MDC.get("traceId");
    log.error("Unhandled exception, traceId={}", traceId, ex);   // full detail goes to the log
    ProblemDetail problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    problem.setTitle("An unexpected error occurred");
    problem.setProperty("code", "INTERNAL_ERROR");
    problem.setProperty("traceId", traceId);
    return problem;                                              // no message, no stack trace
}
```

**Why:** Stack traces, SQL fragments, class names and file paths tell an attacker which framework, database and library versions you run. The client cannot act on them anyway. The user reports the `traceId`, and the developer finds the exact request in the logs. What to log and what never to log is covered in [Logging and Monitoring](../security/logging-and-monitoring.md) and [Observability](observability.md).

## 5. Two-step confirmation for irreversible operations

Operations that cannot be undone (hard delete, bulk update, bulk cancel, purging data) are never executed by a single request. The first step shows what will happen; the second step executes it with an explicit confirmation.

```mermaid
sequenceDiagram
    participant U as User
    participant API
    U->>API: POST /orders/bulk-cancel/preview (filter)
    API-->>U: 200 OK, affectedCount + confirmationToken
    Note over U: reviews the impact
    U->>API: POST /orders/bulk-cancel (confirmationToken, reason)
    API->>API: token short-lived, same user, same parameters?
    alt token valid and affected set unchanged
        API-->>U: bulk cancel is executed
    else other user or filter, expired, or set changed
        API-->>U: rejected, preview again
    end
```

A common shape is preview, then confirm:

```http
POST /orders/bulk-cancel/preview
{ "filter": { "status": "PENDING", "createdBefore": "2026-11-01T00:00:00Z" } }

200 OK
{ "data": { "affectedCount": 312, "confirmationToken": "c9f1..." } }
```

```http
POST /orders/bulk-cancel
{ "confirmationToken": "c9f1...", "reason": "Expired orders" }
```

- The preview returns the number of affected records (and a sample if useful), so the user sees the impact before committing.
- The confirmation token is short-lived and bound to the user and the exact parameters of the preview. A token from a different filter or user is rejected.
- If the affected set changed meaningfully between the steps, the operation is rejected and the user previews again.

**Why:** A wrong filter in a bulk operation, or a delete on the wrong ID, cannot be fixed with a rollback once it is committed. A confirmation dialog on the client is not enough on its own: scripts, retries and other clients call the API directly. Where possible, make deletes reversible in the first place with soft delete (see [Persistence and Query Performance](persistence-and-queries.md)). Batch endpoint rules (per-item results, item limits) are in section 10 of the REST guide.

## 6. Size limits for classes and methods

| Unit | Limit | When exceeded |
| --- | --- | --- |
| Class | 1000 lines | Split by responsibility (for example `OrderPricingService`, `OrderCancellationService`) |
| Method | 150 lines | Extract steps into named private methods |
| Method parameters | 5 | Group them into a DTO or parameter object |

These are hard upper bounds, not targets. Most methods should be far shorter.

> **From the field:** These limits come from real projects: past them, a class or method stops being reviewable, and every change starts breaking something unrelated.

**Why:** A 1000-line class almost always has more than one reason to change, and every change risks breaking an unrelated part. A long parameter list is easy to call in the wrong order, especially with several parameters of the same type.

```java
// ❌ 7 parameters, two of the same type next to each other
List<OrderResponse> search(String status, Long customerId, Instant from, Instant to,
                           BigDecimal minTotal, BigDecimal maxTotal, String sort);

// ✅ one request object; adding a filter does not change the signature
public record OrderSearchCriteria(String status, Long customerId, Instant from, Instant to,
                                  BigDecimal minTotal, BigDecimal maxTotal) {}

List<OrderResponse> search(OrderSearchCriteria criteria, Pageable pageable);
```

## 7. Guard clauses instead of nested ifs

Check the conditions that stop the method first and return (or throw) early. The main path then reads top to bottom without indentation. When a condition is complex, extract it into a method whose name says what it checks.

```java
// ❌ nested ifs; the real work is three levels deep
public void ship(Order order) {
    if (order != null) {
        if (order.getStatus() == Status.CONFIRMED) {
            if (order.getItems().stream().allMatch(i -> i.getStock() >= i.getQuantity())) {
                shippingClient.createShipment(order);
            } else {
                throw new BusinessException("INSUFFICIENT_STOCK");
            }
        }
    }
}

// ✅ guard clauses and a named condition
public void ship(Order order) {
    if (order == null) throw new NotFoundException("ORDER_NOT_FOUND");
    if (order.getStatus() != Status.CONFIRMED) throw new BusinessException("ORDER_NOT_CONFIRMED");
    if (!hasStockForAllItems(order)) throw new BusinessException("INSUFFICIENT_STOCK");

    shippingClient.createShipment(order);
}

private boolean hasStockForAllItems(Order order) {
    return order.getItems().stream().allMatch(i -> i.getStock() >= i.getQuantity());
}
```

**Why:** Each level of nesting is one more condition the reader has to keep in mind. Guard clauses also make every failure explicit; in the nested version, a non-confirmed order silently does nothing.

The full walkthrough, with tests and when to move on to Chain of Responsibility, is in [Guard Clauses and Early Return](../general/guard-clauses-and-early-return.md).

## 8. Simplicity: remove before you add

Beauty is in simplicity, and simplicity comes from removing things, not from adding layers. Do not add an abstraction until there is a real second use for it.

- No interface, factory or strategy for something that has exactly one implementation and no concrete plan for a second.
- No generic base service or base controller that every class must extend "for consistency".
- No configuration option for behavior nobody has asked to change.
- Delete dead code instead of commenting it out; version control keeps the history.

**Why:** Every abstraction is a layer the next developer has to read through to find what actually happens. Code that is easy to delete is easier to change than code that tries to predict the future. When the second use case arrives, the right abstraction is usually clear, and different from the one guessed in advance.

## Related documents

- [REST API Design Guide](../api/rest/rest-api-design.md): response envelope, error catalog, validation, batch operations
- [Persistence and Query Performance](persistence-and-queries.md): repositories, queries, soft delete
- [Observability](observability.md): logging, `traceId`, error tracking
- [Logging and Monitoring](../security/logging-and-monitoring.md): what must never be logged
- [API Vulnerabilities](../security/api-vulnerabilities.md): mass assignment and excessive data exposure
- [Pattern Glossary](patterns.md)
