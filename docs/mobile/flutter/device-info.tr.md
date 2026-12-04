# Cihaz Bilgisi

[🇬🇧 English](device-info.md) | 🇹🇷 Türkçe

Uygulamalar cihaz modelini, işletim sistemi sürümünü, emülatör mü gerçek cihaz mı olduğunu ve tarayıcı
bilgisini okumak için [`device_info_plus`](https://pub.dev/packages/device_info_plus) **13.x** kullanır.

| Android | iOS | macOS | Web | Linux | Windows |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add device_info_plus
```
Native kurulum gerekmez. Gereksinimler: Flutter ≥ 3.38.1, Java 17, AGP ≥ 8.12.1, Kotlin 2.2+, iOS ≥ 13,
macOS ≥ 10.15.

### 2. Platform getter'ları
```dart
final plugin = DeviceInfoPlugin();

final android = await plugin.androidInfo;     // AndroidDeviceInfo
final ios = await plugin.iosInfo;             // IosDeviceInfo
final macOs = await plugin.macOsInfo;         // MacOsDeviceInfo
final windows = await plugin.windowsInfo;     // WindowsDeviceInfo
final linux = await plugin.linuxInfo;         // LinuxDeviceInfo
final web = await plugin.webBrowserInfo;      // WebBrowserInfo
final any = await plugin.deviceInfo;          // BaseDeviceInfo for the current platform
```
Sadece uygulamanın çalıştığı platformun getter'ı çağrılır; diğerleri hata fırlatır.

Kullanışlı alanlar:

| Platform | Alanlar |
|---|---|
| Android | `manufacturer`, `model`, `brand`, `version.release` ("14"), `version.sdkInt` (34), `isPhysicalDevice` |
| iOS | `modelName` ("iPhone 16"), `utsname.machine` ("iPhone17,3"), `systemName`, `systemVersion`, `isPhysicalDevice`, `isiOSAppOnMac` |
| macOS | `modelName`, `model`, `osRelease`, `arch`, `memorySize`, `computerName` |
| Windows | `productName`, `displayVersion` ("24H2"), `buildNumber`, `computerName`, `numberOfCores`, `systemMemoryInMegabytes` |
| Linux | `name`, `prettyName` ("Ubuntu 24.04 LTS"), `version` |
| Web | `browserName` (enum), `userAgent`, `platform` |

### 3. Servis — `lib/device_info/device_info_service.dart`

Plugin erişimi tek bir serviste tutulur. Servis her platformu tek bir `DeviceSummary` modeline dönüştürür
(Equatable, bkz. [equatable ile Değer Eşitliği](equatable.tr.md)):
```dart
class DeviceInfoService {
  DeviceInfoService({DeviceInfoPlugin? plugin}) : _plugin = plugin ?? DeviceInfoPlugin();

  final DeviceInfoPlugin _plugin;

  Future<DeviceSummary> summary() async {
    if (kIsWeb) {                                   // check web first: defaultTargetPlatform
      final web = await _plugin.webBrowserInfo;     // reports the host OS inside a browser
      return DeviceSummary(platform: 'Web', model: web.browserName.name, osVersion: web.platform ?? '-');
    }

    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        final android = await _plugin.androidInfo;
        return DeviceSummary(
          platform: 'Android',
          model: '${android.manufacturer} ${android.model}',
          osVersion: 'Android ${android.version.release} (API ${android.version.sdkInt})',
          isPhysicalDevice: android.isPhysicalDevice,
        );
      case TargetPlatform.iOS:
        final ios = await _plugin.iosInfo;
        return DeviceSummary(
          platform: 'iOS',
          model: ios.modelName,
          osVersion: '${ios.systemName} ${ios.systemVersion}',
          isPhysicalDevice: ios.isPhysicalDevice,
        );
      case TargetPlatform.macOS:
        final macOs = await _plugin.macOsInfo;
        return DeviceSummary(
          platform: 'macOS',
          model: macOs.modelName,
          osVersion: 'macOS ${macOs.osRelease}',
        );
      case TargetPlatform.windows:
        final windows = await _plugin.windowsInfo;
        return DeviceSummary(
          platform: 'Windows',
          model: windows.computerName,
          osVersion: '${windows.productName} ${windows.displayVersion} (build ${windows.buildNumber})',
        );
      case TargetPlatform.linux:
        final linux = await _plugin.linuxInfo;
        return DeviceSummary(
          platform: 'Linux',
          model: linux.name,
          osVersion: linux.prettyName,
        );
      case TargetPlatform.fuchsia:
        return const DeviceSummary(platform: 'Fuchsia', model: '-', osVersion: '-');
    }
  }

  /// Everything the plugin knows (debugging / crash reports). Not JSON-safe.
  Future<Map<String, dynamic>> rawData() async => (await _plugin.deviceInfo).data;
}
```

### 4. Sayfa — `lib/device_info/device_info_page.dart`
Bir sayfa (örneğin `DeviceInfoPage`) `FutureBuilder` ile özet listesini ve açılıp kapanan "All data"
listesini gösterir.

`Future` bir kez oluşturulur (`late final _future = _load();`), asla `build` içinde oluşturulmaz;
aksi halde her rebuild yeni bir platform çağrısı başlatır.

## Yaygın kullanımlar
- Hata raporları / analytics ile birlikte `model` + işletim sistemi sürümü gönderilir.
- İşletim sistemi sürümüne göre özellik açma/kapama:
  ```dart
  final android = await DeviceInfoPlugin().androidInfo;
  if (android.version.sdkInt >= 33) { /* Android 13+: runtime notification permission */ }
  ```
- Sadece debug'a özel özellikler emülatörde gizlenir: `isPhysicalDevice == false`.

## Notlar
- **Android seri numarası** (`serialNumber`), uygulama Android'in
  [ayrıcalıklı gereksinimlerini](https://developer.android.com/reference/android/os/Build#getSerial()) karşılamıyorsa `unknown` döner. ID olarak kullanılmaz.
- **iOS `name`** (kullanıcının verdiği cihaz adı) iOS 16+ üzerinde
  `com.apple.developer.device-information.user-assigned-device-name` entitlement'ını gerektirir;
  yoksa sadece "iPhone"/"iPad" döner.
- **Windows 11** `buildNumber >= 22000` ile anlaşılır. `productName` parse edilmez.
- **Web** gerçek cihaz modelini göremez; sadece tarayıcıyı / user agent'ı görür.
- Bu plugin'de **kalıcı, benzersiz bir cihaz ID'si yoktur** (gizlilik için bilinçli olarak).
  Kurulum ID'si gerekiyorsa bir UUID üretilip saklanır.
- Sonuçlar her `DeviceInfoPlugin` instance'ı için cache'lenir.
- Widget testlerinde platform channel yoktur. Widget testlerinde plugin çağrılmaz; bunun yerine
  dönüştürme mantığı veya `DeviceSummary` modeli test edilir (örneğin `test/equatable_test.dart` içinde).
