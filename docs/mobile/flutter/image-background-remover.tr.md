# image_background_remover ile Arka Plan Kaldırma (değerlendirildi, varsayılan değil)

[🇬🇧 English](image-background-remover.md) | 🇹🇷 Türkçe

[`image_background_remover`](https://pub.dev/packages/image_background_remover) **2.0.x**, paketle gelen bir ONNX
segmentasyon modeliyle görsel arka planlarını **cihaz üzerinde** kaldırır. Değerlendirildi ve **varsayılan
stack'in parçası değildir**. Bu sayfa nedenini ve bir uygulamanın gereksinimleri farklıysa nasıl kullanılacağını
kaydeder.

## Neden varsayılan dependency değil

| Gereksinim | Package | Yaygın uygulama tabanı |
|---|---|---|
| iOS deployment target | **16.0** (ONNX Runtime pod) | 13.0 |
| macOS deployment target | **14.0** | 10.15 |
| Web | `ort.min.js` script'i gerekir; model asset yüklemesi güvenilir değil | destekleniyor |

Bir plugin platform bazında hariç tutulamaz; bu yüzden eklenmesi **tüm uygulamayı** iOS 16 / macOS 14'e zorlar ve
eski işletim sistemlerindeki kullanıcıları dışarıda bırakır. Özellik bu maliyete değmedikçe uygulamalar düşük
target'larda kalır.

Diğer ödünleşimler:

- Platform başına +~4.4 MB paketlenmiş model (320×320 girdi) ve ONNX Runtime native kütüphaneleri.
- Son işleme, çağıran isolate'ta Dart ile piksel piksel çalışır → büyük fotoğraflarda UI takılır (jank).
- Kalite portre/ürün görsellerinde iyidir; saç, ince detay ve karmaşık arka planlarda zayıftır.
- Windows build'i, build sırasında onnxruntime'ı GitHub'dan indirir (offline/CI build'leri başarısız olur).

## Kullanılacaksa

```bash
flutter pub add image_background_remover
```

- **iOS**: `ios/Podfile` içinde `platform :ios, '16.0'` ve Xcode'da `IPHONEOS_DEPLOYMENT_TARGET = 16.0`.
- **macOS**: `platform :osx, '14.0'` ve `MACOSX_DEPLOYMENT_TARGET = 14.0`.
- **Android release**: `android/app/proguard-rules.pro` (JNI sınıfları isimleriyle aranır):

```text
-keep class ai.onnxruntime.** { *; }
```

```dart
import 'package:image_background_remover/image_background_remover.dart';

await BackgroundRemover.instance.initializeOrt();          // once, e.g. before first use

final Uint8List png = await BackgroundRemover.instance.removeBgBytes(
  await pickedFile.readAsBytes(),
  threshold: 0.5,
  smoothMask: true,
  enhanceEdges: true,
);                                                          // transparent PNG
Image.memory(png);

// ui.Image variant: removeBg(bytes) → dispose() it when done
// JPEG with a solid background: addBackground(image: png, bgColor: Colors.white)

BackgroundRemover.instance.dispose();                      // free the ONNX session
```

- Fotoğraf önce küçültülür (`flutter_image_compress`, bkz. [Görsel Sıkıştırma](image-compress.tr.md)): model zaten
  320×320'de çalışır ve bu, Dart'taki son işlemeyi kısaltır.
- Bir progress göstergesi gösterilir; orta segment telefonlarda yüzlerce ms ile birkaç saniye arası beklenir.

## Alternatifler

| Seçenek | Platformlar | Notlar |
|---|---|---|
| Sunucu tarafı (remove.bg API, backend'de kendi model) | hepsi | En iyi kalite, ücretlidir, görsel cihazdan çıkar (gizlilik), ağ gerekir |
| Google ML Kit **Subject Segmentation** (`google_mlkit_subject_segmentation`) | Android | Paketlenmiş model yok (Play services indirir), iyi kalite |
| ML Kit **Selfie Segmentation** (`google_mlkit_selfie_segmentation`) | Android, iOS | Sadece insanlar; iOS min 15.5 |
| Platform channel üzerinden Apple Vision `VNGenerateForegroundInstanceMaskRequest` | iOS 17+, macOS 14+ | Native "konuyu ayır" kalitesi, channel'ı kendiniz yazarsınız |
