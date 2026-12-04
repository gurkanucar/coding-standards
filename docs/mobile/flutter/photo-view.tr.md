# photo_view ile Yakınlaştırılabilir Görseller

[🇬🇧 English](photo-view.md) | 🇹🇷 Türkçe

Uygulamalar; iki parmakla/çift dokunuşla yakınlaştırma, kaydırma, döndürme ve kaydırılabilir galeriler için
[`photo_view`](https://pub.dev/packages/photo_view) **0.15.0** kullanır. Saf Flutter'dır, tüm platformlarda çalışır.

> 0.15.0 **Nisan 2024** tarihlidir ve hâlâ `package:flutter/material.dart` import eder. `material_ui`'a geçmiş
> uygulamalarda (bkz. [go_router ile Navigasyon](go-router.tr.md#material_ui-geçişi)) Material ata widget'ına
> ihtiyaç duymadığı için çalışır, ama kendi `loadingBuilder`'ınızı verin (varsayılan spinner eski Material
> spinner'ıdır). İleride bir Flutter sürümü bunu bozarsa alternatifler: `InteractiveViewer` (yerleşik) veya
> `extended_image`.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add photo_view
```

### 2. Tek görsel
```dart
import 'package:photo_view/photo_view.dart';

PhotoView(
  imageProvider: const AssetImage('assets/icon/icon.png'),   // NetworkImage, FileImage, MemoryImage...
  minScale: PhotoViewComputedScale.contained,
  maxScale: PhotoViewComputedScale.covered * 4,
  initialScale: PhotoViewComputedScale.contained,
  heroAttributes: const PhotoViewHeroAttributes(tag: 'avatar'),
  backgroundDecoration: const BoxDecoration(color: Colors.black),
  loadingBuilder: (context, event) => const Center(child: CircularProgressIndicator()),
  errorBuilder: (context, error, stackTrace) => const Icon(Icons.broken_image),
)
```
Herhangi bir widget için: `PhotoView.customChild(child: MySvg(), childSize: const Size(400, 400))`.

### 3. Galeri — `lib/media/photo_viewer_page.dart`
```dart
import 'package:photo_view/photo_view_gallery.dart';

PhotoViewGallery.builder(
  itemCount: images.length,
  pageController: _pageController,
  onPageChanged: (index) => setState(() => _index = index),
  loadingBuilder: (context, event) => const Center(child: CircularProgressIndicator()),
  builder: (context, index) => PhotoViewGalleryPageOptions(
    imageProvider: MemoryImage(images[index].bytes),
    heroAttributes: PhotoViewHeroAttributes(tag: 'image-$index'),
    minScale: PhotoViewComputedScale.contained,
    maxScale: PhotoViewComputedScale.covered * 4,
  ),
)
```

### 4. Hero animasyonuyla açma
Küçük resim (ör. `lib/media/image_demo_page.dart`):
```dart
InkWell(
  onTap: () => context.push(
    Routes.photoViewer,
    extra: PhotoViewerArgs(images: images, initialIndex: 0),   // bytes can't go into a URL
  ),
  child: Hero(tag: 'image-0', child: Image.memory(bytes, height: 200, fit: BoxFit.cover)),
)
```
Route (`lib/router/app_router.dart`):
```dart
GoRoute(
  path: Routes.photoViewer,
  builder: (context, state) => PhotoViewerPage(args: state.extra as PhotoViewerArgs?),
)
```
Görüntüleyici, `extra` eksik olduğunda (web'de yenileme / deep link) bunu ele almalıdır; ör. "No image selected"
mesajı gösterir. Bkz. [go_router ile Navigasyon](go-router.tr.md#veri-aktarma).

## Controller'lar
```dart
final controller = PhotoViewController();
final scaleController = PhotoViewScaleStateController();

PhotoView(imageProvider: provider, controller: controller, scaleStateController: scaleController);

controller.scale = 2;                          // zoom programmatically
controller.outputStateStream.listen((value) => debugPrint('${value.scale}'));
scaleController.scaleState = PhotoViewScaleState.initial;   // reset zoom
```
İkisi de `dispose()` içinde dispose edilir.

## Notlar
- `PhotoView`, boyutu sınırlı bir widget'a konur (tam ekran, `SizedBox`, `Expanded`); sınırsız constraint'ler hata fırlatır.
- `PageView`/`ListView` içinde `PhotoViewGallery` kullanılır; aksi halde jest'ler birbiriyle çakışır.
- İki parmakla döndürme için `enableRotation: true`.
- Büyük fotoğraflar: önce boyut küçültülür ([Görsel Sıkıştırma](image-compress.tr.md)) ya da
  `ResizeImage(provider, width: 2000)` kullanılır.
