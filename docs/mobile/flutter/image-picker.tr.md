# image_picker ile Görsel Seçme

[🇬🇧 English](image-picker.md) | 🇹🇷 Türkçe

Uygulamalar, galeriden fotoğraf/video seçmek veya kamerayla çekmek için
[`image_picker`](https://pub.dev/packages/image_picker) **1.2.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ galeri | ✅ galeri | ✅ galeri | ✅ |

Masaüstünde kamera sadece özel bir `cameraDelegate` ile çalışır; boyutlandırma seçenekleri masaüstünde yok sayılır.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add image_picker
```

### 2. Platform kurulumu
**iOS** — `ios/Runner/Info.plist`:
```xml
<key>NSPhotoLibraryUsageDescription</key>
<string>Pick a photo to compress and preview it.</string>
<key>NSCameraUsageDescription</key>
<string>Take a photo to compress and preview it.</string>
<!-- video recording only: NSMicrophoneUsageDescription -->
```
`NSPhotoLibraryUsageDescription`, `requestFullMetadata: false` olsa bile App Store incelemesi için zorunludur.
Kullanım metinleri, uygulamanın fotoğrafla gerçekte ne yaptığını anlatacak şekilde yazılır.

**macOS** — iki entitlements dosyasına da (`DebugProfile.entitlements` ve `Release.entitlements`):
```xml
<key>com.apple.security.files.user-selected.read-only</key>
<true/>
```

**Android** — bir şey gerekmez. Android 13+ sistemin **Photo Picker**'ını kullanır (storage permission'ı gerekmez).
Activity için `launchMode="singleInstance"` kullanılmaz (sonuçlar iptal edilmiş olarak döner); Flutter'ın
varsayılanı olan `singleTop` çalışır.

**Windows / Linux / Web** — bir şey gerekmez.

### 3. Seçme
```dart
import 'package:image_picker/image_picker.dart';

final picker = ImagePicker();

final XFile? photo = await picker.pickImage(
  source: ImageSource.gallery,          // or ImageSource.camera
  maxWidth: 2000,                       // ignored on desktop
  imageQuality: 85,                     // jpeg/webp, ignored on desktop
);
if (photo == null) return;              // user cancelled

final List<XFile> photos = await picker.pickMultiImage(limit: 5);
final XFile? video = await picker.pickVideo(source: ImageSource.camera, maxDuration: const Duration(seconds: 30));
final XFile? media = await picker.pickMedia();          // image or video
```
Önce kameranın kullanılabilir olduğu kontrol edilir:
```dart
if (picker.supportsImageSource(ImageSource.camera)) { /* show camera button */ }
```

### 4. Dosyayı kullanma
```dart
final bytes = await photo.readAsBytes();   // every platform
photo.name;  photo.mimeType;  await photo.length();

Image.memory(bytes);                        // works everywhere
// Image.file(File(photo.path))            // not on web
// Image.network(photo.path)               // web: path is a blob: URL
```
Web hedefleniyorsa `dart:io File` yerine byte/`XFile` API'leri tercih edilir.

### 5. Örnek akış — `lib/media/image_demo_page.dart`
Tipik akış: seç → sıkıştır → küçük resimler → tam ekran galeri:
```dart
final file = await _picker.pickImage(source: source);
if (file == null) return;
final original = await file.readAsBytes();
// → flutter_image_compress → thumbnails → photo_view gallery
```
Kamera butonu sadece `supportsImageSource(ImageSource.camera)` true olduğunda gösterilir. Sonraki adımlar
[Görsel Sıkıştırma](image-compress.tr.md) ve [photo_view ile Yakınlaştırılabilir Görseller](photo-view.tr.md)
dokümanlarında anlatılır.

## Android: kaybolan sonuçları kurtarma
Android, kamera açıkken uygulamayı sonlandırabilir. Açılışta:
```dart
Future<void> recoverLostImage() async {
  final response = await ImagePicker().retrieveLostData();
  if (response.isEmpty) return;
  if (response.files != null) {
    // handle response.files
  } else {
    debugPrint('${response.exception}');
  }
}
```

## Permission'lar
- Galeri: Android'de (Photo Picker) ve iOS 14+'ta (PHPicker, sınırlı erişim) permission gerekmez.
- Kamera: plugin işletim sisteminin dialog'unu tetikler. Önce açıklama yapmak veya "kalıcı olarak reddedildi"
  durumunu ele almak için `permission_handler` ile kontrol edilir (bkz. [İzinler](permission-handler.tr.md)).

## Notlar
- EXIF (GPS, tarih) bazı platformlarda varsayılan olarak korunur. Yüklemeden önce temizlenir
  (`flutter_image_compress` ile `keepExif: false`).
- Modern telefonlardaki fotoğraflar büyüktür (5–15 MB). Yüklemeden önce boyutlandırılır/sıkıştırılır.
- Widget testleri: `ImagePickerPlatform.instance` mock'lanır ya da seçim sonrasındaki mantık test edilir.
