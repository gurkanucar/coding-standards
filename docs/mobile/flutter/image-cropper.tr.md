# image_cropper ile Görsel Kırpma

[🇬🇧 English](image-cropper.md) | 🇹🇷 Türkçe

Uygulamalar native kırpma ekranları için [`image_cropper`](https://pub.dev/packages/image_cropper) **12.x**
kullanır: uCrop (Android), TOCropViewController (iOS), cropperjs (web).

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ❌ | ❌ | ❌ | ✅ |

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add image_cropper
```

### 2. Platform kurulumu
**Android**: `AndroidManifest.xml`, `<application>` içinde:
```xml
<activity
    android:name="com.yalantis.ucrop.UCropActivity"
    android:screenOrientation="portrait"
    android:theme="@style/Theme.AppCompat.Light.NoActionBar"/>
```
`UCropActivity` bir `AppCompatActivity`'dir; AppCompat teması olmadan çöker. 10.0'dan beri uCrop Android 15
edge-to-edge davranışını kendisi yönetir; eski `values-v35` geçici çözümleri kaldırılır.

**Web**: `web/index.html`, `<head>` içinde:
```html
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.css"
  integrity="sha384-msRo/DUqciLiajfTHR4aynPm/OyeCwjTio3llAz/9Ajeq4fDBmSiNL1QDum77PDK" crossorigin="anonymous" />
<script src="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.js"
  integrity="sha384-jrOgQzBlDeUNdmQn3rUt/PZD+pdcRBdWd/HWRqRo+n2OR2QtGyjSaJC0GiCeH+ir" crossorigin="anonymous"></script>
```
`integrity` (Subresource Integrity), değiştirilmiş bir CDN dosyasının tarayıcı tarafından reddedilmesini sağlar.
Alternatif olarak iki dosya kendi sunucunuzda barındırılır.

**iOS**: bir şey gerekmez.

### 3. Önce seçme, sonra kırpma
Görsel önce image_picker ile seçilir ([image_picker ile Görsel Seçme](image-picker.tr.md)), ardından kırpılır:
```dart
final picked = await ImagePicker().pickImage(source: ImageSource.gallery);   // image_picker
if (picked == null || !mounted) return;

final cropped = await ImageCropper().cropImage(
  sourcePath: picked.path,                              // web: blob URL, also fine
  aspectRatio: const CropAspectRatio(ratioX: 1, ratioY: 1),   // locks the ratio
  maxWidth: 1080, maxHeight: 1080,                      // ignored on web
  compressFormat: ImageCompressFormat.jpg,
  compressQuality: 85,                                  // ignored on web
  uiSettings: [
    AndroidUiSettings(
      toolbarTitle: 'Crop',
      toolbarColor: colors.surface,
      toolbarWidgetColor: colors.onSurface,
      activeControlsWidgetColor: colors.primary,
      cropStyle: CropStyle.circle,                      // or rectangle
      lockAspectRatio: true,
      aspectRatioPresets: [CropAspectRatioPreset.square],
    ),
    IOSUiSettings(
      title: 'Crop',
      doneButtonTitle: l10n.done,
      cancelButtonTitle: l10n.cancel,
      cropStyle: CropStyle.circle,
      aspectRatioLockEnabled: true,
      aspectRatioPresets: [CropAspectRatioPreset.square],
    ),
    WebUiSettings(                                       // required on web
      context: context,
      presentStyle: WebPresentStyle.dialog,
      size: const CropperSize(width: 520, height: 520),
      translations: WebTranslations(title: …, rotateLeftTooltip: …, rotateRightTooltip: …, cancelButton: …, cropButton: …),
    ),
  ],
);
if (cropped == null) return;              // cancelled
final bytes = await cropped.readAsBytes();
```
- **Preset'ler** 8.0'da UI ayarlarının içine (`aspectRatioPresets`) taşındı. Özel oranlar için
  `CropAspectRatioPresetData` implement edilir.
- **Daire kırpma** yalnızca üst katmanı değiştirir; dosya yine kare bir görseldir. Gösterirken kırpılır
  (`ClipOval` / `CircleAvatar`).
- **Geçici çıktı:** sonuç cache/tmp klasöründedir; kopyalanır ya da yüklenir.
- **BuildContext:** `WebUiSettings(context:)` bir context ister; bu yüzden `mounted` kontrolü ile `cropImage`
  arasında hiçbir şey `await` edilmez (lint: `use_build_context_synchronously`).

### 4. Android: process ölümünden sonra kurtarma
Android, uCrop açıkken uygulamayı sonlandırabilir:
```dart
@override
void initState() {
  super.initState();
  ImageCropper().recoverImage().then((file) { /* show file if not null */ });
}
```

### 5. Örnek ekran
Örneğin bir `ImageCropPage` (`lib/media/image_crop_page.dart`): galeri/kamera → kırpma (serbest oranlar ya da
kilitli 1:1 daire) → kırpılmış ve orijinal boyutu gösteren önizleme.

## Notlar
- Yükleme için kırpmadan sonra sıkıştırılır
  ([flutter_image_compress ile Görsel Sıkıştırma](image-compress.tr.md)).
- Web: kırpma dialog'u eski (legacy) `flutter/material` widget'larıyla kurulur. material_ui üzerine kurulu
  uygulamalarda legacy `flutter_localizations` delegate'i kaydedildiğinde çalışır
  ([pinput ile OTP / PIN Girişi](pinput.tr.md)), ancak varsayılan Material görünümünü kullanır.
