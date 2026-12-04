# qr_flutter ile QR Kod Üretme

[🇬🇧 English](qr-flutter.md) | 🇹🇷 Türkçe

Uygulamalar QR kodları widget olarak çizmek veya görüntü olarak dışa aktarmak için
[`qr_flutter`](https://pub.dev/packages/qr_flutter) **4.1.x** kullanır. Saf Dart'tır: her platformda çalışır.

Yalnızca üretir: QR kod **okumak** için [`mobile_scanner`](https://pub.dev/packages/mobile_scanner) gibi bir kamera
package'ı kullanılır.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add qr_flutter
```

### 2. Widget
```dart
import 'package:qr_flutter/qr_flutter.dart';

QrImageView(
  data: 'https://pub.dev/packages/qr_flutter',
  version: QrVersions.auto,                       // smallest version that fits the data
  size: 240,
  backgroundColor: Colors.white,                  // default is transparent
  errorCorrectionLevel: QrErrorCorrectLevel.M,    // L 7% · M 15% · Q 25% · H 30%
  eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Colors.black),
  dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.circle, color: Colors.black),
  embeddedImage: const AssetImage('assets/icon/icon.png'),
  embeddedImageStyle: const QrEmbeddedImageStyle(size: Size.square(48)),
  errorStateBuilder: (context, error) => const Center(child: Text('Too much data')),
  semanticsLabel: 'QR code',
)
```
- **Kontrast:** koyu modüller açık zemin üzerinde tutulur, dark mode'da da; birçok okuyucu ters renkli kodları
  okuyamaz. Varsayılan renkler (şeffaf üzerine siyah) koyu temada görünmez.
- **Logo:** modülleri örter → error correction **H** kullanılır ve logo kodun ≲ %20'si kadar tutulur.
- **Veri boyutu:** veri arttıkça kod sıklaşır. URL'ler kısa tutulur; M seviyesinde üst sınır ≈ 2.300 byte'tır.
- `foregroundColor` deprecated'dır; yerine `eyeStyle` / `dataModuleStyle` kullanılır.

### 3. Önce doğrulama
**Kullanıcı girdisi için zorunludur.** QR koda (version 40) sığmayan veri, `QrInputTooLongException`'ı
**`QrImageView`'ın build'i içinde** fırlatır: `errorStateBuilder` bunu yakalamaz; `QrValidator.validate` /
`QrCode.fromData` ise kodlamayı tembel (lazy) yaptıkları için veriyi geçerli sayar (3.000 karakter bunu göstermeye
yeter). Kodlama elle zorlanır, sonra sonuçtan build edilir:
```dart
/// null = too much data
QrCode? encode(String data, int errorCorrectLevel) {
  try {
    final qr = QrCode.fromData(data: data, errorCorrectLevel: errorCorrectLevel);
    QrImage(qr);                     // builds the modules → throws if the data doesn't fit
    return qr;                       // qr.typeNumber (1–40), qr.moduleCount
  } on Exception {
    return null;
  }
}

final qr = encode(text, QrErrorCorrectLevel.M);
return qr == null
    ? const Text('Too much data')
    : QrImageView.withQr(qr: qr, size: 240, eyeStyle: …, dataModuleStyle: …);
```

### 4. PNG olarak dışa aktarma
`QrPainter` bir `CustomPainter`'dır. `toImageData()` çıktısının zemini **şeffaftır**; bu yüzden beyaz bir zemine
çizilir:
```dart
final painter = QrPainter.withQr(
  qr: qr,                                          // the QrCode returned by encode() above
  gapless: true,                                   // QrPainter default is false, QrImageView's true
  eyeStyle: eyeStyle,
  dataModuleStyle: moduleStyle,
  embeddedImage: logoUiImage,                      // ui.Image here, not ImageProvider
);

const size = 1024.0, quietZone = 64.0;
final recorder = ui.PictureRecorder();
final canvas = Canvas(recorder)..drawRect(const Rect.fromLTWH(0, 0, size, size), Paint()..color = Colors.white);
canvas.translate(quietZone, quietZone);            // scanners need a light margin
painter.paint(canvas, const Size.square(size - quietZone * 2));
final image = await recorder.endRecording().toImage(size.toInt(), size.toInt());
final png = (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
image.dispose();
```
`file_selector` / `path_provider` ile kaydedilir ya da `share_plus` ile paylaşılır.

### 5. Örnek ekran
Örneğin bir `QrCodePage` (`lib/qr/qr_code_page.dart`) kullanıcının içeriği düzenlemesine izin verir, version/modül
sayısını gösterir; error correction, yuvarlak modüller ve logo (H'yi zorunlu kılar) arasında geçiş yapar ve 1024 px
PNG dışa aktarır. "Çok fazla veri" durumu bir widget testiyle kapsanır.

## Notlar
- Okuyucuların anladığı içerik formatları: `https://…`, `mailto:a@b.com`, `tel:+90…`,
  `WIFI:T:WPA;S:ssid;P:pass;;`, vCard (`BEGIN:VCARD…`).
- `QrImageView(data: …)` kodu her build'de yeniden oluşturur; `QrImageView.withQr` sizin kodladığınız `QrCode`'u
  yeniden kullanır.
