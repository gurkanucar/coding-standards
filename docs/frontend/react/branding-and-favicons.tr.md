# Ürün Markası ve Favicon'lar

[🇬🇧 English](branding-and-favicons.md) | 🇹🇷 Türkçe

Projeler, başlangıç şablonundaki framework kimliğini ürüne ait markayla değiştirir. React ve Vite gibi araçlar uygulamanın bir parçası olarak kalır; ama tarayıcı sekmesi, kurulum metadata'sı ve kullanıcıya görünen ürün metinleri bu araçlara ait değildir.

## Marka varlıkları

Kullanıcıya açık marka dosyaları `public/` altında durur; çünkü Vite bu klasörü dosya adlarını değiştirmeden production build'inin köküne kopyalar:

```text
public/
├── apple-touch-icon.png  # 180 × 180, Apple home-screen icon
├── favicon.ico           # 16, 32, and 48 px legacy browser fallback
├── favicon.svg           # Resolution-independent modern browser icon
├── icon-192.png          # Web app manifest icon
├── icon-512.png          # High-resolution web app manifest icon
└── site.webmanifest      # Install name, colors, and icon declarations
```

Logo küçük boyutlar için tasarlanır: sade bir siluet, sınırlı bir renk paleti ve kalın çizgiler, favicon boyutlarında tanınabilirliği korur. Ürün adının baş harflerinden oluşan kompakt bir monogram iyi sonuç verir.

## Tarayıcı metadata'sı

Sayfanın kullanıcıya görünen kimliği `index.html`'e aittir:

- Paket adı yerine açıklayıcı bir doküman başlığı.
- Ürün açıklaması ve uygulama adı.
- Uygulamanın çözümlenmiş açık veya koyu moduyla senkronize bir tarayıcı tema rengi.
- Open Graph ve X/Twitter başlık ve açıklama metadata'sı.
- ICO fallback'i olan bir SVG favicon.
- Apple touch icon ve web app manifest linkleri.

Vite, development ve build sırasında HTML içindeki `%VITE_APP_NAME%` değerini ortak `.env` dosyasından yerleştirir:

```html
<title>%VITE_APP_NAME% — Production-Ready Foundation</title>
```

React uygulaması aynı değişkeni tipli environment katmanı üzerinden okur (bkz. [Environment Konfigürasyonu](environment-configuration.tr.md)). Böylece tarayıcı başlığı, erişilebilir ana sayfa linkinin etiketi ve runtime'daki ürün adı tutarlı kalır. Theme provider da, sadece işletim sisteminin tercihini izlemek yerine, kullanıcı uygulamanın renk modunu değiştirdiğinde `theme-color` metadata'sını günceller.

## Neden birden fazla ikon formatı var?

- SVG küçüktür ve her sekme çözünürlüğünde keskin görünür.
- ICO, eski tarayıcılar ve araçlar için güvenilir bir fallback sağlar.
- 180 px PNG, Apple touch icon için alışılmış boyuttur.
- 192 px ve 512 px PNG'ler, yaygın kurulabilir web uygulaması gereksinimlerini karşılar.

Üretilen PNG ve ICO dosyaları repository'ye commit edilir; böylece başka bir geliştirici sadece projeyi kurmak veya build etmek için görsel araçlara ihtiyaç duymaz.

## Raster dosyalarını yeniden üretmek

Önce kaynak çizim olan `public/favicon.svg` düzenlenir, ardından SVG destekleyen bir tasarım veya görsel aracıyla eşleşen 512 px bir PNG üretilir. Daha küçük raster varyantları bu ana dosyadan ImageMagick veya benzer bir görsel hattıyla yeniden üretilebilir. Şeffaflık korunur, metadata temizlenir ve yüksek PNG sıkıştırması kullanılır.

Örnek:

```bash
magick public/icon-512.png -resize 192x192 -strip \
  -define png:compression-level=9 public/icon-192.png

magick public/icon-512.png -resize 180x180 -strip \
  -define png:compression-level=9 public/apple-touch-icon.png

magick public/icon-512.png \
  -define icon:auto-resize=48,32,16 public/favicon.ico
```

16 px sonuç her zaman gözle kontrol edilir. 512 px'te çekici görünen ince detaylar, tarayıcı sekmesinde çoğu zaman görsel gürültüye dönüşür.

## Web app manifest

`site.webmanifest`; uzun adı, kısa adı, açıklamayı, açılış yolunu, görüntüleme modunu, marka renklerini ve kurulum ikonlarını tanımlar. `public/` içindeki dosyalar Vite environment placeholder'ları için işlenmez; bu yüzden ürün adı değiştiğinde manifest'teki marka bilgileri doğrudan güncellenmelidir.

## Sosyal önizlemeler ve production URL'leri

Başlık ve açıklama metadata'sı deploy'dan önce tanımlanabilir. Canonical URL'ler, `og:url` ve sosyal önizleme görseli ancak production origin'i belli olduktan sonra eklenir. Sosyal crawler'lar genellikle mutlak bir HTTPS görsel URL'i ve bu amaçla hazırlanmış 1200 × 630 boyutunda bir PNG veya JPEG ile en iyi sonucu verir.

Sırf metadata tamam görünsün diye sahte bir domain commit edilmez.

## Yeniden markalama kontrol listesi

Bir projeyi gerçek bir şirket veya ürün için uyarlarken:

1. `.env` ve `.env.example` içindeki `VITE_APP_NAME` değiştirilir.
2. `package.json` içindeki ad ve açıklama güncellenir.
3. Favicon kaynağı değiştirilir ve raster varyantları yeniden üretilir.
4. Kısa adı ve renkleri dahil `site.webmanifest` güncellenir.
5. `index.html` ve `README.md` içindeki ürün açıklamaları değiştirilir.
6. Production domain'i oluştuktan sonra canonical ve sosyal önizleme URL'leri eklenir.
7. Proje build edilir; üretilen `dist/index.html` ve ikonlar kontrol edilir.
8. Tarayıcı sekmesi hem açık hem koyu işletim sistemi temasında test edilir.

## Başlangıç markasını kaldırmak

`src/assets` içindeki kullanılmayan React ve Vite logo dosyaları silinir. Başlangıç README'si, projeye özel kurulum, kalite komutları ve feature dokümantasyonu içeren bir README ile değiştirilir.

## Referanslar

- [Vite: HTML Env Replacement](https://vite.dev/guide/env-and-mode.html#html-constant-replacement)
- [Vite: The `public` Directory](https://vite.dev/guide/assets.html#the-public-directory)
- [MDN: Web App Manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest)
- [MDN: `theme-color`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/theme-color)
