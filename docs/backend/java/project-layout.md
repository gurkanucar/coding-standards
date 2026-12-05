# Spring Boot Project Layout

🇬🇧 English | [🇹🇷 Türkçe](project-layout.tr.md)

This document shows how the rules in [Project Structure](../../architecture/project-structure.md) look in a Spring Boot backend. It is derived from the reference project: a multi-tenant Spring Boot 3 / JPA / MapStruct application organized as a feature-first modular monolith. The shared doc says *what* the rules are; this one shows the packages, classes and annotations that implement them, plus the drift found in the reference project, turned into rules. Layering in general is covered in [Code Structure and Layers](../code-structure.md); the frontend counterpart is [Feature Package Architecture](../../frontend/react/feature-architecture.md).

## Folder layout

```text
src/main/java/com/example/app/
├── Application.java                  # entrypoint + composition root (component scan, @Enable* switches)
├── domain/                           # business features; one package per feature
│   ├── shared/                       # shared kernel: base classes only, no business logic
│   │   ├── entity/BaseEntity.java            # createdAt/updatedAt/createdBy/updatedBy (JPA auditing)
│   │   ├── repository/BaseJpaRepository.java # JpaRepository + JpaSpecificationExecutor
│   │   ├── repository/specification/BaseSpecification.java  # like, equals, byWorkspaceId, createdBetween
│   │   └── model/request/BaseFilterRequest.java              # page, size, sort, date range, toPageable()
│   ├── area/                         # one feature; every feature has this same skeleton
│   │   ├── controller/AreaController.java
│   │   ├── usecase/                  # one class per action: CreateAreaUseCase, GetAllAreasUseCase, ...
│   │   ├── finder/AreaFinder.java    # public surface: lookups other features and own use cases use
│   │   ├── service/                  # optional: logic shared by several use cases of THIS feature
│   │   ├── repository/AreaRepository.java
│   │   ├── repository/specification/AreaSpecification.java
│   │   ├── entity/Area.java
│   │   ├── model/dto/AreaResponseDto.java
│   │   ├── model/request/{CreateAreaRequest, UpdateAreaRequest, AreaFilterRequest}.java
│   │   ├── model/event/              # events this feature publishes (records), public surface
│   │   ├── mapper/AreaMapper.java    # MapStruct
│   │   ├── exception/AreaExceptionType.java
│   │   ├── enums/                    # feature enums (statuses, types)
│   │   ├── listener/                 # handlers for other features' events (optional)
│   │   └── scheduler/                # @Scheduled jobs of this feature (optional)
│   ├── workspace/  product/  offer/  tableorder/  receipt/  ...
│   └── auth/{user, role, refreshtoken}/   # a feature group; each sub-package is a feature
└── infra/                            # technical platform; knows no feature
    ├── config/        # cache, redis, s3, async, scheduler, i18n messages, openapi, filters, aspects
    ├── security/      # JWT filter, SecurityConfig, TenantContext, auth endpoints
    ├── response/      # ApiResponse ({ data, meta })
    ├── exception/     # GlobalExceptionHandler, BusinessException, ExceptionType, ExceptionUtil
    ├── outbox/        # recommended: OutboxMessage, relay (see "Talking to other features")
    ├── integration/   # clients for external services (SMS, AI vision, ...)
    ├── realtime/      # WebSocket + Redis pub/sub fan-out
    ├── excel/         # workbook read/write helpers, ExportFile
    └── seed/          # dev/demo data seeders
src/main/resources/
├── application.yml, application-dev.yml, application-prod.yml
├── db/migration/      # Flyway: V1__init.sql, V2__add_area.sql, ...
└── messages.properties, messages_tr.properties     # i18n for error messages
src/test/java/com/example/app/
├── ArchitectureTest.java              # boundary rules (see "Enforcing the boundaries")
└── domain/<feature>/usecase/<Verb><Entity>UseCaseTest.java
```

`finder/`, `model/event/`, `listener/`, `scheduler/` and `infra/outbox/` are the recommended shape; the reference project keeps finders inside `usecase/` and has no outbox yet (see "Drift to avoid").

## Roles of each file/folder in a feature

| Folder | Role | May depend on | Must not |
| --- | --- | --- | --- |
| `controller/` | HTTP ↔ DTO, `@PreAuthorize`, `@Valid`, wraps the result in `ApiResponse` | own `usecase/`, `model/`, `infra.response` | Inject services, repositories or finders; contain business rules |
| `usecase/` | One business action per class, one public `execute`, class-level `@Transactional` | own `repository/`, `finder/`, `service/`, `mapper/`; other features' `finder/` and `model/` | Inject another feature's repository or use case; return `ResponseEntity` |
| `finder/` | `requireById` and other lookups, always tenant-scoped, throws the feature's NOT_FOUND | own `repository/`, `mapper/` | Contain business rules or write data |
| `service/` | Logic reused by several use cases of the same feature (optional) | own `repository/` | Be injected by controllers or other features |
| `repository/` | Spring Data interface + `specification/`; the only place that touches JPA queries | `entity/`, `domain.shared` | Contain business decisions |
| `entity/` | JPA entities of this feature; tenant column `workspaceId` | `domain.shared.entity`, own `enums/` | Hold `@ManyToOne`/`@ManyToMany` to another feature's entity |
| `model/dto`, `model/request` | Response DTOs, request DTOs with Bean Validation | `enums/` | Contain JPA annotations |
| `model/event` | Event records this feature publishes | nothing | Carry entities |
| `mapper/` | MapStruct: `toX`, `toXResponseDto`, `updateXFromRequest` | `entity/`, `model/` | Look up data |
| `exception/` | `XExceptionType` enum: i18n key, HTTP status, code | `infra.exception.model` | Hold messages as literals |
| `listener/` | Reacts to another feature's event and changes only own data | own `repository/`, other features' `model/event` | Call another feature's repository |
| `scheduler/` | `@Scheduled` entry points; delegate to a use case | own `usecase/` | Contain business logic |

## Request flow

The steps below, in one picture:

```mermaid
flowchart LR
  C["Client"] --> J["JwtFilter + TenantContext"]
  J --> Ctl["AreaController<br/>@PreAuthorize, @Valid"]
  Ctl --> U["CreateAreaUseCase<br/>@Transactional"]
  U --> F["AreaFinder"]
  U --> R["AreaRepository"]
  F --> R
  R --> DB[("Database")]
  U -.->|"BusinessException"| H["GlobalExceptionHandler"]
  H -.->|"problem+json"| C
```

1. `JwtFilter` (infra.security) authenticates the request; `TenantContext` resolves the current workspace from the token (and, for roles allowed to switch, from `X-Workspace-Id`, verified against the token).
2. The controller checks the role with `@PreAuthorize`, validates the request DTO, calls exactly one use case and wraps the result.

```java
@RestController
@RequestMapping("/api/v1/areas")
@RequiredArgsConstructor
public class AreaController {

    private final CreateAreaUseCase createAreaUseCase;
    private final GetAllAreasUseCase getAllAreasUseCase;
    private final DeleteAreaUseCase deleteAreaUseCase;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZATION_MANAGER','MANAGER')")
    public ApiResponse<AreaResponseDto> create(@Valid @RequestBody CreateAreaRequest request) {
        return ApiResponse.of(createAreaUseCase.execute(request));
    }

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public ApiResponse<List<AreaResponseDto>> getAll(@ParameterObject @Valid AreaFilterRequest filter) {
        return ApiResponse.page(getAllAreasUseCase.execute(filter));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN','ORGANIZATION_MANAGER','MANAGER')")
    public void delete(@PathVariable UUID id) {
        deleteAreaUseCase.execute(id);
    }
}
```

3. The use case owns the transaction and the business rules. Writes use `@Transactional`, reads use `@Transactional(readOnly = true)`, both on the class.

```java
@Service
@RequiredArgsConstructor
@Transactional
public class CreateAreaUseCase {

    private final AreaRepository areaRepository;
    private final AreaMapper areaMapper;
    private final TenantContext tenantContext;

    public AreaResponseDto execute(CreateAreaRequest request) {
        UUID workspaceId = tenantContext.currentWorkspaceId();
        if (areaRepository.existsByWorkspaceIdAndName(workspaceId, request.getName())) {
            throw ExceptionUtil.of(AreaExceptionType.AREA_NAME_EXISTS, request.getName());
        }
        Area area = areaMapper.toArea(request);
        area.setWorkspaceId(workspaceId);
        return areaMapper.toAreaResponseDto(areaRepository.save(area));
    }
}
```

4. Loading by id always goes through the finder. It scopes the query to the current workspace, so a record in another workspace is simply "not found".

```java
@Component
@RequiredArgsConstructor
public class AreaFinder {

    private final AreaRepository areaRepository;
    private final TenantContext tenantContext;

    public Area requireById(UUID id) {
        return areaRepository.findByIdAndWorkspaceId(id, tenantContext.currentWorkspaceId())
                .orElseThrow(() -> ExceptionUtil.of(AreaExceptionType.AREA_NOT_FOUND, id));
    }
}
```

5. Lists use a `XFilterRequest extends BaseFilterRequest` and a Specification chain that **always starts with the workspace filter**. Every other spec returns `null` for an empty filter value, so it is skipped.

```java
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GetAllAreasUseCase {

    private final AreaRepository areaRepository;
    private final AreaMapper areaMapper;
    private final TenantContext tenantContext;

    public Page<AreaResponseDto> execute(AreaFilterRequest filter) {
        Specification<Area> spec = Specification.<Area>unrestricted()
                .and(BaseSpecification.byWorkspaceId(tenantContext.currentWorkspaceId()))
                .and(AreaSpecification.hasNameLike(filter.getName()))
                .and(AreaSpecification.isActive(filter.getIsActive()))
                .and(BaseSpecification.createdBetween(filter.getCreatedFrom(), filter.getCreatedTo()));
        return areaRepository.findAll(spec, filter.toPageable()).map(areaMapper::toAreaResponseDto);
    }
}
```

6. Mapping is MapStruct only. Partial updates ignore `null` fields; fields the client must not set are ignored explicitly.

```java
@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.IGNORE)
public interface AreaMapper {

    @Mapping(target = "workspaceId", ignore = true)
    @Mapping(target = "isActive", constant = "true")
    Area toArea(CreateAreaRequest request);

    AreaResponseDto toAreaResponseDto(Area area);

    @BeanMapping(nullValuePropertyMappingStrategy = NullValuePropertyMappingStrategy.IGNORE)
    @Mapping(target = "workspaceId", ignore = true)
    void updateAreaFromRequest(UpdateAreaRequest request, @MappingTarget Area area);
}
```

7. Any `BusinessException` thrown on the way is turned into a problem+json response by the single `GlobalExceptionHandler` (see "Errors and responses").

## Talking to other features

**Reads go through the other feature's finder, never its repository or use case.** A finder method meant for other features returns a DTO from `model/` (or nothing), not the entity, so the caller cannot reach into another feature's tables through lazy relations.

```java
// domain/auth/user/finder/UserFinder.java: public surface of the user feature
public UserRef requireWaiter(UUID userId) {
    User user = userRepository.findByIdAndWorkspaceId(userId, tenantContext.currentWorkspaceId())
            .orElseThrow(() -> ExceptionUtil.of(UserExceptionType.USER_NOT_FOUND, userId));
    if (!user.hasRole("WAITER")) {
        throw ExceptionUtil.of(UserExceptionType.USER_NOT_WAITER, userId);
    }
    return userMapper.toUserRef(user);   // record UserRef(UUID id, String fullName)
}
```

**References across features are ids.** An entity stores `UUID waiterId` or a join table of ids (`@ElementCollection Set<UUID> waiterIds`), not `@ManyToOne User`. Relations inside one feature (receipt → receipt items) stay normal JPA relations.

**Side effects across features go through events in the outbox.** Instead of one use case deleting rows from a dozen other features, the owner writes an event in the same transaction; each feature cleans up its own data. The relay in `infra/outbox` reads unpublished rows and dispatches them with `ApplicationEventPublisher`; handlers are idempotent. Details: [Async Jobs, Schedulers and Messaging](../async-jobs-and-messaging.md).

```mermaid
sequenceDiagram
  participant D as DeleteWorkspaceUseCase
  participant OB as outbox table
  participant RL as infra/outbox relay
  participant L as AreaWorkspaceDeletedListener
  Note over D,OB: one transaction
  D->>D: workspace.markDeleted()
  D->>OB: save OutboxMessage(WorkspaceDeleted)
  RL->>OB: read unpublished rows
  RL->>L: dispatch WorkspaceDeleted via ApplicationEventPublisher
  L->>L: areaRepository.deleteByWorkspaceId (idempotent)
```

```java
// domain/workspace/usecase/DeleteWorkspaceUseCase.java
public void execute(UUID id) {
    Workspace workspace = workspaceFinder.requireById(id);
    workspace.markDeleted();                                      // soft delete, same transaction
    outboxRepository.save(OutboxMessage.of(new WorkspaceDeleted(id)));
}

// domain/area/listener/AreaWorkspaceDeletedListener.java
@Component
@RequiredArgsConstructor
public class AreaWorkspaceDeletedListener {

    private final AreaRepository areaRepository;

    @EventListener
    @Transactional
    public void on(WorkspaceDeleted event) {                      // safe to run twice
        areaRepository.deleteByWorkspaceId(event.workspaceId());
    }
}
```

## Platform / infra: what lives there

| Package | Contents | Rule |
| --- | --- | --- |
| `infra/config` | Cache names and managers, Redis, S3/storage, async executors, scheduler pool, `MessageSource` + `MessageUtil`, OpenAPI, servlet filters, aspects | Pure configuration; no feature class imported |
| `infra/security` | `JwtFilter`, `SecurityConfig`, `TenantContext`, token service, auth/me endpoints | The one listed exception: may use `auth.user` and `workspace` through their finders |
| `infra/response` | `ApiResponse<T>` and `PageMeta` | Used by every controller |
| `infra/exception` | `GlobalExceptionHandler`, `BusinessException`, `ExceptionType`, `ExceptionUtil`, `CommonExceptionType`, `TenantExceptionType` | Features add their own `XExceptionType`, never a handler |
| `infra/outbox` | `OutboxMessage`, `OutboxRepository`, relay with ShedLock | Recommended; stores serialized events, knows no feature type |
| `infra/integration` | One sub-package per external service (client, config properties, DTOs) | Features call these; the client never calls back into a feature |
| `infra/realtime` | WebSocket config, session registries, Redis pub/sub publisher and listener | Generic: takes a topic and a payload; features build the payload |
| `infra/excel` | `ExcelWorkbooks`, `ExcelCells`, `ExportFile`, import error types | Helpers only; the export/import use cases live in the feature |
| `infra/seed` | Dev and demo data seeders | The other listed exception; runs only in `dev` profile |

The composition root is `Application.java` with component scanning plus the `@Configuration` classes in `infra/config`; no feature wires another feature by hand.

## Errors and responses

Each feature declares its errors in one enum. The i18n key is resolved with the request's `Accept-Language` (`messages.properties`, `messages_tr.properties`), so the same code returns a localized message.

```java
@Getter
@RequiredArgsConstructor
public enum AreaExceptionType implements ExceptionType {

    AREA_NOT_FOUND("error.area.not_found", HttpStatus.NOT_FOUND, "AREA_NOT_FOUND"),
    AREA_NAME_EXISTS("error.area.name_exists", HttpStatus.CONFLICT, "AREA_NAME_EXISTS");

    private final String key;
    private final HttpStatus status;
    private final String code;
}
```

```properties
error.area.not_found=Area {0} not found.
error.area.name_exists=An area named ''{0}'' already exists in this workspace.
```

Use cases throw with `ExceptionUtil.of(AreaExceptionType.AREA_NAME_EXISTS, name)`, which builds a `BusinessException(message, status, code)`. One handler turns it into RFC 9457 problem+json as defined in [REST API Design](../../api/rest/rest-api-design.md):

```java
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    ProblemDetail handleBusiness(BusinessException ex, HttpServletRequest request) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(ex.getStatus(), ex.getMessage());
        problem.setType(URI.create("https://errors.example.com/" + ex.getCode()));
        problem.setInstance(URI.create(request.getRequestURI()));
        problem.setProperty("code", ex.getCode());
        problem.setProperty("traceId", MDC.get("traceId"));
        return problem;
    }
}
```

Success responses use `{ data, meta }`:

```java
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiResponse<T>(T data, Object meta) {

    public static <T> ApiResponse<T> of(T data) {
        return new ApiResponse<>(data, null);
    }

    public static <T> ApiResponse<List<T>> page(Page<T> page) {
        return new ApiResponse<>(page.getContent(), new PageMeta(page.getNumber() + 1,
                page.getSize(), page.getTotalElements(), page.getTotalPages()));
    }
}
```

`BaseFilterRequest.toPageable()` converts the 1-based `page` to Spring's 0-based index and appends `id` to the sort so paging is deterministic. File exports return an `ExportFile(filename, contentType, bytes)` from the use case; the controller builds the download response.

> **In the source project:** success responses use `ApiResponseWrapper { success, status, message, data, page }` and errors use `ApiError { success, status, traceId, message, businessErrorCode, validationErrors }`; validation errors return 400, and paging is 0-based with `sortBy`/`sortDir` and `startDate`/`endDate`. The structure (one handler, per-feature enums, i18n keys) is the same; new code follows the REST guide format above.

## Tenancy

> **Standard vs this project:** new projects name the tenant column `tenant_id` (`tenantId` in code), see [Project Structure](../../architecture/project-structure.md). The reference project calls it `workspace_id` / `workspaceId`; the rules below are the same with either name.

- The tenant is resolved once per request by `TenantContext.currentWorkspaceId()`: from the token, or from `X-Workspace-Id` for roles allowed to switch, always checked against the token. It never comes from the URL or the request body.
- Every tenant-scoped entity has a `UUID workspaceId` column with an index that starts with `workspace_id`. Child rows that are always loaded through their parent (receipt items) inherit the parent's scope.
- Every repository method a use case calls takes the workspace: `findByIdAndWorkspaceId`, `existsByWorkspaceIdAndName`, `deleteByWorkspaceId`. A plain `findById` is used only inside a finder that checks the workspace.
- Every list Specification starts with `BaseSpecification.byWorkspaceId(...)`.
- A record in another workspace answers with the feature's own NOT_FOUND, so the response does not reveal that it exists.
- Jobs and listeners have no request, so they receive the `workspaceId` as data (from the event or the row), never from `TenantContext`.

## Enforcing the boundaries

The reference project has no automated boundary check. **Recommended:** an ArchUnit test that runs with the other tests in CI (`./mvnw -B verify`). Add the test dependency:

```xml
<dependency>
    <groupId>com.tngtech.archunit</groupId>
    <artifactId>archunit-junit5</artifactId>
    <version>1.4.0</version>
    <scope>test</scope>
</dependency>
```

```java
@AnalyzeClasses(packages = "com.example.app", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    private static final String DOMAIN = "com.example.app.domain.";
    private static final Set<String> PUBLIC_SURFACE = Set.of("finder", "model", "enums");

    @ArchTest
    static final ArchRule controllers_depend_only_on_use_cases = noClasses()
            .that().resideInAPackage("com.example.app.domain..controller..")
            .should().dependOnClassesThat()
            .resideInAnyPackage("..repository..", "..service..", "..finder..", "..entity..");

    @ArchTest
    static final ArchRule features_use_only_public_surface_of_other_features = classes()
            .that().resideInAPackage("com.example.app.domain..")
            .should(onlyUsePublicSurfaceOfOtherFeatures());

    @ArchTest
    static final ArchRule infra_knows_no_feature_internals = noClasses()
            .that().resideInAPackage("com.example.app.infra..")
            .and().resideOutsideOfPackages("com.example.app.infra.security..", "com.example.app.infra.seed..")
            .should().dependOnClassesThat(resideInAPackage("com.example.app.domain..")
                    .and(not(resideInAPackage("com.example.app.domain.shared.."))));

    private static ArchCondition<JavaClass> onlyUsePublicSurfaceOfOtherFeatures() {
        return new ArchCondition<>("only use finder/model/enums of other features") {
            @Override
            public void check(JavaClass origin, ConditionEvents events) {
                String from = feature(origin);
                for (Dependency dependency : origin.getDirectDependenciesFromSelf()) {
                    JavaClass target = dependency.getTargetClass();
                    String to = feature(target);
                    if (to == null || to.equals(from) || to.equals("shared")) continue;
                    if (!PUBLIC_SURFACE.contains(layer(target))) {
                        events.add(SimpleConditionEvent.violated(dependency, dependency.getDescription()));
                    }
                }
            }
        };
    }

    // "com.example.app.domain.area.usecase" -> feature "area", layer "usecase"
    // "com.example.app.domain.auth.user.finder" -> feature "auth.user", layer "finder"
    private static String feature(JavaClass c) {
        String[] parts = rest(c);
        if (parts == null) return null;
        return parts[0].equals("auth") && parts.length > 1 ? "auth." + parts[1] : parts[0];
    }

    private static String layer(JavaClass c) {
        String[] parts = rest(c);
        int index = parts[0].equals("auth") ? 2 : 1;
        return parts.length > index ? parts[index] : "";
    }

    private static String[] rest(JavaClass c) {
        String pkg = c.getPackageName();
        return pkg.startsWith(DOMAIN) ? pkg.substring(DOMAIN.length()).split("\\.") : null;
    }
}
```

Static imports used: `ArchRuleDefinition.classes/noClasses`, `JavaClass.Predicates.resideInAPackage`, `DescribedPredicate.not`. To adopt it in a codebase that already has violations, wrap the rule with `FreezingArchRule.freeze(...)`: existing violations are recorded in a store committed to the repository, new ones fail the build, and fixed ones drop out of the store. Test setup and CI steps are in [Backend Testing](../../testing/backend-testing.md).

## Adding a new feature

1. Create `domain/<feature>/` with the skeleton above; leave out optional folders you do not need.
2. Write the Flyway migration `V<n>__create_<table>.sql` with `workspace_id`, the unique constraints and an index starting with `workspace_id`. See [Persistence and Query Performance](../persistence-and-queries.md).
3. Entity extending `BaseEntity`, with `UUID id` and `UUID workspaceId`; references to other features as ids.
4. `XRepository extends BaseJpaRepository<X, UUID>` with workspace-scoped methods; `XSpecification extends BaseSpecification`.
5. `XExceptionType` with at least `X_NOT_FOUND`; add the keys to `messages.properties` and `messages_tr.properties`.
6. `XFinder.requireById` scoped to the workspace; add cross-feature methods only when another feature needs them, returning a DTO.
7. Request/response DTOs in `model/`, `XFilterRequest extends BaseFilterRequest`, `XMapper` with `toX`, `toXResponseDto`, `updateXFromRequest`.
8. One `<Verb><Entity>UseCase` per action, class-level `@Transactional` (`readOnly = true` for reads), one public `execute`.
9. `XController` injecting only use cases, `@PreAuthorize` on every method, returning `ApiResponse`.
10. Integration tests per use case (happy path, not found, other workspace returns 404, validation), and run `ArchitectureTest`.

## Naming conventions

| Thing | Pattern | Example |
| --- | --- | --- |
| Feature package | lowercase, singular, words joined | `area`, `workspacetable`, `customerorder` |
| Use case | `<Verb><Entity>UseCase`, method `execute` | `CreateAreaUseCase`, `GetAllAreasUseCase`, `AssignWaiterToAreaUseCase` |
| Finder | `<Entity>Finder`, method `requireById` | `AreaFinder.requireById(id)` |
| Controller | `<Entity>Controller`, path `/api/v1/<plural-kebab>` | `AreaController`, `/api/v1/workspace-tables` |
| Repository / Specification | `<Entity>Repository`, `<Entity>Specification` | `AreaRepository`, `AreaSpecification.hasNameLike` |
| Entity / table | singular class, plural snake_case table | `Area` / `areas`, `area_waiters` |
| DTOs | `<Entity>ResponseDto`, `Create<Entity>Request`, `Update<Entity>Request`, `<Entity>FilterRequest` | `AreaResponseDto`, `AreaFilterRequest` |
| Mapper methods | `to<Entity>`, `to<Entity>ResponseDto`, `update<Entity>FromRequest` | `toAreaResponseDto` |
| Error enum / code / key | `<Entity>ExceptionType`, `SCREAMING_SNAKE_CASE`, `error.<feature>.<snake_case>` | `AREA_NAME_EXISTS`, `error.area.name_exists` |
| Event / listener | past-tense record, `<Feature><Event>Listener` | `WorkspaceDeleted`, `AreaWorkspaceDeletedListener` |
| Scheduler | `<What>Scheduler` in `scheduler/` | `RefreshTokenCleanupScheduler`, `OfferExpiryScheduler` |
| Test | `<Class>Test` in the mirrored package | `CreateAreaUseCaseTest` |

## Drift to avoid

These are patterns found in the reference project, written as rules for new and refactored code.

- **Don't inject services into controllers.** Some controllers (users, roles, file upload) call services directly. Every endpoint calls one use case.
- **Don't inject another feature's repository or use case.** One delete use case injects more than a dozen repositories from other features to remove workspace data; other use cases call another feature's service. Use that feature's finder for reads and an outbox event for side effects.
- **Don't put non-use-case classes in `usecase/`.** Finders go to `finder/`, schedulers and sweepers to `scheduler/`, builders and helpers used by several use cases to `service/`. `usecase/` contains only `*UseCase` classes, each with one public `execute`.
- **Don't return `ResponseEntity` from a use case.** Export use cases return an `ExportFile`; HTTP stays in the controller.
- **Don't reference the tenant in three ways.** The project mixes `@ManyToOne Workspace`, a `UUID workspaceId` column, and scope inherited through another feature's entity (product → stock group → workspace). Use a `UUID workspaceId` column on every tenant-scoped root entity.
- **Don't map relations to another feature's entity.** `@ManyToMany Set<User>` on an area couples two features' tables; store ids instead.
- **Don't answer "other workspace" with a separate error code.** A distinct `CROSS_WORKSPACE` code tells the caller the id exists elsewhere; return the feature's NOT_FOUND.
- **Don't let infra import feature internals.** Realtime classes import a feature's DTO and key helpers, and security classes use repositories directly. Infra takes generic input; only the listed exceptions may use a feature's finder.
- **Don't use `ddl-auto: update`, in any profile.** The schema comes from Flyway migrations and Hibernate only validates (`ddl-auto: validate`). See [Persistence and Query Performance](../persistence-and-queries.md).
- **Don't commit `.env` files.** Only `*.env.example` with placeholder values is tracked; real values live in the deployment's secret store. See [Secrets and Configuration](../../security/secrets-and-configuration.md).
- **Don't ship from a pipeline that skips tests.** The build runs `./mvnw -B verify` (unit, integration and `ArchitectureTest`) before the image is built; the image build itself may then use `-DskipTests`. See [Configuration and Deployment](../configuration-and-deployment.md).
