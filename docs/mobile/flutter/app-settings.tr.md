# Sistem Uygulama Ayarlarını Açma

[🇬🇧 English](app-settings.md) | 🇹🇷 Türkçe

Uygulamalar, uygulamadan sistem ayar ekranlarına (uygulama bilgisi, bildirimler, Wi-Fi, konum, exact alarm'lar…)
geçmek için [`app_settings`](https://pub.dev/packages/app_settings) **9.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |

Desteklenmeyen platformlarda çağrı hata fırlatır (implementasyon yoktur); bu yüzden korunur (aşağıya bakın).

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add app_settings
```
- **Android:** kurulum gerekmez.
- **iOS (sadece CocoaPods + Objective-C projeleri):** `ios/Podfile` içinde `target 'Runner'` altına `use_frameworks!` eklenir.
  Swift projeleri (Flutter varsayılanı) ve Swift Package Manager için bir şey gerekmez.

### 2. Bir ayar ekranı aç
```dart
import 'package:app_settings/app_settings.dart';

AppSettings.openAppSettings();                                  // this app's settings page
AppSettings.openAppSettings(type: AppSettingsType.notification);
AppSettings.openAppSettings(type: AppSettingsType.wifi);
AppSettings.openAppSettings(type: AppSettingsType.location, asAnotherTask: true); // Android: separate task
```
Bir `type` mevcut platformda/işletim sistemi sürümünde yoksa **onun yerine genel uygulama ayarları açılır**.

Kullanışlı `AppSettingsType` değerleri:

| Tip | Açtığı ekran | Tipik sebep |
|---|---|---|
| `settings` (varsayılan) | Uygulama bilgisi / uygulama ayarları | Permission kalıcı olarak reddedilmiş |
| `notification` | Uygulamanın bildirim ayarları | Kullanıcı bildirim permission'ını reddetmiş |
| `alarm` | Alarmlar ve hatırlatıcılar (Android 12+) | [Yerel Bildirimler](local-notifications.tr.md) için exact alarm'lar |
| `appLocale` | Uygulamaya özel dil (Android 13+) | [Çoklu Dil Desteği (Localization)](localization.tr.md) ile kurulan dil |
| `location` | Konum servisleri | GPS kapalı |
| `wifi`, `bluetooth` | Wi-Fi / Bluetooth | Çevrimdışı, cihaz eşleştirme |
| `batteryOptimization` | Pil optimizasyonu | Arka plan işi sonlandırılıyor |

Tüm değerler: `accessibility, alarm, apn, appLocale, batteryOptimization, bluetooth, camera, dataRoaming, date,
developer, device, display, generalSettings, hotspot, internalStorage, location, lockAndPassword,
manageUnknownAppSources, nfc, notification, security, settings, sound, subscriptions, vpn, wifi, wireless`.

### 3. Android ayar panelleri (Android 10+)
Uygulamadan çıkmak yerine uygulamanın üzerinde açılan bir bottom sheet:
```dart
AppSettings.openAppSettingsPanel(AppSettingsPanelType.internetConnectivity);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.wifi);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.volume);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.nfc);
```
Sadece Android; Android 9 ve altında hiçbir şey yapmaz.

### 4. Desteklenmeyen platformları koru
```dart
static bool get isSupported =>
    !kIsWeb &&
    (defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS);

static bool get supportsPanels => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
```
Değer `false` ise butonlar devre dışı bırakılır (veya gizlenir).

## Tipik entegrasyon noktaları
- **Ayar kısayolları sayfası** (örneğin `lib/app_settings/app_settings_page.dart`): yaygın her tip için bir satır,
  ayrıca Android panelleri.
- **Bildirim permission'ı reddedildiğinde** (örneğin `notification_demo_section.dart` içinde): snackbar'da
  `AppSettingsType.notification` ekranını açan bir **Settings** action'ı bulunur:
  ```dart
  messenger.showSnackBar(
    SnackBar(
      content: Text(l10n.notificationPermissionDenied),
      action: AppSettingsPage.isSupported
          ? SnackBarAction(
              label: l10n.openSettings,
              onPressed: () => AppSettings.openAppSettings(type: AppSettingsType.notification),
            )
          : null,
    ),
  );
  ```
- **Bağlantı sayfası:** "Wi-Fi settings" butonu ([Bağlantı Durumu (Connectivity)](connectivity.tr.md)).

## Notlar
- Kullanıcı bir runtime permission'ı iki kez (Android) veya bir kez (iOS) reddettiğinde işletim sistemi bir daha sormaz;
  tek yol ayarları açmaktır. Kullanıcı oraya gönderilmeden önce *neden* gerektiği açıklanır.
- iOS'ta her uygulamanın tek bir ayar sayfası vardır; çoğu tip oraya düşer.
- Uygulama, kullanıcının ne değiştirdiğini anlayamaz. Uygulama ön plana döndüğünde permission'lar yeniden
  kontrol edilir (`AppLifecycleListener(onResume: ...)`).
