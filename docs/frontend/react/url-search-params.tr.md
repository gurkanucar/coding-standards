# Liste State'i için URL Search Parametreleri

[🇬🇧 English](url-search-params.md) | 🇹🇷 Türkçe

Liste sayfaları sunucu taraflı liste state'ini (arama, filtreler, sıralama, sayfa, sayfa boyutu) URL'de tutar. Değerleri navigasyondan veya paylaşımdan sonra korunmak zorunda olmayan diğer sayfalar local state kullanabilir.

## Sonuç

```text
/products?category=laptops&sort=price&order=desc&page=2&size=20
/posts?categories=tables,routing&minViews=1000&from=2026-03-01&sort=views&order=desc
```

Her URL ekrandaki liste state'ini eksiksiz tanımlar:

- `q` ve `category` gibi filtre parametreleri doğrudan API isteğine aktarılır (arama ve kategori için ayrı endpoint sunan API'lerde endpoint'i de bunlar seçer);
- `page` ve `size` birlikte offset'i (`skip`) üretir; böylece offset her zaman gösterilen sayfayla eşleşir;
- `sort` ve `order` sıralama istek parametrelerine dönüşür (örneğin `sortBy` ve `order`);
- her değer TanStack Query cache key'inin parçasıdır.

Bu sayede sayfayı yenilemek, URL'i başka bir sekmede açmak veya tarayıcının geri/ileri tuşlarını kullanmak aynı liste state'ini geri getirir.

## Sıralama ve filtreleme tablo state'i değil, istektir

Ant Design `Table` gibi tablo component'leri satırları kendi başına sıralayıp filtreleyebilir; ancak sunucu taraflı pagination'da bu yalnızca bellekteki mevcut sayfayı yeniden sıralar. Bu yüzden pagination yapan bir API'ye bağlı tablolar değişikliği kendisi uygulamaz, dışarı iletir:

```ts
const updateSort: TableProps<PostDto>['onChange'] = (_pagination, _tableFilters, sorter) => {
  const activeSorter = Array.isArray(sorter) ? sorter[0] : sorter
  const sortedField = activeSorter?.order ? String(activeSorter.columnKey) : null

  updateFilters(
    sortedField && isPostSortField(sortedField)
      ? { sort: sortedField, order: activeSorter?.order === 'descend' ? 'desc' : 'asc' }
      : { sort: undefined, order: undefined },
  )
}
```

Kolonun `sortOrder` değeri de URL'den okunur. Böylece başlıktaki ok ile gerçekten gönderilen istek hiçbir zaman çelişmez.

## Filtrelenmiş listeye geri dönmek

Bir satırdan açılan detay sayfası, listenin query string'ini navigasyon state'inde taşır. Böylece geri tuşu kullanıcıyı birinci sayfaya atmak yerine filtrelenmiş sayfayı geri getirir:

```tsx
<Link to={`/products/${product.id}`} state={{ listSearch: searchParams.toString() }}>
```

## Tek doğru kaynak URL'dir

Liste sayfaları değerleri React Router'ın `useSearchParams` hook'u ile okur. `useState` içinde ikinci bir `page` state'i tutulmaz:

```mermaid
flowchart LR
    C["Arama, filtre, sıralama veya sayfa kontrolü"] -->|"setSearchParams"| U["URL search params"]
    U -->|"useSearchParams"| F["API filtre nesnesi<br/>limit, skip, filtreler, sort"]
    F --> K["PRODUCT_QUERY_KEYS.list(filters)"]
    K --> R["API isteği"]
    U -.->|"geri okunur"| C
```

```ts
const [searchParams, setSearchParams] = useSearchParams()
const pageParam = Number(searchParams.get('page'))
const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1
const search = searchParams.get('q')?.trim() ?? ''
```

Bir filtreyi güncellemek yeni bir `URLSearchParams` instance'ı oluşturur ve pagination'ı sıfırlar:

```ts
const nextParams = new URLSearchParams(searchParams)
nextParams.set('q', nextSearch)
nextParams.delete('page')
setSearchParams(nextParams)
```

URL'e yazma kuralları:

- Birinci sayfa varsayılan olduğu için URL'e yazılmaz; varsayılan sayfa boyutu da yazılmaz.
- Boş arama metni `?q=` bırakmak yerine `q` parametresini siler.
- Sayfa boyutu değişince birinci sayfaya dönülür. Boyut değişince aynı sayfa numarası farklı bir offset'i gösterir ve kullanıcıyı alakasız bir yere götürür.

## Cache kimliği

API filtre nesnesi `limit`, `skip` ve tüm isteğe bağlı filtre ve sıralama değerlerini içerir. Liste query key'i (örneğin `PRODUCT_QUERY_KEYS.list(filters)`) nesnenin tamamını içerir. Böylece birbirinden bağımsız aramalar, kategoriler, sıralamalar ve sayfalar hiçbir zaman aynı cache kaydını paylaşmaz. Bkz. [TanStack Query ile Server State](server-state-tanstack-query.tr.md).

URL'in kontrol ettiği değerler Zustand'a kopyalanmaz. URL; persistence'ı, paylaşımı ve navigasyon geçmişini zaten sağlar. Zustand; dil ve tema gibi route'u değiştirmemesi gereken uygulama tercihleri için uygun kalır. Bkz. [Zustand ile Client State](client-state-zustand.tr.md).

## URL state'i ne zaman kullanılmaz

URL search parametreleri, kullanıcının yer imine ekleyebileceği, paylaşabileceği, yenileyebileceği veya geri dönebileceği değerler için kullanılır. Açık bir dropdown, üzerine gelinen bir satır veya modal'da yarım kalmış bir alan gibi geçici sunum state'i local tutulur.

Bir sayfada birkaç parametreden fazlası olduğunda desen bir hook'a çıkarılır (örneğin `usePostFilterParams`): her filtreyi URL'den okur, tek bir `updateFilters` patch fonksiyonu sunar ve `useState` içinde yansıtılmış bir kopya tutmaz.

## Referans

- [React Router `useSearchParams`](https://reactrouter.com/api/hooks/useSearchParams)
