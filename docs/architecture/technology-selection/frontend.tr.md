# Frontend Framework ve State

[🇬🇧 English](frontend.md) | 🇹🇷 Türkçe

Bu doküman, web frontend'inde hangi framework'ün kullanılacağını ve state'in nasıl yönetileceğini kapsar. Paneller ve uygulamalar (admin panelleri, dashboard'lar, iç araçlar, giriş sonrası SaaS ekranları) **React + Vite** ile single-page application olarak yazılır. SEO veya server-side rendering gerektiren herkese açık siteler (landing page'ler, tanıtım siteleri, bloglar, açık kataloglar) **Next.js** ile yazılır. State iki türe ayrılır: server state için **TanStack Query**, client state için **Zustand**. Redux kullanılmaz. Vue ve Angular varsayılan stack'in parçası değildir.

## Ölçeğe göre özet

| Ölçek | Seçim | Neden |
| --- | --- | --- |
| Küçük | React + Vite SPA; TanStack Query + Zustand | Statik build, nginx ile sunulur, çalıştırılacak Node sunucusu yok |
| Orta | Uygulama için React + Vite; sadece açık, SEO'ya dönük site için Next.js | Her parça gerçekten ihtiyaç duyduğu render modelini alır |
| Büyük | Aynı ayrım; farklı ekiplerin sahip olduğu birden fazla React + Vite uygulaması veya feature | Stack ölçekle değişmez; değişen yapı ve sahipliktir |

## Varsayılan seçim ve nedeni

- **Giriş gerektiren her şey için React + Vite.** Arama motorları panelleri indekslemez; SSR fayda getirmeden bir sunucu ve karmaşıklık ekler. Vite build'i her web sunucusunun veya CDN'in sunabileceği statik dosyalar üretir; backend sade bir API olarak kalır. Bkz. [React standartları](../../frontend/react/README.tr.md) ve [Docker ve nginx ile deploy](../../frontend/react/docker-nginx-deployment.tr.md).
- **Sayfanın bulunması ve ilk ziyarette hızlı açılması gerekiyorsa Next.js.** SSR, statik üretim ve sayfa bazlı metadata, crawler'lara ve sosyal önizlemelere gerçek HTML verir. Bedeli, işletilecek bir Node runtime'ıdır (ya da bunu sağlayan bir hosting platformu).
- **Server state için TanStack Query.** Sunucuda yaşayan veri (listeler, detaylar, session'daki kullanıcı) cache, yeniden çekme, invalidation, retry ve loading/error durumları ister. TanStack Query bunları bir kez çözer; sunucu verisini global bir store'a kopyalamak hepsini elle yeniden yazmak demektir. Bkz. [TanStack Query ile server state](../../frontend/react/server-state-tanstack-query.tr.md).
- **Client state için Zustand.** Server state ayrıldıktan sonra geriye kalan küçüktür: UI tercihleri, sidebar durumu, çok adımlı form taslağı, auth session'ı. Zustand bunu birkaç satırla ve boilerplate olmadan çözer. Bkz. [Zustand ile client state](../../frontend/react/client-state-zustand.tr.md).
- **Redux yok.** Server state TanStack Query'de olunca, geriye kalan client state Redux'ın action, reducer ve store kurulumunu haklı çıkarmaz.
- **Bütün ekip için tek stack.** React bilgisi SPA ile Next.js sitesi arasında aynen taşınır; geliştiriciler iki taraf arasında geçebilir.

## Seçenekler

### React + Vite (SPA)

- **Ne zaman:** uygulama giriş sonrası kullanılıyorsa, etkileşim ilk boyamadan önemliyse ya da SEO önemsizse.
- **Sinyaller:** admin paneli, dashboard, back-office aracı, iç uygulama, SaaS ürün ekranları, PWA (bkz. [Mobil](mobile.tr.md)).
- **Ödünleşimler:** ilk yüklemede içerik görünmeden önce JavaScript indirilir; dinamik içerik için SEO yoktur. Route bazlı lazy loading bundle'ı kontrol altında tutar.
- **İşletme maliyeti:** sadece statik dosyalar. Bir nginx container'ı veya CDN; ek sunucu süreci yok.

### Next.js

- **Ne zaman:** sayfalar herkese açıksa, arama motorlarında indekslenmesi, link önizlemesi olması ya da ilk ziyarette hızlı açılması gerekiyorsa.
- **Sinyaller:** landing page, tanıtım sitesi, blog, dokümantasyon portalı, açık ürün kataloğu, paylaşılabilir URL'li içerik.
- **Ödünleşimler:** daha fazla kavram (server ve client component'ler, cache katmanları, render modları); işletilecek bir sunucu runtime'ı; frontend ile hosting kararları arasında daha sıkı bağ.
- **İşletme maliyeti:** bir Node süreci (container) veya yönetilen bir platform. Tamamen statik siteler için static export mümkündür ve sunucuyu ortadan kaldırır.

### TanStack Query (server state)

- **Ne zaman:** her zaman, API'den çekilen her veri için.
- **Ödünleşimler:** ekip query key'leri ve invalidation'ı öğrenmelidir; karşılığında cache ve loading mantığı component'lerden kalkar.

### Zustand (client state)

- **Ne zaman:** state birden fazla component arasında paylaşılıyor ve sunucudan gelmiyorsa.
- **Ödünleşimler:** yapısı minimaldir; store'lar küçük tutulmalı ve konuya göre bölünmelidir, yoksa tek bir global çuvala dönüşür.

### Vue veya Angular (varsayılan değil)

- **Ne zaman:** sadece bir ekip veya müşteri zaten bunlardan birinde standartlaşmışsa ve proje o ortama uymak zorundaysa.
- **Ödünleşimler:** bu repodaki standartlar, component'ler ve deneyim React tabanlıdır ve aktarılamaz.

### Redux (kullanılmaz)

- Yeni projelerde seçilmez. Mevcut Redux kodu kademeli taşınır: önce sunucu verisi TanStack Query'ye, sonra kalan slice'lar Zustand'a.

## Örnek senaryolar

Bunlar kararları açıklayan örnek senaryolardır, gerçek projeler değildir.

- **Senaryo: iç stok takip paneli.** Küçük, iki geliştirici, personel giriş yaparak kullanır. **Seçim:** React + Vite, TanStack Query, filtreler ve UI tercihleri için Zustand, nginx ile sunum. **Neden:** SEO ihtiyacı yok, işletmesi en ucuz yol.
- **Senaryo: tanıtım sitesi olan B2B SaaS.** Orta, tek ekip. **Seçim:** açık site ve fiyat sayfaları için Next.js; giriş sonrası uygulama için React + Vite. **Neden:** açık site SEO ister, uygulama istemez ve statik build olarak kalır.
- **Senaryo: herkese açık e-ticaret kataloğu.** Orta, ürün sayfaları aramada çıkmalı. **Seçim:** ürün sayfaları için statik üretim veya SSR ile Next.js; sepet gibi client tarafı etkileşimler için TanStack Query. **Neden:** crawler'lar ve link önizlemeleri gerçek HTML ister.
- **Senaryo: birden fazla ekipli platform.** Büyük, ayrı admin, partner ve müşteri uygulamaları. **Seçim:** her alan için ayrı React + Vite uygulaması, ortak component kütüphanesi, açık site için Next.js. **Neden:** ekipler stack'i değiştirmeden bağımsız deploy eder.

## Bir sonraki seviyeye ne zaman geçilir

- **Next.js ekle:** açık bir sayfanın indekslenmesi veya önizlemeyle paylaşılması gerektiğinde ya da açık içerikte ilk ziyaret hızı bir iş metriği olduğunda. Giriş sonrası uygulama React + Vite'ta kalır; site Next.js kullanıyor diye panel Next.js'e taşınmaz.
- **Tek SPA'yı birden fazla uygulamaya böl:** ayrı ekipler release'lerde birbirini bekliyorsa ya da kullanıcı grupları (admin, partner, müşteri) çok az kod paylaşıyorsa. Micro-frontend düşünmeden önce component'ler ve API client'ları için ortak bir paketle başlanır.
- **State'i gözden geçir:** bir Zustand store'u büyüdüğünde veya API verisini kopyalamaya başladığında: sunucu verisini TanStack Query'ye geri taşı, store'ları konuya göre böl.

## Anti-pattern'ler

- Sadece "SEO'ya hazır olsun" diye admin panelini Next.js ile yazmak.
- API cevaplarını TanStack Query yerine Zustand'a (veya herhangi bir global store'a) kopyalamak.
- Yeni projede Redux kullanmak ya da TanStack Query ve Zustand'ın yanına Redux eklemek.
- Mevcut bir ekip veya müşteri standardı yokken yeni projede Vue veya Angular seçmek.
- `useEffect` içinde veri çekip loading ve error bayraklarını elle yönetmek.
- Her şeyi tutan tek dev bir Zustand store'u.
- İçeriği özel olan ve hiç crawl edilmeyen sayfaları server-side render etmek.
