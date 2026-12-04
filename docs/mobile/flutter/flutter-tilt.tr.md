# flutter_tilt ile Eğim, Işık ve Parallax Efektleri

[🇬🇧 English](flutter-tilt.md) | 🇹🇷 Türkçe

Uygulamalar hover, dokunma veya cihaz hareketiyle 3D eğim (tilt) ve ışık, gölge, parallax katmanları için
[`flutter_tilt`](https://pub.dev/packages/flutter_tilt) **4.x** kullanır.

| | Pointer / dokunma | Jiroskop |
|---|:-:|:-:|
| Android | ✅ | ✅ |
| iOS | ✅ | ✅ |
| Web | ✅ | ✅ (mobil tarayıcılar) |
| macOS / Windows / Linux | ✅ | ❌ |

Sensör verisi `sensors_plus`'tan gelir.

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add flutter_tilt
```

### 2. Platform ayarları

**iOS**: `ios/Runner/Info.plist` (`sensors_plus` üzerinden hareket erişimi):

```xml
<key>NSMotionUsageDescription</key>
<string>Tilt cards by moving your phone.</string>
```

Başka bir şey gerekmez. Package'ın `flutter/material.dart` dependency'si yoktur, bu yüzden material_ui
uygulamalarında olduğu gibi çalışır.

### 3. Basit eğim

```dart
import 'package:flutter_tilt/flutter_tilt.dart';

Tilt(
  borderRadius: BorderRadius.circular(24),
  tiltConfig: const TiltConfig(angle: 15, leaveCurve: Curves.easeOutBack),
  child: const ProductCard(),
)
```

`Tilt` varsayılan olarak ışık ve gölge içerir; `Tilt.base` katmanlar üzerinde tam kontrol verir.

### 4. Katmanlar ve parallax

```dart
Tilt.base(
  tiltConfig: TiltConfig(
    angle: 15,
    enableGestureSensors: useSensors,        // gyroscope on Android/iOS/web
    leaveDuration: const Duration(milliseconds: 600),
  ),
  borderRadius: BorderRadius.circular(24),
  lightConfig: const LightConfig(maxIntensity: 0.35),
  shadowConfig: const ShadowBaseConfig(maxIntensity: 0.4),
  childLayout: ChildLayout(
    inner: [                                  // above the child, clipped to it
      TiltParallax(offset: const Offset(-18, -18), child: logo),
      TiltParallax(offset: const Offset(10, 10), child: caption),
    ],
    // outer: [...]   above, not clipped
    // behind: [...]  below the child
  ),
  child: gradientCard,
)
```

Farklı `TiltParallax` offset'leri katmanları farklı hızlarda hareket ettirir → derinlik hissi.

### 5. Kontrol etme

```dart
final controller = TiltController();       // dispose() it
Tilt(tiltController: controller, ...);
controller.move(...);  controller.leave(); // e.g. drive the tilt from a slider or animation
```

Ayrıca: `disable: true`, `onGestureMove` / `onGestureLeave` callback'leri,
`TiltConfig(enableReverse:, enableRevert:)`.

### 6. Örnek ekran

Bir tilt demo ekranı (örneğin `lib/tilt/tilt_page.dart`) iki parallax katmanlı gradient bir kart ve cihaz
sensörlerini açan bir switch gösterebilir (masaüstünde pasif).

## Notlar

- Efekt dekoratiftir: azaltılmış hareket (reduced motion) tercihine uyulur. `MediaQuery.disableAnimationsOf(context)`
  kontrol edilir ve `disable: true` verilir.
- Aynı anda çok sayıda sensörle çalışan tilt (örneğin uzun bir grid) pil ve frame tüketir: sensörler sadece odaktaki
  kart için açılır.
