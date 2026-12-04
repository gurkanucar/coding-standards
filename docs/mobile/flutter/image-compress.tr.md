# flutter_image_compress ile Görsel Sıkıştırma

[🇬🇧 English](image-compress.md) | 🇹🇷 Türkçe

Uygulamalar görselleri yüklemeden ya da saklamadan önce native olarak yeniden boyutlandırmak ve yeniden kodlamak
(JPEG/PNG/WebP/HEIC) için [`flutter_image_compress`](https://pub.dev/packages/flutter_image_compress) **2.5.x**
kullanır.

| Android | iOS | macOS | Web | Windows | Linux |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ (10.15+) | ⚠️ sadece `compressWithList` | ❌ | ❌ |

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add flutter_image_compress
```
- Android / iOS: kurulum gerekmez (permission yok).
- macOS: deployment target ≥ 10.15.
- Web: artık script tag'i gerekmez (pica 2.4.0'da kaldırıldı; Canvas kullanılır).

### 2. API

| Metot | Girdi → çıktı | Web |
|---|---|---|
| `compressWithList(Uint8List, ...)` | byte'lar → `Uint8List` | ✅ |
| `compressWithFile(path, ...)` | dosya → `Uint8List?` | ❌ |
| `compressAndGetFile(path, targetPath, ...)` | dosya → `XFile?` (hedef farklı olmalı) | ❌ |
| `compressAssetImage(assetName, ...)` | asset → `Uint8List?` | ✅ |

Yaygın parametreler:
```dart
final bytes = await FlutterImageCompress.compressWithList(
  original,
  minWidth: 1280,        // upper bounds that keep the aspect ratio (name is misleading); never upscales
  minHeight: 1280,
  quality: 70,           // 0–100 (jpeg/webp)
  format: CompressFormat.jpeg,   // jpeg | png | webp | heic
  keepExif: false,       // strips GPS etc. by default (not on web)
  autoCorrectionAngle: true,     // apply EXIF orientation
);
```

### 3. Seç, sıkıştır, karşılaştır
Tipik akış: `image_picker` ile seçilir ([image_picker ile Görsel Seçme](image-picker.tr.md)) → sıkıştırılır →
boyutlar karşılaştırılır → `photo_view` ile yakınlaştırılır
([photo_view ile Yakınlaştırılabilir Görseller](photo-view.tr.md)). Web dahil desteklenen her platformda çalışan tek
metot olduğu için `compressWithList` kullanılır:
```dart
static bool get compressionSupported =>
    kIsWeb ||
    defaultTargetPlatform == TargetPlatform.android ||
    defaultTargetPlatform == TargetPlatform.iOS ||
    defaultTargetPlatform == TargetPlatform.macOS;

final file = await _picker.pickImage(source: source);
if (file == null) return;
final original = await file.readAsBytes();                // works on every platform incl. web
final compressed = compressionSupported
    ? await FlutterImageCompress.compressWithList(original,
        minWidth: 1280, minHeight: 1280, quality: 70, format: CompressFormat.jpeg)
    : null;
```
Boyut formatlama küçük, saf bir helper'da tutulur (örneğin `lib/media/byte_size.dart`) ve unit test'i yazılır:
```dart
formatBytes(3250586);                                    // "3.1 MB"
savedPercent(original: 1000, compressed: 250);           // 75
```

## Formatlar

| Format | Android | iOS | macOS | Web |
|---|:-:|:-:|:-:|:-:|
| jpeg | ✅ | ✅ | ✅ | ✅ |
| png | ✅ | ✅ | ✅ | ✅ |
| webp | ✅ | ✅ (yavaş) | ❌ | tarayıcıya bağlı |
| heic | API 28+ ve donanım encoder'ı | iOS 11+ | ✅ | ❌ |

Desteklenmeyen format `UnsupportedError` fırlatır; JPEG'e düşülür:
```dart
try {
  return await FlutterImageCompress.compressWithList(bytes, format: CompressFormat.heic);
} on UnsupportedError {
  return FlutterImageCompress.compressWithList(bytes, format: CompressFormat.jpeg);
}
```

## Notlar
- Yeni versiyonlarda native hatalar `null` değil `CompressError` fırlatır; yakalanır.
- PNG `quality`'yi yok sayar (kayıpsız); bunun yerine boyutlar küçültülür.
- Sıkıştırma, zaten küçük/optimize görselleri **büyütebilir**; boyutlar karşılaştırılır ve küçük olan tutulur.
- `rotate` + `autoCorrectionAngle` görseli iki kez döndürebilir.
- Background isolate: önce `BackgroundIsolateBinaryMessenger.ensureInitialized(token)` çağrılır.
- Windows/Linux: `image` gibi saf Dart bir package (daha yavaş) kullanılır ya da sunucuda sıkıştırılır.
