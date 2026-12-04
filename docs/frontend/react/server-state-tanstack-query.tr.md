# TanStack Query, API Erişimi ve Cache Key'leri

[🇬🇧 English](server-state-tanstack-query.md) | 🇹🇷 Türkçe

Projeler, uzak sunucu state'i için TanStack Query v5 kullanır ve her API alanını feature tabanlı bir pakette tutar. Aşağıdaki örneklerde bir `posts` feature'ı (query, mutation ve invalidation) ve bir `products` feature'ı (ikinci bir API origin'i ve paginated cache kayıtları) kullanılır. Paket yapısının kendisi [Feature Paket Mimarisi](feature-architecture.tr.md) dokümanında anlatılır.

## Ne nereye ait

```text
src/
├── app/providers/
│   └── QueryProvider.tsx
├── lib/
│   ├── api/api-client.ts
│   └── query/query-client.ts
└── features/
    ├── posts/
    │   ├── api/{index.ts,postsApi.ts}
    │   ├── components/{index.ts,QuickCreatePostModal.tsx}
    │   ├── hooks/
    │   │   ├── index.ts
    │   │   ├── usePostsMutations.ts
    │   │   └── usePostsQueries.ts
    │   ├── pages/{index.ts,PostsListPage.tsx}
    │   ├── services/{index.ts,postsService.ts}
    │   ├── types/index.ts
    │   └── index.ts
    └── products/
        ├── api/{index.ts,productsApi.ts}
        ├── hooks/{index.ts,useProductsQueries.ts}
        ├── pages/{index.ts,ProductsListPage.tsx}
        ├── types/index.ts
        └── index.ts
```

- `lib/api`, bütün feature'ların ortak kullandığı taşıma (transport) işlerini üstlenir: base URL, query string, JSON body, cevabın ayrıştırılması ve HTTP hataları.
- `lib/query`, uygulama genelindeki TanStack Query varsayılanlarını tutar.
- `app/providers`, tek ve kararlı bir `QueryClient`'ı React'e bağlar.
- `features` altındaki her paket kendi alan sözleşmesinin, endpoint'lerinin, cache kimliklerinin, işlemlerinin ve UI'ının sahibidir.
- Bir feature ortak `lib` kodunu import edebilir. Ortak kod hiçbir feature'ı import etmez.

## Kurulum ve provider

Güncel paket pnpm ile kurulur:

```bash
pnpm add @tanstack/react-query
```

`QueryProvider`, uygulama köküne yakın bir yerde router'ı sarar. `QueryClient` render dışında oluşturulur; böylece yeniden render'lar cache'i silmez:

```tsx
<QueryProvider>
  <AppThemeProvider>
    <RouterProvider router={router} />
  </AppThemeProvider>
</QueryProvider>
```

Önerilen uygulama varsayılanları: bir dakikalık `staleTime`, başarısız query'ler için bir kez retry, mutation'lar için retry yok. Bunlar uygulama varsayılanlarıdır; alanı farklı davranış gerektiren bir query bunları kendi içinde ezebilir.

## Ortak API client'ı

Feature kodu `fetch` kurulumunu tekrar etmek yerine `apiRequest`'i çağırır:

```ts
return apiRequest<PostDto[]>('/posts', {
  query: { _limit: filters.limit },
  signal,
})
```

Client varsayılan olarak `env.apiBaseUrl`'i kullanır, feature'a özel bir `baseUrl` kabul eder, boş query parametrelerini atlar, JSON body'yi serialize eder ve başarısız HTTP cevaplarında `ApiError` fırlatır. Hata fırlatmak önemlidir, çünkü TanStack Query reddedilen (rejected) bir promise'i hata olarak görür. Query fonksiyonunun verdiği `AbortSignal` `fetch`'e aktarılır; böylece artık gereksiz olan istekler iptal edilebilir.

`VITE_API_BASE_URL` tarayıcıya açık bir konfigürasyondur, secret değildir (bkz. [Environment Konfigürasyonu](environment-configuration.tr.md)). Bir feature ikinci bir origin ile konuşuyorsa ona ayrı bir değişken verilir:

```dotenv
VITE_API_BASE_URL=https://api.example.com
VITE_CATALOG_API_BASE_URL=https://catalog.example.com
```

Backend değiştiğinde feature kodu değil, bu değerler değişir.

## Query key'leri feature sabitidir

`['posts']` gibi string dizileri component'lere dağıtılmaz. Her feature hiyerarşik bir key factory sunar:

```ts
export const POST_QUERY_KEYS = {
  all: ['posts'] as const,
  lists: () => [...POST_QUERY_KEYS.all, 'list'] as const,
  list: (filters: PostFilterParams) => [...POST_QUERY_KEYS.lists(), filters] as const,
  details: () => [...POST_QUERY_KEYS.all, 'detail'] as const,
  detail: (postId: number) => [...POST_QUERY_KEYS.details(), postId] as const,
}
```

Hiyerarşi, işe yarar invalidation kapsamları oluşturur:

```ts
// Every post query, including lists and details
await queryClient.invalidateQueries({ queryKey: POST_QUERY_KEYS.all })

// Every filtered post list, but no post details
await queryClient.invalidateQueries({ queryKey: POST_QUERY_KEYS.lists() })

// Only the list with these filters
await queryClient.invalidateQueries({
  queryKey: POST_QUERY_KEYS.list({ limit: 10 }),
  exact: true,
})

// Only one post detail
await queryClient.invalidateQueries({ queryKey: POST_QUERY_KEYS.detail(postId) })
```

Post verisini değiştiren her feature bu factory'yi import edebilir. Verinin şu anda hangi sayfalarda kullanıldığını bilmesi gerekmez.

## Tekrar kullanılabilir query options

`queryOptions`, key'i ve fonksiyonu uçtan uca tip çıkarımıyla birlikte tutar:

```ts
export function postsQueryOptions(filters: PostFilterParams) {
  return queryOptions({
    queryKey: POST_QUERY_KEYS.list(filters),
    queryFn: ({ signal }) => getPosts(filters, signal),
  })
}
```

Aynı options `useQuery`, route prefetch, testler veya doğrudan `QueryClient` işlemleri tarafından kullanılabilir:

```ts
const postsQuery = useQuery(postsQueryOptions({ limit: 10 }))

await queryClient.prefetchQuery(postsQueryOptions({ limit: 10 }))
```

İsteğin kullandığı her değişken query key'de yer almalıdır. İki farklı filtre yanlışlıkla aynı cache kaydını paylaşmamalıdır.

## Mutation kaynaklı invalidation

"Post oluşturmak, cache'teki bütün post listelerini bayat (stale) yapar" kuralının sahibi create mutation'ıdır:

```ts
export function useCreatePostMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: POST_MUTATION_KEYS.create,
    mutationFn: createPost,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: POST_QUERY_KEYS.lists() })
    },
  })
}
```

Bu, "bir yer başka bir yeri değiştirir" durumudur: mutation bir formda, modal'da veya başka bir route'ta çalışabilir; eşleşen key'i kullanan bütün aktif post listeleri otomatik olarak yenilenir. Alan genelindeki invalidation, buton handler'larına kopyalanmaz; mutation hook'una konur.

```mermaid
sequenceDiagram
    participant UI as Form, modal veya route
    participant M as useCreatePostMutation
    participant S as createPost
    participant QC as QueryClient
    participant L as Aktif post listeleri
    UI->>M: mutate(input)
    M->>S: mutationFn
    S-->>M: PostDto
    M->>QC: onSuccess: invalidateQueries(POST_QUERY_KEYS.lists())
    QC->>L: eşleşen her liste stale olur
    L->>QC: otomatik refetch edilir
```

Mutation güncellenmiş kaydın tamamını dönüyorsa, o kaydın detay cache'i doğrudan güncellenir ve sadece etkilenen listeler invalidate edilir:

```ts
queryClient.setQueryData(POST_QUERY_KEYS.detail(updated.id), updated)
await queryClient.invalidateQueries({ queryKey: POST_QUERY_KEYS.lists() })
```

## Mock ve simüle edilen backend'ler

Bazı açık mock API'ler `POST`, `PUT`, `PATCH` ve `DELETE` isteklerini kabul eder ama sadece simüle eder: cevap başarılı görünür, ancak sunucu değişikliği persist etmez. Böyle bir backend'e karşı create akışı, mutation ve cache invalidation bağlantısının çalıştığını kanıtlar; ama yeniden çekilen listede oluşturulan kayıt görünmez. Bu durum sonucu cache'e elle yazarak "düzeltilmez"; invalidation mantığı gerçek backend için doğru kalmalıdır.

## TanStack Query ile Zustand karşılaştırması

TanStack Query, sunucuya ait asenkron veri için kullanılır:

- API cevapları ve request state'i
- caching, deduplication, retry, refetch ve invalidation
- uzak kaynakları senkronize eden mutation'lar

[Zustand](client-state-zustand.tr.md), istemciye ait uygulama state'i için kullanılır:

- dil ve tema tercihleri
- route'lar arasında paylaşılan yerel iş akışı state'i
- sunucudan çekilmeyen değerler

Başarılı query sonuçları Zustand'a kopyalanmaz. Bu, iki ayrı doğruluk kaynağı oluşturur ve TanStack Query'nin cache yaşam döngüsünü devre dışı bırakır.

## Yeni bir API feature'ı eklemek

1. DTO'lar, istekler, filtreler ve key sabitleri için `src/features/<feature>/types/index.ts` oluşturulur.
2. Endpoint fonksiyonları `apiRequest` kullanılarak `api` altına eklenir.
3. Query key'leri, options ve okuma hook'ları `hooks/use<Feature>Queries.ts` içinde birlikte tutulur.
4. Mutation key'leri, mutation hook'ları ve invalidation kuralları `hooks/use<Feature>Mutations.ts` içinde tutulur.
5. Route seviyesindeki liste, detay ve oluşturma ekranları `pages` altına konur.
6. Feature'a ait modal'lar ve tekrar kullanılan UI `components` altına konur.
7. `services` klasörü sadece gerçekten framework'ten bağımsız iş mantığı varsa eklenir.
8. Loading, error, empty, success ve arka planda yenileme state'leri sayfada veya component'te ele alınır.
9. API client, hook ve kullanıcı akışı testleri eklenir.
10. Sayfa `LazyPages.tsx` üzerinden eklenir; böylece route kodu lazy loading ile yüklenmeye devam eder (bkz. [Route Lazy Loading](route-lazy-loading.tr.md)).

## Doğrulama

```bash
pnpm check
pnpm build
```

Testler `fetch`'i mock'lar; internet erişimine bağlı olmamalı ve hiçbir dış servisi değiştirmemelidir.

## Kaynaklar

- [TanStack Query installation](https://tanstack.com/query/latest/docs/framework/react/installation)
- [QueryClientProvider](https://tanstack.com/query/latest/docs/framework/react/reference/functions/QueryClientProvider)
- [Query options](https://tanstack.com/query/latest/docs/framework/react/guides/query-options)
- [Query keys](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys)
- [Query invalidation](https://tanstack.com/query/latest/docs/framework/react/guides/query-invalidation)
- [Query functions and cancellation signals](https://tanstack.com/query/latest/docs/framework/react/guides/query-functions)
