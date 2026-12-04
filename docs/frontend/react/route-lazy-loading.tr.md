# Route Lazy Loading ve Suspense

[🇬🇧 English](route-lazy-loading.md) | 🇹🇷 Türkçe

Uygulamalar route tanımlarını hafif tutar ve her sayfanın kodunu sadece o route ilk kez render edildiğinde indirir. Bu davranışı React `lazy`, dinamik `import()` ve route seviyesindeki `Suspense` sınırları sağlar; [Routing](routing.tr.md) dokümanında anlatılan React Router data-router mimarisi değişmez.

## Sayfalar neden bölünür

Statik bir sayfa import'u, o sayfayı ve dependency'lerini uygulamanın ilk yüklenen modül grafiğine koyar. Dashboard'lar, grafikler, formlar ve component katalogları büyüdükçe bu pahalı hale gelir. Dinamik import, Vite'a bir code-splitting sınırı verir; böylece production build'i, tarayıcının ihtiyaç anında isteyebileceği ayrı sayfa chunk'ları üretir.

Ortak kabuğun, aktif sayfanın ve loading state'inin görevleri farklıdır:

```mermaid
flowchart LR
  RP[RouterProvider] --> S1["bağımsız route Suspense"]
  S1 --> L1["tam sayfa spinner"] --> P1["landing veya auth sayfası"]
  RP --> S2["app layout Suspense"]
  S2 --> L2["tam sayfa spinner"] --> P2["App + kalıcı shell"]
  S2 --> S3["child route Suspense"]
  S3 --> L3["içerik spinner'ı"] --> P3["dashboard / settings / ... / 404"]
```

Her uygulama alt route'u etrafında ikinci bir sınır tutulması, yeni seçilen sayfanın chunk'ı yüklenirken sidebar'ın, header'ın ve footer'ın mount edilmiş olarak kalmasını sağlar.

```mermaid
sequenceDiagram
    participant U as Okuyucu
    participant R as React Router
    participant S as RouteSuspense
    participant C as Sayfa chunk'ı
    U->>R: /settings'i ilk kez açar
    R->>S: SettingsPage render edilir (lazy)
    S->>C: dinamik import()
    S-->>U: içerik alanında RouteLoading, kabuk mount edilmiş kalır
    alt chunk yüklendi
        C-->>S: SettingsPage modülü
        S-->>U: SettingsPage
    else import reddedildi
        C-->>S: hata
        S-->>U: en yakın error boundary (errorElement)
    end
```

## Lazy sayfa tanımlama

Lazy component'ler modül seviyesinde tanımlanır. Bir component'in içinde oluşturulmazlar; aksi halde her render'da yeni bir component tipi oluşur ve state sıfırlanabilir.

Sayfalar named export kullanır; bu yüzden dinamik modül, `lazy`'nin beklediği default yapıya uyarlanır:

```tsx
import { lazy } from 'react'

const SettingsPage = lazy(async () => ({
  default: (await import('@/pages/SettingsPage')).SettingsPage,
}))
```

Feature barrel'ı değil, somut sayfa modülü import edilir:

```tsx
const PostDetailPage = lazy(async () => ({
  default: (await import('@/features/posts/pages/PostDetailPage')).PostDetailPage,
}))
```

`@/features/posts/pages` import edilirse barrel, yeniden dışa aktardığı her sayfayı yükler. Her çağrı `lazy` kullansa bile liste, detay ve düzenleme route'ları aynı chunk'ta birleşir. Barrel'lar bir feature'ın API'sini normal consumer'lara açmak için hâlâ faydalıdır (bkz. [Feature Mimarisi](feature-architecture.tr.md)); ama route sınırları her zaman en uçtaki sayfa dosyasını göstermelidir.

Sayfa default export kullanıyorsa kısa yazım yeterlidir:

```tsx
const AppLayout = lazy(() => import('@/App'))
```

## Suspense sınırını ekleme

Ortak bir `RouteSuspense` component'i, her lazy elemanı tutarlı bir yükleme deneyimiyle sarar:

```tsx
export function RouteSuspense({ children, fullPage = false }: RouteSuspenseProps) {
  return <Suspense fallback={<RouteLoading fullPage={fullPage} />}>{children}</Suspense>
}
```

Bağımsız route'lar tam sayfa varyantını kullanır:

```tsx
{
  path: '/login',
  element: (
    <RouteSuspense fullPage>
      <LoginPage />
    </RouteSuspense>
  ),
}
```

Uygulama alt route'ları içerik alanı varyantını kullanır:

```tsx
{
  path: 'settings',
  element: (
    <RouteSuspense>
      <SettingsPage />
    </RouteSuspense>
  ),
}
```

`RouteLoading`, UI kütüphanesinin spinner'ını (örneğin Ant Design `Spin`) kullanır, durum metnini aktif locale'den okur, yardımcı teknolojiler için bir live-region durumuna sahiptir ve uygulama layout CSS'i ile ortalanır. Yapay bir gecikme içermez: hızlı bir bağlantıda fallback sadece çok kısa görünebilir veya hiç fark edilmeyebilir.

## Suspense neyi kapsar

Bu yapı, React lazy component kodunu beklerken devreye girer. Bir effect'te veya click handler'da başlatılan rastgele istekleri otomatik olarak takip etmez. Veri yükleme için Suspense destekli bir veri kaynağı ya da o isteğe uygun açık bir loading state gerekir (bkz. [TanStack Query ile Server State](server-state-tanstack-query.tr.md)).

Reddedilen dinamik import'lar en yakın error boundary'ye iletilir. Bu yüzden route ağacı, Suspense loading state'lerinin yanında `errorElement` kurtarma ekranlarını da tutar. Bkz. [Hata Yönetimi](error-handling.tr.md).

## Lazy route'ları test etme

Dinamik import'lar asenkron çözüldüğü için route testleri React Testing Library'nin asenkron sorgularını kullanır:

```tsx
expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
```

İlk render'dan veya navigasyondan sonraki ilk doğrulama için `findBy...` kullanılır. Sayfa göründükten sonra, sayfada zaten bulunan elemanlar için senkron `getBy...` sorguları uygundur.

## Yeni bir lazy route ekleme

1. Sayfayı `src/pages` altında (veya sahibi olan feature'ın `pages` klasöründe) oluştur.
2. Modül seviyesindeki `lazy` tanımını `src/router/LazyPages.tsx` gibi tek bir modüle ekle ve somut sayfa dosyasını import et.
3. Route'u ekle ve elemanını `RouteSuspense` ile sar.
4. Bağımsız sayfalar için `fullPage: true`, uygulama alt route'ları için varsayılanı seç.
5. Route kullanıcıya açıksa navigasyonu ve her locale girdisini ekle.
6. İlk sorgusu asenkron olan bir route testi ekle.
7. `pnpm check` ve `pnpm build` çalıştır.
8. Vite'ın ayrı bir sayfa chunk'ı ürettiğini ve tarayıcının bunu istediğini `dist/assets` klasöründen veya tarayıcının Network panelinden doğrula.

## Kaynaklar

- [React: lazy](https://react.dev/reference/react/lazy)
- [React: Suspense](https://react.dev/reference/react/Suspense)
- [React Router: createBrowserRouter](https://api.reactrouter.com/v8/functions/react-router.createBrowserRouter.html)
- [Vite: Dynamic import](https://vite.dev/guide/features.html#dynamic-import)
