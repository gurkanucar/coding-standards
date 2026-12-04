# flutter_doc_scanner ile Belge Tarama

[🇬🇧 English](flutter-doc-scanner.md) | 🇹🇷 Türkçe

Uygulamalar sistemin belge tarayıcısı (kenar algılama, perspektif düzeltme, çoklu sayfa) için
[`flutter_doc_scanner`](https://pub.dev/packages/flutter_doc_scanner) **0.0.x** kullanır; sonuç görsel ya da PDF
olarak döner.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ ML Kit | ✅ VisionKit | ❌ | ❌ | ❌ | ❌ |

Masaüstü plugin'leri yalnızca `getPlatformVersion`'a cevap verir; web implement edilmemiştir. Bu yüzden her çağrı
platform kontrolüyle korunur.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add flutter_doc_scanner
```

### 2. Platform kurulumu
**Android**: manifest'te bir şey gerekmez, kamera permission'ı da gerekmez: tarayıcı arayüzünü Google Play services
gösterir (modül ilk kullanımda indirilir). **Play services olmayan** cihazlar (Huawei, bazı tabletler, AOSP
emülatörleri) tarama yapamaz; "Google Play" emülatör imajı kullanılır. minSdk 21.

**iOS**: `Info.plist` içinde `NSCameraUsageDescription` (VisionKit, iOS 13+). README'deki Podfile
`PERMISSION_CAMERA=1` adımı bu package için değil, `permission_handler` içindir.

### 3. Tarama
```dart
final scanner = FlutterDocScanner();

try {
  final ImageScanResult? images = await scanner.getScannedDocumentAsImages(page: 4);
  if (images == null) return;                     // cancelled
  final paths = images.images.map(toFilePath).toList();

  final PdfScanResult? pdf = await scanner.getScannedDocumentAsPdf(page: 4);
  // pdf.pdfUri, pdf.pageCount (0 on iOS)
} on DocScanException catch (e) {
  // e.code: CANCELLED, SCAN_IN_PROGRESS, SCAN_FAILED, PDF_CREATION_ERROR, NO_ACTIVITY, UNSUPPORTED_PLATFORM
}

/// Android returns file:// URIs, iOS plain paths.
String toFilePath(String value) {
  final uri = Uri.tryParse(value);
  return uri != null && uri.scheme == 'file' ? uri.toFilePath() : value;
}
```
- **`DocScanException`** yakalanır: plugin `PlatformException`'ı dönüştürür, bu yüzden README'deki
  `on PlatformException` hiçbir zaman eşleşmez.
- Tipli metotlar tercih edilir: `getScanDocuments()` Android'de Map, iOS'ta `List` döner.
- `page` (sayfa sınırı) yalnızca Android'de çalışır; VisionKit'in sınırı yoktur. iOS'ta `imageFormat`/`quality`
  yok sayılır (PNG).

### 4. Temizlik
Taramalar cache'e (Android) ya da **Documents** klasörüne (iOS) yazılır ve plugin bunları hiç silmez; iOS'ta aynı
saniyedeki iki tarama birbirinin üzerine bile yazabilir. Saklanacak dosyalar taşınır, geri kalanı silinir:
```dart
for (final path in paths) {
  try { File(path).deleteSync(); } on FileSystemException { /* already gone */ }
}
```

### 5. Örnek ekran
Örneğin bir `DocumentScannerPage` (`lib/documents/document_scanner_page.dart`) sayfa sınırı slider'ı (Android),
"Görsel olarak tara" (grid önizleme) ve "PDF olarak tara" (pdfrx ile gösterilir,
[pdfrx ile PDF Görüntüleyici](pdfrx.tr.md)) sunar. Önceki taramalar yeni bir taramada ve sayfadan çıkarken silinir.

## Notlar
- OCR için görseller `google_mlkit_text_recognition` (Android/iOS) ile işlenir.
- Taramalar sıkıştırılarak yüklenir ([flutter_image_compress ile Görsel Sıkıştırma](image-compress.tr.md));
  taranmış PNG'ler büyüktür.
- Plugin yenidir (0.0.x) ve eski Kotlin DSL'i kullanır; Gradle/AGP yükseltmelerinden sonra Android build'leri
  yeniden kontrol edilir.
