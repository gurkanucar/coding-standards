# Spring Boot Proje Yapısı

[🇬🇧 English](project-layout.md) | 🇹🇷 Türkçe

Bu doküman, [Proje Yapısı](../../architecture/project-structure.tr.md) dokümanındaki kuralların bir Spring Boot backend'inde nasıl göründüğünü gösterir. Kaynak, referans projedir: feature-first modüler monolit olarak düzenlenmiş, multi-tenant bir Spring Boot 3 / JPA / MapStruct uygulaması. Ortak doküman kuralların *ne* olduğunu söyler; bu doküman onları uygulayan paketleri, sınıfları ve annotation'ları gösterir. Referans projede bulunan sapmalar da kurala çevrilerek eklenmiştir. Genel katman yapısı [Kod Yapısı ve Katmanlar](../code-structure.tr.md) dokümanında anlatılır; frontend tarafındaki karşılığı [Feature Paket Mimarisi](../../frontend/react/feature-architecture.tr.md) dokümanıdır.

## Klasör yapısı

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

`finder/`, `model/event/`, `listener/`, `scheduler/` ve `infra/outbox/` önerilen yapıdır; referans proje finder'ları `usecase/` içinde tutar ve henüz bir outbox'ı yoktur ("Kaçınılacak sapmalar" bölümüne bakın).

## Feature içindeki her dosya ve klasörün rolü

| Klasör | Rolü | Bağımlı olabileceği yerler | Yapmaması gereken |
| --- | --- | --- | --- |
| `controller/` | HTTP ↔ DTO, `@PreAuthorize`, `@Valid`, sonucu `ApiResponse` ile sarar | kendi `usecase/`, `model/`, `infra.response` | Service, repository veya finder inject etmek; iş kuralı içermek |
| `usecase/` | Sınıf başına tek iş eylemi, tek public `execute`, sınıf seviyesinde `@Transactional` | kendi `repository/`, `finder/`, `service/`, `mapper/`; diğer feature'ların `finder/` ve `model/` paketleri | Başka feature'ın repository'sini veya use case'ini inject etmek; `ResponseEntity` döndürmek |
| `finder/` | `requireById` ve diğer aramalar; her zaman tenant'a göre kapsamlı, feature'ın NOT_FOUND hatasını fırlatır | kendi `repository/`, `mapper/` | İş kuralı içermek veya veri yazmak |
| `service/` | Aynı feature'ın birden çok use case'inin kullandığı mantık (opsiyonel) | kendi `repository/` | Controller'lar veya diğer feature'lar tarafından inject edilmek |
| `repository/` | Spring Data arayüzü + `specification/`; JPA sorgularına dokunan tek yer | `entity/`, `domain.shared` | İş kararı içermek |
| `entity/` | Bu feature'ın JPA entity'leri; tenant kolonu `workspaceId` | `domain.shared.entity`, kendi `enums/` | Başka feature'ın entity'sine `@ManyToOne`/`@ManyToMany` tutmak |
| `model/dto`, `model/request` | Response DTO'ları, Bean Validation'lı request DTO'ları | `enums/` | JPA annotation'ı içermek |
| `model/event` | Bu feature'ın publish ettiği event record'ları | hiçbir şey | Entity taşımak |
| `mapper/` | MapStruct: `toX`, `toXResponseDto`, `updateXFromRequest` | `entity/`, `model/` | Veri sorgulamak |
| `exception/` | `XExceptionType` enum'ı: i18n key'i, HTTP status, kod | `infra.exception.model` | Mesajları sabit metin olarak tutmak |
| `listener/` | Başka bir feature'ın event'ine tepki verir, sadece kendi verisini değiştirir | kendi `repository/`, diğer feature'ların `model/event` paketi | Başka feature'ın repository'sini çağırmak |
| `scheduler/` | `@Scheduled` giriş noktaları; işi bir use case'e devreder | kendi `usecase/` | İş mantığı içermek |

## İstek akışı

Aşağıdaki adımların tek resimde özeti:

```mermaid
flowchart LR
  C["İstemci"] --> J["JwtFilter + TenantContext"]
  J --> Ctl["AreaController<br/>@PreAuthorize, @Valid"]
  Ctl --> U["CreateAreaUseCase<br/>@Transactional"]
  U --> F["AreaFinder"]
  U --> R["AreaRepository"]
  F --> R
  R --> DB[("Veritabanı")]
  U -.->|"BusinessException"| H["GlobalExceptionHandler"]
  H -.->|"problem+json"| C
```

1. `JwtFilter` (infra.security) isteği doğrular; `TenantContext` geçerli workspace'i token'dan çözer (workspace değiştirmesine izin verilen roller için `X-Workspace-Id` header'ından, yine token'a göre doğrulanarak).
2. Controller rolü `@PreAuthorize` ile kontrol eder, request DTO'sunu doğrular, tam olarak bir use case çağırır ve sonucu sarar.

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

3. Transaction'ın ve iş kurallarının sahibi use case'tir. Yazma işlemleri `@Transactional`, okuma işlemleri `@Transactional(readOnly = true)` kullanır; ikisi de sınıfın üzerindedir.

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

4. ID ile yükleme her zaman finder üzerinden yapılır. Finder sorguyu geçerli workspace ile sınırlar; bu yüzden başka bir workspace'teki kayıt doğrudan "bulunamadı" olur.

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

5. Listeler bir `XFilterRequest extends BaseFilterRequest` ve **her zaman workspace filtresiyle başlayan** bir Specification zinciri kullanır. Diğer spec'ler boş filtre değerinde `null` döndürür ve böylece atlanır.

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

6. Mapping sadece MapStruct ile yapılır. Kısmi güncellemeler `null` alanları yok sayar; istemcinin set etmemesi gereken alanlar açıkça ignore edilir.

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

7. Yol üzerinde fırlatılan her `BusinessException`, tek `GlobalExceptionHandler` tarafından problem+json cevabına çevrilir ("Hatalar ve cevaplar" bölümüne bakın).

## Diğer feature'larla konuşmak

**Okumalar diğer feature'ın finder'ı üzerinden yapılır; asla repository'si veya use case'i üzerinden değil.** Diğer feature'lar için yazılmış bir finder metodu entity değil, `model/` içinden bir DTO döndürür (ya da hiçbir şey döndürmez). Böylece çağıran taraf lazy ilişkiler üzerinden başka bir feature'ın tablolarına uzanamaz.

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

**Feature'lar arası referanslar ID'dir.** Entity `@ManyToOne User` değil, `UUID waiterId` ya da ID'lerden oluşan bir ara tablo (`@ElementCollection Set<UUID> waiterIds`) tutar. Tek bir feature içindeki ilişkiler (fiş → fiş kalemleri) normal JPA ilişkisi olarak kalır.

**Feature'lar arası yan etkiler outbox'taki event'ler üzerinden gider.** Bir use case'in on iki farklı feature'dan satır silmesi yerine, sahibi olan feature aynı transaction içinde bir event yazar; her feature kendi verisini temizler. `infra/outbox` içindeki relay publish edilmemiş satırları okur ve `ApplicationEventPublisher` ile dağıtır; handler'lar idempotent'tir. Detaylar: [Asenkron İşler, Scheduler ve Mesajlaşma](../async-jobs-and-messaging.tr.md).

```mermaid
sequenceDiagram
  participant D as DeleteWorkspaceUseCase
  participant OB as outbox tablosu
  participant RL as infra/outbox relay
  participant L as AreaWorkspaceDeletedListener
  Note over D,OB: tek transaction
  D->>D: workspace.markDeleted()
  D->>OB: OutboxMessage(WorkspaceDeleted) kaydet
  RL->>OB: publish edilmemiş satırları oku
  RL->>L: WorkspaceDeleted'ı ApplicationEventPublisher ile dağıt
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

## Platform / infra: orada ne durur

| Paket | İçerik | Kural |
| --- | --- | --- |
| `infra/config` | Cache isimleri ve manager'ları, Redis, S3/storage, async executor'lar, scheduler havuzu, `MessageSource` + `MessageUtil`, OpenAPI, servlet filter'ları, aspect'ler | Saf konfigürasyon; hiçbir feature sınıfı import edilmez |
| `infra/security` | `JwtFilter`, `SecurityConfig`, `TenantContext`, token servisi, auth/me endpoint'leri | Listelenen tek istisna: `auth.user` ve `workspace` feature'larını finder'ları üzerinden kullanabilir |
| `infra/response` | `ApiResponse<T>` ve `PageMeta` | Her controller kullanır |
| `infra/exception` | `GlobalExceptionHandler`, `BusinessException`, `ExceptionType`, `ExceptionUtil`, `CommonExceptionType`, `TenantExceptionType` | Feature'lar kendi `XExceptionType`'ını ekler, asla handler eklemez |
| `infra/outbox` | `OutboxMessage`, `OutboxRepository`, ShedLock'lu relay | Önerilir; serileştirilmiş event'leri saklar, hiçbir feature tipini bilmez |
| `infra/integration` | Her dış servis için bir alt paket (client, config properties, DTO'lar) | Feature'lar bunları çağırır; client hiçbir zaman bir feature'ı geri çağırmaz |
| `infra/realtime` | WebSocket config, session registry'leri, Redis pub/sub publisher ve listener | Generic: bir topic ve payload alır; payload'ı feature oluşturur |
| `infra/excel` | `ExcelWorkbooks`, `ExcelCells`, `ExportFile`, import hata tipleri | Sadece yardımcılar; export/import use case'leri feature içinde durur |
| `infra/seed` | Dev ve demo veri seeder'ları | Listelenen diğer istisna; sadece `dev` profilinde çalışır |

Composition root, component scanning ile `Application.java` ve `infra/config` içindeki `@Configuration` sınıflarıdır; hiçbir feature başka bir feature'ı elle bağlamaz.

## Hatalar ve cevaplar

Her feature hatalarını tek bir enum'da tanımlar. i18n key'i isteğin `Accept-Language` header'ına göre çözülür (`messages.properties`, `messages_tr.properties`); böylece aynı kod yerelleştirilmiş bir mesajla döner.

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

Use case'ler `ExceptionUtil.of(AreaExceptionType.AREA_NAME_EXISTS, name)` ile fırlatır; bu çağrı bir `BusinessException(message, status, code)` oluşturur. Tek bir handler bunu [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)'nde tanımlanan RFC 9457 problem+json formatına çevirir:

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

Başarılı cevaplar `{ data, meta }` kullanır:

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

`BaseFilterRequest.toPageable()`, 1'den başlayan `page` değerini Spring'in 0'dan başlayan indeksine çevirir ve pagination'ın deterministik olması için sıralamanın sonuna `id` ekler. Dosya export'larında use case bir `ExportFile(filename, contentType, bytes)` döndürür; indirme cevabını controller oluşturur.

> **Kaynak projede:** başarılı cevaplar `ApiResponseWrapper { success, status, message, data, page }`, hatalar `ApiError { success, status, traceId, message, businessErrorCode, validationErrors }` kullanır; validation hataları 400 döner, pagination 0'dan başlar ve `sortBy`/`sortDir` ile `startDate`/`endDate` kullanır. Yapı (tek handler, feature başına enum, i18n key'leri) aynıdır; yeni kod yukarıdaki REST rehberi formatına uyar.

## Tenancy

> **Standart ve bu proje:** yeni projelerde tenant kolonunun adı `tenant_id`'dir (kodda `tenantId`), bkz. [Proje Yapısı](../../architecture/project-structure.tr.md). Referans proje bunu `workspace_id` / `workspaceId` olarak adlandırır; aşağıdaki kurallar iki adla da aynıdır.

- Tenant her istekte bir kez `TenantContext.currentWorkspaceId()` ile çözülür: token'dan ya da workspace değiştirmesine izin verilen roller için `X-Workspace-Id` header'ından; her durumda token'a göre doğrulanır. Asla URL'den veya request body'den gelmez.
- Tenant'a bağlı her entity'nin `UUID workspaceId` kolonu ve `workspace_id` ile başlayan bir index'i vardır. Her zaman ebeveyni üzerinden yüklenen alt satırlar (fiş kalemleri) ebeveynin kapsamını devralır.
- Use case'in çağırdığı her repository metodu workspace'i parametre olarak alır: `findByIdAndWorkspaceId`, `existsByWorkspaceIdAndName`, `deleteByWorkspaceId`. Düz `findById` sadece workspace'i kontrol eden bir finder içinde kullanılır.
- Her liste Specification'ı `BaseSpecification.byWorkspaceId(...)` ile başlar.
- Başka bir workspace'teki kayıt, feature'ın kendi NOT_FOUND hatasıyla cevaplanır; böylece cevap kaydın var olduğunu açığa çıkarmaz.
- Job'ların ve listener'ların bir isteği yoktur; bu yüzden `workspaceId` değerini `TenantContext`'ten değil, veri olarak (event'ten veya satırdan) alırlar.

## Sınırların zorlanması

Referans projede otomatik bir sınır kontrolü yoktur. **Önerilen:** CI'da diğer testlerle birlikte çalışan (`./mvnw -B verify`) bir ArchUnit testi. Test dependency'sini ekleyin:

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

Kullanılan static import'lar: `ArchRuleDefinition.classes/noClasses`, `JavaClass.Predicates.resideInAPackage`, `DescribedPredicate.not`. Zaten ihlal içeren bir kod tabanında kullanmaya başlamak için kuralı `FreezingArchRule.freeze(...)` ile sarın: mevcut ihlaller repository'ye commit edilen bir store'a kaydedilir, yeni ihlaller build'i kırar, düzeltilenler store'dan düşer. Test kurulumu ve CI adımları [Backend Testleri](../../testing/backend-testing.tr.md) dokümanındadır.

## Yeni bir feature eklemek

1. Yukarıdaki iskeletle `domain/<feature>/` paketini oluşturun; ihtiyacınız olmayan opsiyonel klasörleri eklemeyin.
2. `workspace_id`, unique constraint'ler ve `workspace_id` ile başlayan bir index içeren `V<n>__create_<table>.sql` Flyway migration'ını yazın. Bkz. [Persistence ve Sorgu Performansı](../persistence-and-queries.tr.md).
3. `BaseEntity`'den türeyen, `UUID id` ve `UUID workspaceId` alanlarına sahip entity; diğer feature'lara referanslar ID olarak.
4. Workspace'e göre kapsamlı metotlarla `XRepository extends BaseJpaRepository<X, UUID>`; `XSpecification extends BaseSpecification`.
5. En az `X_NOT_FOUND` içeren `XExceptionType`; key'leri `messages.properties` ve `messages_tr.properties` dosyalarına ekleyin.
6. Workspace'e göre kapsamlı `XFinder.requireById`; feature'lar arası metotları sadece başka bir feature ihtiyaç duyduğunda ve DTO döndürecek şekilde ekleyin.
7. `model/` içinde request/response DTO'ları, `XFilterRequest extends BaseFilterRequest`, `toX`, `toXResponseDto`, `updateXFromRequest` metotlarıyla `XMapper`.
8. Her eylem için bir `<Verb><Entity>UseCase`; sınıf seviyesinde `@Transactional` (okumalar için `readOnly = true`), tek public `execute`.
9. Sadece use case inject eden, her metodunda `@PreAuthorize` olan ve `ApiResponse` döndüren `XController`.
10. Her use case için integration testleri (mutlu yol, bulunamadı, başka workspace'in 404 dönmesi, validation) yazın ve `ArchitectureTest`'i çalıştırın.

## İsimlendirme kuralları

| Ne | Kalıp | Örnek |
| --- | --- | --- |
| Feature paketi | küçük harf, tekil, kelimeler bitişik | `area`, `workspacetable`, `customerorder` |
| Use case | `<Verb><Entity>UseCase`, metot `execute` | `CreateAreaUseCase`, `GetAllAreasUseCase`, `AssignWaiterToAreaUseCase` |
| Finder | `<Entity>Finder`, metot `requireById` | `AreaFinder.requireById(id)` |
| Controller | `<Entity>Controller`, yol `/api/v1/<plural-kebab>` | `AreaController`, `/api/v1/workspace-tables` |
| Repository / Specification | `<Entity>Repository`, `<Entity>Specification` | `AreaRepository`, `AreaSpecification.hasNameLike` |
| Entity / tablo | tekil sınıf, çoğul snake_case tablo | `Area` / `areas`, `area_waiters` |
| DTO'lar | `<Entity>ResponseDto`, `Create<Entity>Request`, `Update<Entity>Request`, `<Entity>FilterRequest` | `AreaResponseDto`, `AreaFilterRequest` |
| Mapper metotları | `to<Entity>`, `to<Entity>ResponseDto`, `update<Entity>FromRequest` | `toAreaResponseDto` |
| Hata enum'ı / kod / key | `<Entity>ExceptionType`, `SCREAMING_SNAKE_CASE`, `error.<feature>.<snake_case>` | `AREA_NAME_EXISTS`, `error.area.name_exists` |
| Event / listener | geçmiş zamanlı record, `<Feature><Event>Listener` | `WorkspaceDeleted`, `AreaWorkspaceDeletedListener` |
| Scheduler | `scheduler/` içinde `<What>Scheduler` | `RefreshTokenCleanupScheduler`, `OfferExpiryScheduler` |
| Test | aynı paket yapısında `<Class>Test` | `CreateAreaUseCaseTest` |

## Kaçınılacak sapmalar

Bunlar referans projede bulunan kalıplardır; yeni ve refactor edilen kod için kural olarak yazılmıştır.

- **Controller'lara service inject etmeyin.** Bazı controller'lar (kullanıcılar, roller, dosya yükleme) service'leri doğrudan çağırır. Her endpoint tek bir use case çağırır.
- **Başka bir feature'ın repository'sini veya use case'ini inject etmeyin.** Bir silme use case'i, workspace verisini kaldırmak için diğer feature'lardan on ikiden fazla repository inject eder; başka use case'ler de başka bir feature'ın service'ini çağırır. Okumalar için o feature'ın finder'ını, yan etkiler için bir outbox event'ini kullanın.
- **Use case olmayan sınıfları `usecase/` içine koymayın.** Finder'lar `finder/`, scheduler ve sweeper'lar `scheduler/`, birden çok use case'in kullandığı builder ve yardımcılar `service/` paketine gider. `usecase/` sadece `*UseCase` sınıflarını içerir ve her birinin tek public metodu `execute`'tur.
- **Use case'ten `ResponseEntity` döndürmeyin.** Export use case'leri bir `ExportFile` döndürür; HTTP controller'da kalır.
- **Tenant'a üç farklı şekilde referans vermeyin.** Proje `@ManyToOne Workspace`, `UUID workspaceId` kolonu ve başka bir feature'ın entity'si üzerinden devralınan kapsamı (ürün → stok grubu → workspace) karıştırır. Tenant'a bağlı her kök entity'de `UUID workspaceId` kolonu kullanın.
- **Başka bir feature'ın entity'sine ilişki map'lemeyin.** Bir alan (area) üzerindeki `@ManyToMany Set<User>` iki feature'ın tablolarını birbirine bağlar; bunun yerine ID'leri saklayın.
- **"Başka workspace" durumunu ayrı bir hata koduyla cevaplamayın.** Ayrı bir `CROSS_WORKSPACE` kodu, çağırana ID'nin başka bir yerde var olduğunu söyler; feature'ın NOT_FOUND hatasını döndürün.
- **infra'nın feature iç yapısını import etmesine izin vermeyin.** Realtime sınıfları bir feature'ın DTO'sunu ve key yardımcılarını import eder; security sınıfları repository'leri doğrudan kullanır. Infra generic girdi alır; sadece listelenen istisnalar bir feature'ın finder'ını kullanabilir.
- **Hiçbir profilde `ddl-auto: update` kullanmayın.** Şema Flyway migration'larından gelir, Hibernate sadece doğrular (`ddl-auto: validate`). Bkz. [Persistence ve Sorgu Performansı](../persistence-and-queries.tr.md).
- **`.env` dosyalarını commit etmeyin.** Sadece yer tutucu değerler içeren `*.env.example` takip edilir; gerçek değerler deployment'ın secret store'unda durur. Bkz. [Secret'lar ve Konfigürasyon](../../security/secrets-and-configuration.tr.md).
- **Testleri atlayan bir pipeline'dan yayına çıkmayın.** Build, image oluşturulmadan önce `./mvnw -B verify` (unit, integration ve `ArchitectureTest`) çalıştırır; image build'in kendisi bundan sonra `-DskipTests` kullanabilir. Bkz. [Konfigürasyon ve Deployment](../configuration-and-deployment.tr.md).
