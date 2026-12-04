# flutter_blue_plus ile Bluetooth LE

[🇬🇧 English](flutter-blue-plus.md) | 🇹🇷 Türkçe

Uygulamalar Bluetooth **Low Energy** cihazlarını taramak, bağlanmak ve onlarla konuşmak için
[`flutter_blue_plus`](https://pub.dev/packages/flutter_blue_plus) **2.3.x** kullanır (Bluetooth Classic desteklenmez).

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ (`flutter_blue_plus_winrt` ile) | ✅ | ⚠️ Chrome/Edge, kısıtlı |

## ⚠️ Lisans: kullanmadan önce okuyun

flutter_blue_plus artık BSD/MIT **değildir**. **FlutterBluePlus License v1.5** kullanır:

| Kim | Koşullar |
|---|---|
| Kişisel kullanım, kayıtlı kâr amacı gütmeyen kuruluşlar, akredite eğitim kurumları | Ücretsiz |
| **Kâr amacı güden her şirket** (ticari iş yapan bireyler dahil) | **Ücretli ticari lisans zorunlu**; geliştirme, test ve değerlendirme için de |

- Fiyat kademeleri çalışan sayısına göredir (Starter 0–9 … Corporate 250+), süresizdir, kurum başına bir lisans.
- **Build anında telemetri (Android):** bir Gradle task'ı her build'den önce package adını, uygulama adını,
  uygulama versiyonunu, plugin versiyonunu, tarihi ve imza SHA-256'sını yazarın sunucusuna gönderir. Kapatma
  seçeneği **yoktur**; gönderim başarısız olursa build bozulmaz.
- `connect()` bir `license:` argümanı ister.

Lisans seçimi tek bir sabitte tutulur; böylece görünür olur ve tek yerden değiştirilir:
```dart
/// Personal / nonprofit / education → License.nonprofit.
/// For-profit company (incl. development) → buy a license and use License.commercial.
const fbpLicense = License.nonprofit;
```

**Ücretsiz alternatifler (BSD-3):** [`universal_ble`](https://pub.dev/packages/universal_ble) (tüm platformlar),
[`flutter_reactive_ble`](https://pub.dev/packages/flutter_reactive_ble) (Android/iOS). Lisans almayan ticari
uygulamalar bunlardan birini kullanır.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add "flutter_blue_plus:^2.3.12"
```

### 2. Android: `AndroidManifest.xml`
```xml
<uses-feature android:name="android.hardware.bluetooth_le" android:required="false"/>
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30"/>
<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30"/>
<!-- Android ≤ 11 needs location for BLE scans. If the app does not already declare ACCESS_FINE_LOCATION
     for other features, declare it with android:maxSdkVersion="30". -->
```
- Plugin, Android 12+'da **`BLUETOOTH_SCAN`/`BLUETOOTH_CONNECT` permission'larını kendisi ister**.
- BLE'den konum mu gerekiyor (beacon'lar)? `neverForLocation` kaldırılır, `ACCESS_FINE_LOCATION` tanımlanır ve
  `startScan(androidUsesFineLocation: true)` verilir.
- R8/ProGuard (release): `-keep class com.jmx.flutter_blue_plus.* { *; }` (package adı 2.3.9'da değişti;
  eski dokümanlarda `com.lib.flutter_blue_plus` yazar).

### 3. iOS / macOS
`ios/Runner/Info.plist`:
```xml
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Scan for and connect to nearby Bluetooth LE devices.</string>
```
Arka plan: `UIBackgroundModes` → `bluetooth-central`.

`macos/Runner/DebugProfile.entitlements` + `Release.entitlements`:
```xml
<key>com.apple.security.device.bluetooth</key>
<true/>
```

### 4. API
```dart
import 'dart:io';

import 'package:flutter_blue_plus/flutter_blue_plus.dart';

if (!await FlutterBluePlus.isSupported) return;           // no BLE hardware / browser support

// adapter (not on web)
FlutterBluePlus.adapterState.listen((state) {});          // on, off, unauthorized, ...
if (Platform.isAndroid) await FlutterBluePlus.turnOn();

// scan
await FlutterBluePlus.startScan(
  timeout: const Duration(seconds: 10),
  withServices: [Guid('180D')],                           // filter (required for background scans on iOS)
);
FlutterBluePlus.scanResults.listen((results) {
  for (final r in results) {
    r.device.remoteId;  r.advertisementData.advName;  r.rssi;  r.advertisementData.connectable;
  }
});
FlutterBluePlus.isScanning.listen((scanning) {});
await FlutterBluePlus.stopScan();

// connect
final results = FlutterBluePlus.lastScanResults;
final device = results.first.device;
await device.connect(license: License.nonprofit, timeout: const Duration(seconds: 15));
device.connectionState.listen((state) {});
final services = await device.discoverServices();
final characteristic = services.first.characteristics.first;
final value = await characteristic.read();                           // List<int>
await characteristic.write([0x01]);
await characteristic.setNotifyValue(true);
final subscription = characteristic.onValueReceived.listen((value) {});
device.cancelWhenDisconnected(subscription);                          // auto-cancel
await device.disconnect();
```

### 5. Tarama ve bağlanma ekranı
Örneğin bir Bluetooth ekranı adapter durumunu ve "Turn on" butonunu (Android), RSSI'ye göre sıralanmış 10 sn'lik
taramayı, bağlan → servisleri keşfet → bağlantıyı kes akışını ve bir lisans notunu gösterir:
```dart
StreamBuilder<List<ScanResult>>(
  stream: FlutterBluePlus.scanResults,
  initialData: const [],
  builder: (context, snapshot) {
    final results = [...?snapshot.data]..sort((a, b) => b.rssi.compareTo(a.rssi));
    return ListView(children: [for (final r in results) _DeviceTile(result: r, ...)]);
  },
)

Future<void> _connect(BluetoothDevice device) async {
  await device.connect(license: fbpLicense, timeout: const Duration(seconds: 15));
  final services = await device.discoverServices();
  setState(() => _serviceCounts[device.remoteId] = services.length);
}
```

## Platform notları
- **Web:** `startScan` tarayıcının cihaz seçicisini açar (bir kullanıcı etkileşimiyle tetiklenmelidir). Olmayanlar:
  `adapterState`, `stopScan`, `turnOn`, `advName`, `mtu`, `readRssi`, bonding. Filtrelenmeyen servislere erişmek
  için `webOptionalServices` verilir.
- **iOS:** `remoteId` MAC adresi değil, uygulamaya özel rastgele bir UUID'dir. `turnOn` yoktur.
- **Android:** `requestMtu` (bağlanırken varsayılan 512); `autoConnect` için `mtu: null` gerekir.
- **Windows:** üçüncü parti bir package ile implement edilmiştir (`flutter_blue_plus_winrt`); cihaz orada test edilir.
- Gerçek donanım gerekir; emulator/simulator'larda BLE yoktur.

## Sorun giderme
| Sorun | Çözüm |
|---|---|
| `connect()` derlenmiyor | `license:` verilir (2.x) |
| `adapterState` `unauthorized` kalıyor (Android) | Permission reddedilmiş; uygulama ayarları açılır ([Sistem Ayarlarını Açma (app_settings)](app-settings.tr.md)) |
| Android ≤ 11'de tarama sonucu yok | Konum permission'ı + konum servisleri açık olmalı |
| Arka planda hiçbir şey bulunmuyor (iOS) | Arka plan taramaları `withServices` filtresi ister |
| Release build çöküyor (Android) | `com.jmx.flutter_blue_plus` için ProGuard keep kuralı |
