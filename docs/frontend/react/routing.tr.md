# Routing

[🇬🇧 English](routing.md) | 🇹🇷 Türkçe

Projeler React Router'ı ve onun data-router API'sini (`createBrowserRouter` + `RouterProvider`) kullanır. Bu doküman route ağacının nasıl düzenleneceğini, layout route'larının uygulama kabuğunu nasıl paylaştığını ve yeni sayfa ekleme adımlarını tanımlar.

## Kurulum

```bash
pnpm add react-router@latest
```

Kurulan sürüm lockfile ile sabitlenir; CI'da değişken bir sürüm aralığına güvenilmez.

## Route yapısı

Router, React ağacının dışında, `src/router/router.tsx` gibi ayrı bir modülde oluşturulur; React Router'ın önerisi de budur. `RouterProvider`, `src/main.tsx` içinde mount edilir. Router'ın modül seviyesinde oluşturulması onu render'lar arasında sabit tutar ve testlerin aynı `routes` dizisini import etmesini sağlar.

Ağaç üç tür route'a ayrılır:

```text
/
├── /                 Standalone public page (e.g. landing page)
├── auth layout       Standalone routes sharing an auth layout
│   ├── /login
│   └── /register
├── app layout        Application shell (navigation, header, footer)
│   ├── /dashboard
│   └── /settings
└── *                 Standalone not-found page
```

- **Bağımsız sayfalar** (landing page, tanıtım sayfası) kendi route'una sahiptir ve uygulama kabuğundan ayrı durur.
- **Auth route'ları** (giriş, kayıt, tek kullanımlık kod doğrulama), `AuthPageLayout` gibi ortak bir layout paylaşan bağımsız route'lardır. Kartlar sayfa akışından bağımsız olarak ortalanır; uygulama navbar'ı veya footer'ı yoktur. Üst köşede sadece dil ve renk modu gibi genel kontroller kalır.
- **Uygulama route'ları**, ortak bir layout route'unun (örneğin `App.tsx`) çocuklarıdır. Layout, aktif alt route için `<Outlet />` render eder; navigasyon, header ve footer mount edilmiş olarak kalır.

Her route alt ağacının `errorElement` ile ayrı bir kurtarma ekranı vardır; böylece bir route hatası bütün uygulamayı boş ekrana düşürmez. Bkz. [Hata Yönetimi](error-handling.tr.md).

Her sayfa modülü React `lazy` ile ihtiyaç anında yüklenir. Route seviyesindeki bir `Suspense` sınırı, chunk yüklenirken ortalanmış bir spinner gösterir. Uygulama ve genişletme adımları için bkz. [Route Lazy Loading](route-lazy-loading.tr.md).

## Bulunamadı route'u

Bilinmeyen URL'ler, router ile çalışan bir ana sayfa butonu içeren bağımsız bir bulunamadı sayfası gösterir (örneğin status değeri `404` olan bir Ant Design `Result`). Catch-all `*` route'u uygulama layout'unun dışında durur; böylece olmayan bir sayfa sidebar'ı, header'ı veya footer'ı asla mount etmez.

## Navigasyon

Normal linkler için `Link`, component davranışıyla başlayan navigasyon için (form gönderimi veya dialog onayı sonrası) `useNavigate` kullanılır. Uygulama içi route'lar için düz `<a href>` kullanılmaz: dokümanı yeniden yükler ve client state'i kaybeder.

Testler, dışa aktarılan `routes` dizisiyle `createMemoryRouter` kullanır; bu, tarayıcı URL'ini değiştirmeden routing'i deterministik tutar.

## Sayfa ekleme

1. Sayfayı `src/pages` altında (veya sahibi olan feature'ın `pages` klasöründe) oluştur.
2. Modül seviyesinde bir lazy import tanımla ve sayfayı dışa aktarılan `routes` dizisine, doğru layout route'unun altına ekle.
3. Etiketini ve başlığını her locale dosyasına ekle. Bkz. [Uluslararasılaştırma](internationalization.tr.md).
4. Sayfa kullanıcıya açıksa layout component'ine karşılık gelen navigasyon öğesini ekle.
5. Route seviyesinde bir test ekle.

## Production sunucusu

Production'da web sunucusu, `/settings` gibi bilinmeyen uygulama yollarını `index.html`'e yönlendirmek (rewrite) zorundadır; aksi halde iç içe bir route'ta sayfa yenilendiğinde sunucu 404 döner. Bkz. [Docker ve Nginx ile Deploy](docker-nginx-deployment.tr.md).

## Kaynaklar

- [React Router: Data mode installation](https://reactrouter.com/start/data/installation)
- [React Router: RouterProvider](https://reactrouter.com/api/data-routers/RouterProvider)
- [React: lazy](https://react.dev/reference/react/lazy)
- [React: Suspense](https://react.dev/reference/react/Suspense)
