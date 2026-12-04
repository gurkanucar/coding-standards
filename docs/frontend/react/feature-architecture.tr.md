# Feature Paket Mimarisi

[🇬🇧 English](feature-architecture.md) | 🇹🇷 Türkçe

Feature paketleri, her kavramı ayrı bir dosyaya bölmeden sahipliği açıkça göstermelidir. Tek bir liste sayfasından birden çok sayfaya ve modal akışına kadar büyüyebilen kompakt bir yapı kullanılır. Paketlerin TanStack Query'yi nasıl kullandığı [TanStack Query, API Erişimi ve Cache Key'leri](server-state-tanstack-query.tr.md) dokümanında anlatılır. Frontend feature'ları, konuştukları backend feature'larıyla aynı ismi taşır; bkz. [Proje Yapısı](../../architecture/project-structure.tr.md).

## Önerilen yapı

```text
src/features/posts/
├── api/
│   ├── index.ts
│   └── postsApi.ts
├── components/
│   ├── index.ts
│   └── QuickCreatePostModal.tsx
├── hooks/
│   ├── index.ts
│   ├── usePostsMutations.ts
│   └── usePostsQueries.ts
├── pages/
│   ├── index.ts
│   └── PostsListPage.tsx
├── services/
│   ├── index.ts
│   └── postsService.ts
├── types/
│   └── index.ts
└── index.ts
```

Sadece gerçek kod içeren klasörler oluşturulur. Örneğin sadece okuma yapan bir `products` feature'ında query vardır ama mutation yoktur; bu yüzden boş bir `useProductsMutations.ts` dosyası da yoktur.

## `pages`: route seviyesindeki ekranlar

`pages` altındaki dosyalar tam birer route hedefidir. Feature büyüdükçe şunları içerebilir:

```text
pages/
├── PostsListPage.tsx
├── PostDetailPage.tsx
└── PostCreatePage.tsx
```

Bir sayfa, feature hook'larını ve feature component'lerini bir araya getirir. Route parametrelerinin, sayfa seviyesindeki loading ve hata gösteriminin ve ekran layout'unun sahibidir. Sayfalar `src/router/LazyPages.tsx` üzerinden kaydedilir; böylece her route lazy loading ile yüklenir (bkz. [Route Lazy Loading](route-lazy-loading.tr.md)).

Bir modal, sadece form içerdiği için `pages` altına konmaz. Route değiştirmeden mevcut ekranın üstünde açılıyorsa o bir component'tir.

## `components`: feature'a ait UI

`components` altındaki dosyalar, gerçek bir feature'lar arası kullanım ortaya çıkmadıkça sadece feature içinde tekrar kullanılır. Tipik örnekler:

- hızlı oluşturma veya hızlı güncelleme modal'ları;
- filtre araç çubukları;
- feature'a özel tablolar ve kartlar;
- onay dialog'ları;
- oluşturma ve detay sayfalarının paylaştığı form bölümleri.

Referans örnek `QuickCreatePostModal`'dır. `PostsListPage`'ten açılır, `usePostsMutations` üzerinden gönderir, başarıdan sonra kapanır ve route'u değiştirmez.

Bir component, ancak birbiriyle ilgisiz birden çok feature aynı UI sözleşmesini kullandığında `src/components` altına taşınır. Benzer görünen component'ler otomatik olarak ortak component sayılmaz.

## `api`: HTTP sınırı

API modülü kolay okunur kalmalıdır. Şu işlerin sahibidir:

- doğru servis base URL'ini seçmek;
- endpoint yolları ve HTTP metotları;
- query string ve request body eşlemesi;
- iptal sinyallerini (cancellation signal) iletmek;
- ham cevabı ağ sınırında eşlemek veya doğrulamak.

```ts
export function createPostRequest(input: CreatePostRequest): Promise<PostDto> {
  return apiRequest<PostDto>('/posts', {
    body: input,
    method: 'POST',
  })
}
```

API fonksiyonları React'i, bildirimleri, modal state'ini, navigasyonu veya TanStack Query invalidation'ını bilmez.

## `hooks`: iki tutarlı dosya

Her key, option ve hook için ayrı dosya açılmaz. Okuma tarafı tek dosyada toplanır:

```text
hooks/usePostsQueries.ts
```

Bu dosya şunları içerir:

- `queryOptions` factory'leri;
- `usePostsQuery` gibi query hook'ları.

Yazma tarafı başka bir dosyada toplanır:

```text
hooks/usePostsMutations.ts
```

Bu dosya şunları içerir:

- mutation hook'ları;
- cache güncellemeleri ve invalidation kuralları.

Query key'leri, mutation key'leri ve ortak filtre varsayılanları, feature sözleşmeleriyle birlikte `types/index.ts` altında durur. Böylece kararlı cache kimlikleri, bir React hook modülü import edilmeden import edilebilir.

`hooks/index.ts`, public hook API'sini sayfalara ve component'lere açar. Barrel feature içinde kalır; bütün feature'ları import eden global bir barrel oluşturulmaz.

## `types`: sözleşmeler ve kararlı sabitler

Types paketi DTO'ları, request tiplerini, filtre tiplerini ve kararlı feature sabitlerini bir arada tutar. Tek ve kompakt bir dosyanın kolay taranması için görünür bölüm ayraçları kullanılır:

```ts
// ─── Query and mutation keys ───────────────────────────
export const POST_QUERY_KEYS = {
  all: ['posts'] as const,
  lists: () => [...POST_QUERY_KEYS.all, 'list'] as const,
  list: (params: PostFilterParams) => [...POST_QUERY_KEYS.lists(), params] as const,
  detail: (id: number) => [...POST_QUERY_KEYS.all, 'detail', id] as const,
}

export const POST_MUTATION_KEYS = {
  create: [...POST_QUERY_KEYS.all, 'create'] as const,
}

// ─── DTOs ──────────────────────────────────────────────
export interface PostDto {
  id: number
  title: string
  body: string
  userId: number
}

// ─── Request types ─────────────────────────────────────
export type CreatePostRequest = Omit<PostDto, 'id'>

// ─── Filter types ──────────────────────────────────────
export interface PostFilterParams {
  limit: number
}
```

Son ekler tutarlı kullanılır:

- `Dto`, API'nin döndüğü veriyi tanımlar;
- `Request`, bir API komutunun body'sini tanımlar;
- `Params`, query string, filtre veya pagination girdisini tanımlar.

Tamamen iç uygulama detayı olan sabitler, kullanıldıkları yerin yakınında kalabilir. Örneğin bir API modülünün backend'den seçmesini istediği cevap alanlarının listesi o modülün içinde (`productsApi.ts`) kalır; çağıranların buna ihtiyacı yoktur.

## Barrel export'ları

İçi dolu her feature klasörünün bir `index.ts` dosyası vardır ve feature kökü paketin public yüzeyini açar:

```ts
// src/features/posts/index.ts
export * from './api'
export * from './components'
export * from './hooks'
export * from './pages'
export * from './services'
export * from './types'
```

Feature içinde en yakın klasör barrel'ından import edilir, örneğin `@/features/posts/services`. Feature dışındaki kod `@/features/posts`'tan import edebilir. Feature'ın henüz sahip olmadığı yetenekler için boş klasör veya boş barrel oluşturulmaz. Path alias'ları [Proje Yapısı ve Path Alias'ları](project-structure-and-path-aliases.tr.md) dokümanında anlatılır.

## `services` klasörü olmalı mı?

Varsayılan olarak hayır. `services` klasörü, feature React'ten ve HTTP taşımasından bağımsız gerçek bir iş veya use-case mantığı kazandığında işe yarar. Şunlardan en az biri ortaya çıktığında eklenir:

- aynı iş kuralına bir sayfa, bir modal ve bir arka plan işlemi ihtiyaç duyuyorsa;
- tek bir kullanıcı aksiyonu birden çok API çağrısını koordine ediyorsa;
- bir hesaplama veya state geçişi odaklı unit test gerektiriyorsa;
- alan doğrulaması zorunlu alanlardan veya girdi biçimlendirmeden daha karmaşıksa;
- ham API verisinin birleştirilip bir iş sonucuna dönüştürülmesi gerekiyorsa.

Posts feature'ı somut bir örnektir:

```text
services/
├── index.ts
└── postsService.ts
```

Hızlı oluşturma formu, zorunlu alanlar için anında geri bildirim verir. Service ise bundan bağımsız olarak gönderilen string'leri trim'ler, sadece boşluktan oluşan içeriği reddeder, kullanıcı ID'sinin pozitif bir tam sayı olduğunu kontrol eder ve ancak bundan sonra API'yi çağırır:

```ts
export function preparePostForCreation(input: CreatePostRequest): CreatePostRequest {
  const title = input.title.trim()
  const body = input.body.trim()

  if (!title) {
    throw new PostValidationError('Post title cannot be empty.')
  }

  if (!body) {
    throw new PostValidationError('Post body cannot be empty.')
  }

  if (!Number.isInteger(input.userId) || input.userId <= 0) {
    throw new PostValidationError('User ID must be a positive integer.')
  }

  return { body, title, userId: input.userId }
}

export function createPost(input: CreatePostRequest): Promise<PostDto> {
  return createPostRequest(preparePostForCreation(input))
}
```

`usePostsMutations`, `createPostRequest`'i doğrudan çağırmak yerine bu service'i çağırır. Service'in React'e veya bir UI kütüphanesine (örneğin Ant Design) dependency'si yoktur; bu yüzden iş kuralları tam bir oluşturma sayfası, başka bir modal, bir import akışı veya odaklı unit testler tarafından da kullanılabilir.

Sınırlar şöyledir:

```text
page/component → hook → service/use case → api
```

Service framework'ten bağımsız kalmalıdır. Değerleri ve dependency'leri parametre olarak alır, bir değer veya promise döner; React hook'larını veya UI kütüphanesi component'lerini import etmez.

Sadece bir API çağrısını yeniden adlandırmak için `services` oluşturulmaz:

```ts
// Unnecessary pass-through abstraction
export const fetchPostsService = () => getPosts()
```

İş mantığı yoksa, feature API'sini query veya mutation hook'undan doğrudan çağırmak daha açıktır. Bu yüzden `products` gibi sadece okuma yapan bir feature'ın `services` klasörü yoktur.

## Doğrulama nereye ait

Farklı doğrulama türleri farklı sınırlarda yapılır:

| Doğrulama türü                 | Yer                                  | Örnek                                        |
| ------------------------------ | ------------------------------------ | -------------------------------------------- |
| Anında form geri bildirimi     | Sayfa veya feature component'i       | Zorunlu başlık, minimum girdi uzunluğu       |
| API cevap yapısı               | API sınırı veya feature şeması       | `products` alanının dizi olduğundan emin olmak |
| Tekrar kullanılabilir iş kuralı | Feature service'i                   | Yayınlanan bir post'un onaylı bir yazarı olmalı |
| Environment konfigürasyonu     | `src/config/env.ts`                  | Zorunlu API origin'i                         |

Environment doğrulaması [Environment Konfigürasyonu](environment-configuration.tr.md) dokümanında anlatılır. İstemci tarafındaki iş doğrulaması kullanıcı deneyimini iyileştirir, ama backend'deki authorization'ın veya doğrulamanın yerini tutmaz.

## Bağımlılık yönü

Bağımlılıklar içeriye, kararlı mantığa doğru akar:

```mermaid
flowchart TD
  R[router] --> P["feature page"]
  P --> C["feature component"]
  P --> H["feature hooks"]
  H --> S["feature service<br/>(sadece gerektiğinde)"]
  H --> A["feature API"]
  A --> X["ortak API client"]
```

- `lib` hiçbir feature'ı import etmez.
- Bir feature başka bir feature'ın private component'lerine erişmez.
- Feature'lar arası cache invalidation, diğer feature'ın export ettiği query key'lerini import edebilir.
- API modülleri sayfaları veya hook'ları import etmez.
- Service'ler React'i veya sunum (presentation) component'lerini import etmez.

## Ne zaman daha fazla bölünür

İki hook dosyası yaklaşımı varsayılandır, kesin bir sınır değildir. Bir dosya, ancak alanın kendisi birbirinden bağımsız birkaç alt alana sahip olduğu için gezinmesi zorlaştığında bölünür. Tek başına dosya uzunluğu, karışmış sorumluluklara göre daha zayıf bir gerekçedir.

Kompakt başlanır, sıkıntı ölçülür ve bölme teknik isimlere göre değil, iş kavramlarına göre yapılır.
