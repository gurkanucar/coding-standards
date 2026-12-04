# pdfrx ile PDF Görüntüleyici

[🇬🇧 English](pdfrx.md) | 🇹🇷 Türkçe

Uygulamalar zoom, kaydırma, metin seçimi ve link desteğiyle hızlı PDF render'ı (PDFium) için
[`pdfrx`](https://pub.dev/packages/pdfrx) **2.6.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ 15+ | ✅ 12+ | ✅ (build için Developer Mode) | ✅ | ✅ WASM |

> pdfrx **≥ 2.5.0 `material_ui`'a bağımlıdır** ve 2.6, Flutter ≥ 3.47 / Dart ≥ 3.13 gerektirir.
> Önce uygulama `material_ui`'a geçirilir ([go_router ile Navigasyon](go-router.tr.md#material_ui-geçişi)).
> Uygulama hâlâ `package:flutter/material.dart` kullanıyorsa `pdfrx: ">=2.4.8 <2.5.0"` sabitlenir.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add "pdfrx:^2.6.1"
```

### 2. Platform kurulumu
- **Windows:** pdfrx'i build etmek için **Developer Mode** gerekir (symlink oluşturur):
  *Settings → System → For developers → Developer Mode → On*.
  Kontrol: `Get-ItemProperty HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock AllowDevelopmentWithoutDevLicense` → `1`.
- **Android / Linux / Windows:** PDFium binary'leri native asset olarak paketlenir; yapılacak bir şey yoktur.
- **iOS / macOS:** PDFium XCFramework, CocoaPods/SwiftPM ile gelir; yapılacak bir şey yoktur. Deployment target'lar iOS 15 / macOS 12.
- **Web:** 2.4.2'den beri yapılacak bir şey yoktur. `pdfium.wasm` ve worker'lar web build'lerine otomatik eklenir
  (`dart run pdfrx:remove_wasm_modules` artık yoktur).

### 3. PDF asset'i ekle
```yaml
flutter:
  assets:
    - assets/pdf/sample.pdf
```

### 4. Görüntüleyici sayfası
Örneğin `lib/pdf/pdf_viewer_page.dart`; başlıkta mevcut sayfa ve bir "sonraki sayfa" butonu bulunur:
```dart
import 'package:pdfrx/pdfrx.dart';

class _PdfViewerPageState extends State<PdfViewerPage> {
  final _controller = PdfViewerController();
  int _pageCount = 0;
  int _pageNumber = 1;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_pageCount == 0 ? l10n.pdfTitle : l10n.pdfPage(_pageNumber, _pageCount)),
        actions: [
          IconButton(
            icon: const Icon(Icons.keyboard_arrow_down),
            onPressed: _pageNumber < _pageCount
                ? () => _controller.goToPage(pageNumber: _pageNumber + 1)
                : null,
          ),
        ],
      ),
      body: PdfViewer.asset(
        'assets/pdf/sample.pdf',
        controller: _controller,
        params: PdfViewerParams(
          onViewerReady: (document, controller) => setState(() => _pageCount = document.pages.length),
          onPageChanged: (pageNumber) {
            if (pageNumber != null) setState(() => _pageNumber = pageNumber);
          },
        ),
      ),
    );
  }
}
```

### Kaynaklar
```dart
PdfViewer.asset('assets/pdf/sample.pdf');
PdfViewer.file(path);                                                    // not on web
PdfViewer.uri(Uri.parse('https://example.com/a.pdf'),
    headers: {'Authorization': 'Bearer $token'}, preferRangeAccess: true);   // web: server must allow CORS
PdfViewer.data(bytes, sourceName: 'invoice-42.pdf');                    // e.g. from image_picker / API
```
Şifreli PDF'ler: `passwordProvider: () async => await askPassword()`.

### Controller ve parametreler
```dart
_controller.goToPage(pageNumber: 3);
_controller.pageCount;  _controller.pageNumber;  _controller.isReady;
_controller.zoomUp();  _controller.zoomDown();

PdfViewerParams(
  maxScale: 8,
  backgroundColor: Colors.grey,
  margin: 8,
  textSelectionParams: const PdfTextSelectionParams(enabled: true),
  loadingBannerBuilder: (context, bytesDownloaded, totalBytes) => const CircularProgressIndicator(),
  errorBannerBuilder: (context, error, stackTrace, documentRef) => Text('$error'),
  onPageChanged: (pageNumber) {},
  onViewerReady: (document, controller) {},
)
```

## Document API (widget'sız)
```dart
WidgetsFlutterBinding.ensureInitialized();
await pdfrxFlutterInitialize();          // only if you use PdfDocument before any PdfViewer is built
final document = await PdfDocument.openAsset('assets/pdf/sample.pdf');
final pageCount = document.pages.length;
await document.dispose();
```

## Notlar
- `assets/pdf/sample.pdf` örnek bir isimdir; uygulamanın kendi PDF asset'leri kullanılır.
- Büyük uzak PDF'ler: `preferRangeAccess: true` (HTTP range istekleri) her şeyi önceden indirmeyi önler.
- Widget testleri PDFium render edemez; sayfa mantığı ayrı test edilir.
