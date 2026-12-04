# story_view ile Instagram Tarzı Hikâyeler

[🇬🇧 English](story-view.md) | 🇹🇷 Türkçe

Uygulamalar ilerleme çubuklu, dokununca geçen ve basılı tutunca duran tam ekran veya satır içi hikâyeler için
[`story_view`](https://pub.dev/packages/story_view) **0.16.x** kullanır.

| Öğe | Android | iOS | macOS | Windows | Linux | Web |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| metin, asset/bellek görseli | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ağ görseli (`pageImage`) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| video (`pageVideo`) | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |

Video, `video_player` (Windows/Linux yok) ve `dart:io` dosyaları (web yok) kullanır.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add story_view
```
Ağdan gelen öğeler `flutter_cache_manager` ile indirilir:
- **Android:** `src/main/AndroidManifest.xml` içinde `INTERNET` (Flutter şablonunda yalnızca debug için vardır).
- **macOS:** iki entitlements dosyasında da `com.apple.security.network.client`.
- **iOS:** HTTPS URL'leri çalışır; `http://` için ATS istisnası gerekir.

Package içeride `flutter/material` widget'larını kullanır ama temayı okumaz; bu yüzden material_ui üzerine kurulu
uygulamalarda da çalışır.

### 2. Öğeler ve controller
```dart
final controller = StoryController();   // StoryView does NOT dispose it → dispose in your State

final items = [
  StoryItem.text(title: 'Welcome!', backgroundColor: colors.primary),                // 3 s default
  StoryItem.pageImage(
    url: 'https://example.com/1.jpg',
    controller: controller,              // pauses the story until the image is loaded
    imageFit: BoxFit.cover,
    caption: const Text('Caption', style: TextStyle(color: Colors.white)),
  ),
  StoryItem.pageProviderImage(const AssetImage('assets/icon/icon.png')),             // asset / MemoryImage
  StoryItem.pageVideo(
    'https://example.com/clip.mp4',
    controller: controller,
    duration: const Duration(seconds: 7),  // progress bar length — not read from the video
  ),
];
```
**Öğeler bir kez oluşturulur** (`initState` / `didChangeDependencies`), `build` içinde değil: StoryView oynatma
state'ini (`shown`) öğelerin üzerinde tutar ve yeniden oluşturmak hikâyeyi baştan başlatır.

### 3. Görüntüleyici
```dart
StoryView(
  storyItems: items,
  controller: controller,
  onComplete: () => Navigator.of(context).maybePop(),
  onVerticalSwipeComplete: (direction) {
    if (direction == Direction.down) Navigator.of(context).maybePop();
  },
  onStoryShow: (item, index) => markSeen(index),   // e.g. report "seen" to the backend
  indicatorHeight: IndicatorHeight.medium,
  repeat: false,
)
```
Kendi butonlarınızdan kontrol edilir: `controller.pause()`, `play()`, `next()`, `previous()`.
`StoryView`'ın `key` parametresi yoktur; yeniden başlatmayı zorlamak için `KeyedSubtree` ile sarılır.

### 4. Routing
Görüntüleyici, deep link'lerin çalışması için hikâye grubu path'te olacak şekilde tam ekran bir route olarak açılır
([go_router ile Navigasyon](go-router.tr.md)):
```dart
GoRoute(
  path: '/stories/:groupId',
  builder: (context, state) => StoryViewerPage(group: StoryGroup.fromName(state.pathParameters['groupId'])),
),
// open: await context.push(Routes.storyViewerFor('photos'));  → then mark the ring as seen
```

### 5. Örnek ekran
Örneğin bir hikâye özelliği (`lib/stories/`) gradient (görülmemiş) / gri (görülmüş) halkalı bir avatar satırı
gösterir. "Welcome" grubu metin ve bir asset görselini birleştirir; "Photos" grubu ağ görsellerini ve
Android/iOS/macOS'ta bir videoyu gösterir. Kapatmak için aşağı kaydırılır ya da ✕'e dokunulur.

## Notlar
- Kapatma koruması: `onComplete` ve kapatma butonu birlikte tetiklenebilir; yalnızca bir kez pop edilir (örneğin
  State içinde bir `_closed` bayrağı ile).
- Anında başlaması için sonraki grubun görselleri önceden yüklenir (`precacheImage` /
  `DefaultCacheManager().downloadFile`).
- Package yavaş bakım görüyor (son sürüm 2025 ortası); yoğun video kullanımında özel bir `PageView` +
  `video_player` düşünülür.
