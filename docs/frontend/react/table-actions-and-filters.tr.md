# Tablo Aksiyonları ve Filtreler

[🇬🇧 English](table-actions-and-filters.md) | 🇹🇷 Türkçe

Liste ekranları aynı problemleri tekrar eder: kaç satır aksiyonu gösterilecek ve nerede, filtre seçenekleri nereden gelecek, filtre kontrolleri nasıl senkron kalacak ve her tuş vuruşunda istek atılması nasıl önlenecek. Bu rehber kuralları ve her birinin arkasındaki ödünleşimi anlatır. Örneklerde Ant Design `Table` ile bir `posts` tablosu kullanılır; kurallar her tablo kütüphanesi için geçerlidir.

| Karar                     | Kural                                                                          |
| ------------------------- | ------------------------------------------------------------------------------ |
| Satır aksiyonları         | İki veya üç aksiyon satıra sığar; fazlası taşma menüsüne gider                 |
| Filtre seçenekleri        | Değerlerin sahibi sunucuysa fetch edilir, küme kapalıysa sabit tutulur         |
| Filtreleme ve sıralama    | Pagination sunucu taraflıysa her zaman sunucu taraflı                          |
| Detay görünümleri         | Paylaşılabilir görünüm için route, hızlı görünüm için modal veya drawer        |

## Satır aksiyonları

Beş aksiyon bir tablo satırına sığmaz. Bu yüzden tek bir üç noktalı butonun arkasında toplanır ve kolon dar tutulur (örneğin 96 piksel):

```tsx
<Dropdown trigger={['click']} menu={{ items: actionItems(post) }}>
  <Button aria-label={messages.posts.actions} icon={<MoreOutlined aria-hidden="true" />} />
</Dropdown>
```

İki aksiyonlu bir tabloda aksiyonlar sığar ve satır içinde kalır: onları bir menüye saklamak yalnızca fazladan bir tıklama ekler.

Yıkıcı aksiyonlar önce onay ister. Tarayıcının `confirm` fonksiyonu yerine UI kütüphanesinin temalı dialog'u kullanılır (örneğin Ant Design `App.useApp()` içinden `modal.confirm`). Böylece dialog temalı ve çevrilmiş olur ve sayfayı bloklamaz.

### Sağ tık menüsü

Bir satıra sağ tıklamak, taşma butonuyla aynı aksiyonları açar. Her satırı bir dropdown ile sarmak yerine tek bir dropdown imlecin konumuna sabitlenir:

```tsx
onRow={(post) => ({
  onContextMenu: (event) => {
    event.preventDefault()
    setContextMenu({ post, x: event.clientX, y: event.clientY })
  },
})}
```

Diğer yol, her satırı `components.body.row` üzerinden kendi `Dropdown`'ı ile sarmaktır; bu, component kimliği her değiştiğinde tüm satırları yeniden oluşturur. Tek menüyü imlece sabitlemek bunu önler ve bir satırın neler yapabileceğini tek bir `actionItems(post)` tanımında tutar. Böylece buton ile menü birbirinden ayrışamaz.

Sabitlenen element'in ölçülebilir bir kutusu olmalıdır: sıfır boyutlu bir element konumlandırma koduna hizalanacak bir şey vermez ve menü ekranın dışına yerleşir.

### Show ve quick show

"Show" ve "Edit" bir route'a gider; böylece adres çubuğu kopyalanabilir, yer imine eklenebilir ve yenilenebilir. "Quick show" ve "Quick edit" listenin üzerinde bir modal ve bir drawer açar; böylece kullanıcı filtrelerini ve scroll konumunu korur. İkisi de aynı detay query'sini okur; hangisi önce açılırsa diğeri için cache'i ısıtır.

## Filtre seçenekleri nereden gelir

Seçenekler, değerlerin sahibine aittir:

```ts
// The server owns categories, so they are fetched and cached on their own key.
export function postCategoriesQueryOptions() {
  return queryOptions({
    queryFn: ({ signal }) => getPostCategories(signal),
    queryKey: POST_QUERY_KEYS.categories(),
    staleTime: 60 * 60 * 1000,
  })
}

// Authors are a closed set the client already knows, so they stay constants.
export const POST_AUTHOR_OPTIONS = [1, 2, 3, 4] as const
```

Seçenekler ekrandaki satırlardan türetilmez. Bu cazip üçüncü seçenek sunucu taraflı pagination'da yanlıştır: kullanıcıya yalnızca o an mevcut sayfada bulunan değerler sunulur.

## İki yer, tek state

Bir filtre iki yerde sunulabilir; örneğin bir kategori filtresi hem tablonun üstündeki panelde hem de kolon başlığında. İkisi de seçimin bir kopyasını tutmaz: ikisi de tek bir hook üzerinden (örneğin `usePostFilterParams`) aynı `categories` search parametresini okur ve yazar. Bu yüzden birbirinden ayrışamazlar:

```tsx
filters: (categoriesQuery.data ?? []).map((category: string) => ({ text: category, value: category })),
filteredValue: values.categories.length > 0 ? values.categories : null,
```

Başlıkta bir kategori seçmek panelde hemen bir tag olarak görünür; panelde temizlemek başlığı da temizler. Liste state'ini component state yerine URL'de tutmanın pratik gerekçesi budur: ikinci bir kontrol bedavaya gelir. Bkz. [Liste State'i için URL Search Parametreleri](url-search-params.tr.md).

Bir aralık, Ant Design'ın varsayılan olarak render ettiği checkbox listesine uymaz. Bu yüzden aralık kolonu iki sayı input'u içeren kendi `filterDropdown`'ını sağlar ve yine panelin yazdığı parametrelerin aynısını yazar.

## Her tuş vuruşu bir istek olmamalı

Doğrudan URL'e bağlı bir filtre kontrolü her tuş vuruşunda istek atar: sayısal bir filtreye `500` yazmak sunucudan önce `5`, sonra `50`, sonra `500` ister ve ilk iki cevabı çöpe atar. Bu yüzden yazılarak girilen her filtre ortak bir hook'tan geçer:

```ts
const minViews = useDebouncedFilter(values.minViews, (value) =>
  onChange({ minViews: value?.toString() }),
)
```

`useDebouncedFilter` yazılan değeri local tutar, böylece input hızlı tepki verir; yalnızca URL'i değiştiren commit'i geciktirir. Commit edilmiş değeri de izler; böylece kontrol, URL'i kontrolün dışından değiştiren geri tuşunu ve "Filtreleri temizle" aksiyonunu takip etmeye devam eder.

```mermaid
sequenceDiagram
    participant R as Okuyucu
    participant I as Yazılan filtre input'u
    participant D as useDebouncedFilter
    participant U as URL
    participant Q as TanStack Query
    participant S as Sunucu
    R->>I: 5, 50, 500 yazar
    I->>D: her tuş vuruşu
    D-->>I: local değer, input hızlı tepki verir
    Note over D: FILTER_DEBOUNCE_MS kadar bekler
    D->>U: tek commit: minViews=500
    U->>Q: yeni filtreler
    Q->>S: 500 için tek istek
    U-->>D: geri tuşu veya Filtreleri temizle commit edilmiş değeri değiştirir
```

Ayrık filtreler (bir select, bir tarih aralığı) hemen commit edilir, çünkü beklenecek yarım yazılmış bir state yoktur. Gecikme bir kez tanımlanır (örneğin `FILTER_DEBOUNCE_MS`); böylece uygulamadaki her yazılan filtre aynı süre bekler.

## StrictMode mutation'ları çoğaltmaz

Query'ler effect'lerden çalışır ve StrictMode development'ta effect'leri bilerek iki kez çalıştırır. Mutation'lar event handler'lardan çalışır ve StrictMode bunları çoğaltmaz; bu yüzden create veya delete bir kez gönderilir. Bu kural güvene bırakılmaz, bir testle korunur:

```ts
expect(requests.filter((entry) => entry === 'POST /posts')).toHaveLength(1)
```

## Bazı istekler neden cancelled görünür

Network panelinde `(cancelled)` olarak işaretlenen ve hemen ardından başarılı olan aynı isteğin geldiği durumlar beklenen davranıştır, bug değildir. Her query, TanStack Query'nin sağladığı `AbortSignal`'i iletir:

```ts
queryFn: ({ signal }) => getPosts(filters, signal),
```

Böylece artık gerekmeyen bir istek bitmeye bırakılıp sonucu atılmak yerine gerçekten iptal edilir. Bunu iki şey tetikler:

- **Development'ta React StrictMode.** Idempotent olmayan effect'leri ortaya çıkarmak için her component'i mount, unmount ve yeniden mount eder. İlk mount'un isteği iptal edilir ve ikinci mount yeniden fetch eder. Production build'inde bu olmaz.
- **Bir istek sürerken filtrenin değişmesi.** Geçersiz kalan istek iptal edilir; doğru sonuç da budur, çünkü cevabı kullanıcının çoktan geride bıraktığı bir filtreye aittir.

Yazılan filtreleri debounce etmek ikinci türün çoğunu ortadan kaldırır. Bkz. [TanStack Query ile Server State](server-state-tanstack-query.tr.md).

## Kolonları gizlemek

Kolon görünürlüğü paylaşılabilir liste state'i değil, kişisel bir tercihtir. Bu yüzden URL'e değil, persist edilen store'a yazılır:

```ts
const { hiddenKeys, resetColumns, toggleColumn, visibleColumns } = useColumnVisibility<PostDto>(
  'posts',
  ['id'],
)
```

Kayıtlı bir girdisi olmayan tablo, sayfasının verdiği varsayılanlara döner; bir ID kolonu bu şekilde gizli gelir ama bir tık uzakta kalır. Kullanıcı herhangi bir şeyi değiştirdiğinde tercihi tablo bazında saklanır ve sayfa yenilense de korunur. Bkz. [Zustand ile Client State](client-state-zustand.tr.md).

Bu, state'in üçe bölünmesini tamamlar:

| State                                  | Yeri                 |
| -------------------------------------- | -------------------- |
| Listenin ne gösterdiği                 | URL                  |
| Kullanıcının onu nasıl görmeyi seçtiği | Persist edilen store |
| Sayfayla birlikte kaybolan             | `useState`           |

## Filtre tipleri

Bir filtre paneli çoğu liste ekranının ihtiyaç duyduğu dört biçimi kapsamalıdır:

- başlık gibi bir metin alanında aranan serbest metin;
- seçenekleri API'den gelen çoklu seçim;
- seçenekleri sabit olan çoklu seçim;
- sayısal ve tarih aralıkları.

Sunucu (veya onun yerine geçen bir mock handler) bunları gerçek bir liste endpoint'inin kullandığı sırayla uygular: önce daralt, sonra sırala, sonra limitle.

## Desteklenmeyen filtreleri feature flag arkasına al

Bazı backend'ler panelin sunduğu filtrelerin yalnızca bir kısmını destekler ve gerisini sessizce yok sayar; örneğin bir `minPrice`/`maxPrice` çifti filtrelenmeden dönebilir. Çalışıyor gibi görünen ama çalışmayan kontroller yayınlanmaz. Zengin panel yalnızca environment onu destekleyen bir backend sağladığında render edilir:

```tsx
const filteringEnabled = FEATURE_FLAGS.mockPostsApi
```

Feature flag tam olarak bunun içindir: aynı kod her yere gider, hangi yeteneğin açık olacağına environment karar verir. Panelin dayandığı alanlar (örneğin `category`, `views`, `publishedAt`) aynı nedenle DTO'da isteğe bağlıdır, çünkü her backend bunları dönmez. Bkz. [Environment Konfigürasyonu](environment-configuration.tr.md).

## Referans

- [Ant Design `Table`](https://ant.design/components/table)
