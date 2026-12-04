# permission_handler ile Runtime Permission'lar

[🇬🇧 English](permission-handler.md) | 🇹🇷 Türkçe

Uygulamalar kamera, fotoğraflar, konum, bildirim, Bluetooth ve diğer permission'ları tek bir API ile kontrol etmek
ve istemek için [`permission_handler`](https://pub.dev/packages/permission_handler) **13.x** kullanır.

| Android | iOS | Windows | Web | macOS | Linux |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ⚠️ her zaman "granted" | ⚠️ sadece kamera, mikrofon, bildirim, konum | ❌ | ❌ |

Birçok plugin kendi permission'ını zaten kendisi ister (`image_picker`, `flutter_local_notifications`,
Android'de `flutter_blue_plus`). permission_handler, uygulamanın **önce kontrol etmesi, açıklama yapması ve
"kalıcı olarak reddedildi" durumunu** kendisinin yönetmesi gerektiğinde kullanılır.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add permission_handler
```

### 2. Android: istenen her permission'ı tanımla
Plugin'in manifest'i boştur. Her permission `android/app/src/main/AndroidManifest.xml` içinde tanımlanır, örneğin:
```xml
<uses-permission android:name="android.permission.CAMERA"/>
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES"/>                         <!-- Permission.photos, 13+ -->
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32"/>
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>
<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
<!-- POST_NOTIFICATIONS comes from flutter_local_notifications -->
```
Manifest'te olmayan bir permission dialog göstermeden her zaman `denied` döner.

`permission_handler_android` 14.1 **`compileSdk = 37`** ile derlenir. Android build'i hata verirse
[Sorun giderme](#sorun-giderme) bölümüne bakılır.

### 3. iOS: Info.plist key'leri + permission'ları native kodda aç
İstenen her permission için `ios/Runner/Info.plist` içinde bir kullanım açıklaması gerekir:
```xml
<key>NSCameraUsageDescription</key>
<string>Take a photo to compress and preview it.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>Pick a photo to compress and preview it.</string>
<key>NSLocationWhenInUseUsageDescription</key>
<string>Show how location permission requests work.</string>
<key>NSBluetoothAlwaysUsageDescription</key>
<string>Scan for and connect to nearby Bluetooth LE devices.</string>
```
Kullanılmayan permission'lar derlemeden çıkarılır (App Store, kullanım açıklaması olmadan API'lere referans veren
uygulamaları reddeder). Nasıl açılacakları iOS dependency yöneticisine bağlıdır:

**Swift Package Manager** (yeni Flutter projelerinde varsayılan): permission'lar yukarıdaki Info.plist
key'lerinden otomatik açılır. `notification` varsayılan olarak açıktır. Key'ler değiştikten sonra
`rm -rf ~/Library/Developer/Xcode/DerivedData` çalıştırılır ve yeniden build alınır. Xcode.app'ten build alırken
plist bulunamayabilir; bu durumda
`launchctl setenv PERMISSION_HANDLER_INFO_PLIST /absolute/path/ios/Runner/Info.plist` çalıştırılır.

**CocoaPods** (`ios/Podfile` varsa): `post_install` içine macro'lar eklenir:
```ruby
post_install do |installer|
  installer.pods_project.targets.each do |target|
    flutter_additional_ios_build_settings(target)
    target.build_configurations.each do |config|
      config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] ||= [
        '$(inherited)',
        'PERMISSION_CAMERA=1',
        'PERMISSION_PHOTOS=1',
        'PERMISSION_NOTIFICATIONS=1',
        'PERMISSION_LOCATION_WHENINUSE=1',
        'PERMISSION_BLUETOOTH=1',
      ]
    end
  end
end
```
Bu olmadan her kontrol `denied` döner ve dialog görünmez.

### 4. API
```dart
import 'package:permission_handler/permission_handler.dart';

final status = await Permission.camera.status;          // check, no dialog
if (status.isGranted) { /* use camera */ }

final result = await Permission.camera.request();       // shows the OS dialog (if allowed)
if (result.isPermanentlyDenied) {
  await openAppSettings();                              // only way out
}

final statuses = await [Permission.camera, Permission.photos].request();   // Map<Permission, PermissionStatus>

await Permission.locationWhenInUse.shouldShowRequestRationale;           // Android: explain first?
await Permission.location.serviceStatus;                                  // GPS on/off
```

| Status | Anlamı |
|---|---|
| `granted` | Verildi |
| `denied` | Henüz verilmedi / kullanıcı reddetti; tekrar istenebilir |
| `permanentlyDenied` | "Bir daha sorma" (Android) / bir kez reddedildi (iOS); dialog çıkmaz, ayarlar açılır |
| `restricted` | iOS: ebeveyn denetimi / MDM tarafından engellendi |
| `limited` | iOS: sadece seçilen fotoğraflar |
| `provisional` | iOS: geçici (sessiz) bildirimler |

permission_handler 13.0.2'den itibaren Android davranışı: **`status` hiçbir zaman `permanentlyDenied` dönmez**.
Bunu sadece `request()` döner ve dialog göstermeden hemen döner.

Hangi permission kullanılır:
- Fotoğraflar: `Permission.photos` (Android 13+ = `READ_MEDIA_IMAGES`); `Permission.storage` 13+'da her zaman reddedilir.
- Android 12+'da Bluetooth: `bluetoothScan`, `bluetoothConnect`. `Permission.bluetooth` iOS içindir.
- Bildirim: `Permission.notification` (Android 13+'da dialog gösterir; altında sadece ayarı raporlar).

### 5. Permission ekranı
Örneğin bir permission ekranı her permission'ın durumunu, bir "Request" butonunu, ayarlara kısayolu gösterir ve
uygulama öne geldiğinde yenilenir:
```dart
@override
void initState() {
  super.initState();
  _lifecycle = AppLifecycleListener(onResume: _refresh);   // back from system settings
  _refresh();
}

Future<void> _request(Permission permission) async {
  final status = await permission.request();
  setState(() => _statuses[permission] = status);
  if (status.isPermanentlyDenied) {
    messenger.showSnackBar(SnackBar(
      content: Text(l10n.permissionStatusPermanentlyDenied),
      action: SnackBarAction(label: l10n.openSettings, onPressed: openAppSettings),
    ));
  }
}
```
Permission listesi platforma göre oluşturulur:
```dart
static List<Permission> get permissions => [
  Permission.camera,
  if (!kIsWeb) Permission.photos,
  Permission.notification,
  kIsWeb ? Permission.location : Permission.locationWhenInUse,
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) ...[
    Permission.bluetoothScan,
    Permission.bluetoothConnect,
  ],
];
```

## İyi uygulamalar
1. Permission **bağlam içinde** istenir (kullanıcı "Fotoğraf çek"e dokunduğunda); hepsi uygulama açılışında istenmez.
2. `shouldShowRequestRationale` true ise OS dialog'undan önce açıklama yapılır; bir ya da iki şans vardır.
3. Her status ele alınır; asla `granted` varsayılmaz.
4. Uygulama öne geldiğinde tekrar kontrol edilir; kullanıcı permission'ları her an geri alabilir.

Bir araya getirildiğinde, bağlam içinde yapılan bir istek şu akışı izler:

```mermaid
flowchart TD
    T["Kullanıcı Fotoğraf çek'e dokunur"] --> S["Permission.camera.status"]
    S --> G{"status"}
    G -- granted --> U["Kamera kullanılır"]
    G -- denied --> R{"shouldShowRequestRationale?<br/>(Android)"}
    R -- evet --> E["Önce açıklama yapılır"]
    E --> Q["request()"]
    R -- hayır --> Q
    Q -- granted --> U
    Q -- denied --> D["denied: tekrar sorulabilir"]
    Q -- permanentlyDenied --> O["openAppSettings()"]
    G -- permanentlyDenied --> O
    O --> A["onResume: status tekrar kontrol edilir"]
    A --> S
```

## app_settings ile isim çakışması
İki package da "uygulama ayarlarını açabilir": permission_handler top-level bir `openAppSettings()` export eder,
app_settings ise `AppSettings.openAppSettings()` (static) kullanır; çakışma yoktur. Başka bir package da top-level
`openAppSettings` export ediyorsa `import 'package:permission_handler/permission_handler.dart' hide openAppSettings;`
ya da bir import prefix'i kullanılır.

## Platform notları
- **Windows:** `status`/`request` her zaman `granted` döner (sadece konum/Bluetooth için `serviceStatus` gerçektir).
  `openAppSettings` burada implement edilmemiştir (`MissingPluginException` fırlatır); buton gizlenir.
- **Web:** diğer permission'lar `UnsupportedError`/`UnimplementedError` fırlatır; `openAppSettings` `false` döner.
- **macOS / Linux:** implementasyon yoktur; platform kontrolüyle korunur (örneğin static bir
  `PermissionsPage.isSupported`).

## Sorun giderme
| Sorun | Çözüm |
|---|---|
| Her zaman `denied`, dialog yok (Android) | Permission `AndroidManifest.xml` içinde eksik |
| Her zaman `denied`, dialog yok (iOS) | Info.plist key'i eksik, ya da Podfile macro'ları eksik (CocoaPods) / DerivedData eski (SwiftPM) |
| `Dependency 'permission_handler_android' requires compileSdk 37` / "compileSdk of at least 37" | **Android SDK Platform 37** kurulur (Android Studio → SDK Manager) ve `android/app/build.gradle.kts` içinde `compileSdk = 37` ayarlanır |
| macOS/Linux'ta `MissingPluginException` | Desteklenmiyor; platforma göre korunur |
| Android 13+'da fotoğraflar reddediliyor | `storage` değil, `Permission.photos` + `READ_MEDIA_IMAGES` kullanılır |
