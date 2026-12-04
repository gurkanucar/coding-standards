# Open System App Settings

🇬🇧 English | [🇹🇷 Türkçe](app-settings.tr.md)

Apps use [`app_settings`](https://pub.dev/packages/app_settings) **9.x** to jump from the app to
system settings screens (app info, notifications, Wi-Fi, location, exact alarms…).

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |

On unsupported platforms the call throws (no implementation), so guard it (see below).

## Steps

### 1. Add dependency
```bash
flutter pub add app_settings
```
- **Android:** no setup.
- **iOS (CocoaPods + Objective-C projects only):** add `use_frameworks!` in `ios/Podfile` under `target 'Runner'`.
  Swift projects (the Flutter default) and Swift Package Manager need nothing.

### 2. Open a settings screen
```dart
import 'package:app_settings/app_settings.dart';

AppSettings.openAppSettings();                                  // this app's settings page
AppSettings.openAppSettings(type: AppSettingsType.notification);
AppSettings.openAppSettings(type: AppSettingsType.wifi);
AppSettings.openAppSettings(type: AppSettingsType.location, asAnotherTask: true); // Android: separate task
```
If a `type` is not available on the current platform/OS version, **the general app settings open instead**.

Useful `AppSettingsType` values:

| Type | Opens | Typical reason |
|---|---|---|
| `settings` (default) | App info / app settings | Permission permanently denied |
| `notification` | App notification settings | User denied notification permission |
| `alarm` | Alarms & reminders (Android 12+) | Exact alarms for [Local Notifications](local-notifications.md) |
| `appLocale` | Per-app language (Android 13+) | Language set up in [Localization](localization.md) |
| `location` | Location services | GPS off |
| `wifi`, `bluetooth` | Wi-Fi / Bluetooth | Offline, device pairing |
| `batteryOptimization` | Battery optimization | Background work killed |

All values: `accessibility, alarm, apn, appLocale, batteryOptimization, bluetooth, camera, dataRoaming, date,
developer, device, display, generalSettings, hotspot, internalStorage, location, lockAndPassword,
manageUnknownAppSources, nfc, notification, security, settings, sound, subscriptions, vpn, wifi, wireless`.

### 3. Android settings panels (Android 10+)
A bottom sheet over the app instead of leaving it:
```dart
AppSettings.openAppSettingsPanel(AppSettingsPanelType.internetConnectivity);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.wifi);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.volume);
AppSettings.openAppSettingsPanel(AppSettingsPanelType.nfc);
```
Android only; does nothing on Android 9 and lower.

### 4. Guard unsupported platforms
```dart
static bool get isSupported =>
    !kIsWeb &&
    (defaultTargetPlatform == TargetPlatform.android ||
        defaultTargetPlatform == TargetPlatform.iOS ||
        defaultTargetPlatform == TargetPlatform.macOS);

static bool get supportsPanels => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
```
Disable the buttons (or hide them) when `false`.

## Typical integration points
- **A settings shortcuts page** (for example `lib/app_settings/app_settings_page.dart`): one tile per common type,
  plus Android panels.
- **Notification permission denied** (for example in `notification_demo_section.dart`): the snackbar has a
  **Settings** action that opens `AppSettingsType.notification`:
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
- **Connectivity page:** a "Wi-Fi settings" button ([Connectivity](connectivity.md)).

## Notes
- Once a user denies a runtime permission twice (Android) or once (iOS), the OS does not ask again;
  opening settings is the only way. Explain *why* before sending users there.
- iOS only has one settings page per app; most types end up there.
- The app cannot detect what the user changed. Re-check permissions when the app resumes
  (`AppLifecycleListener(onResume: ...)`).
