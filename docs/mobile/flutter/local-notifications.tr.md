# Yerel Bildirimler

[🇬🇧 English](local-notifications.md) | 🇹🇷 Türkçe

Uygulamalar [`flutter_local_notifications`](https://pub.dev/packages/flutter_local_notifications) **22.x** kullanır
(zamanlama için ek olarak [`timezone`](https://pub.dev/packages/timezone) ve [`flutter_timezone`](https://pub.dev/packages/flutter_timezone)).

> v22 her yerde **named parameter** kullanır: `initialize(settings: ...)`, `show(id: ..., title: ...)`,
> `zonedSchedule(id: ..., scheduledDate: ...)`, `cancel(id: ...)`.
> İnternetteki eski örnekler (`show(0, 'title', 'body', details)`) derlenmez.

## Platform desteği

| Özellik | Android | iOS | macOS | Windows | Linux | Web |
|---|---|---|---|---|---|---|
| Hemen göster | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (kullanıcının başlattığı permission isteğinden sonra) |
| Zamanla (`zonedSchedule`) | ✅ | ✅ (en fazla 64 bekleyen) | ✅ | ✅ | ❌ `UnimplementedError` | ❌ `UnsupportedError` |
| Belirli tarih ve saatte alarm | ✅ (exact alarm permission gerekir) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Tekrarla (`periodicallyShow`) | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| `cancel` / aktif bildirimler | ✅ | ✅ | ✅ | ⚠️ sadece MSIX paketli uygulamalar | ✅ | ✅ |
| Runtime permission | Android 13+ | ✅ | ✅ | – | – | ✅ (sadece bir tıklamadan) |

## Adımlar

### 1. Dependency'leri ekle

```bash
flutter pub add flutter_local_notifications timezone flutter_timezone
```

`timezone` zaten transitive bir dependency'dir ama doğrudan eklenir: uygulama onu import eder
(`depend_on_referenced_packages` lint'i).

### 2. Android

**a) `android/app/build.gradle.kts`: core library desugaring (zorunlu):**

```kotlin
android {
    compileSdk = flutter.compileSdkVersion   // 36 in Flutter 3.47 — plugin needs ≥ 35

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
```

- Plugin README'sindeki `multiDexEnabled` gerekmez: Flutter'ın `minSdk` değeri 24'tür (multidex 21'den beri yerleşiktir).

**b) `android/app/src/main/AndroidManifest.xml`: sadece zamanlanmış bildirimler için:**

```xml
<manifest ...>
    <!-- POST_NOTIFICATIONS + VIBRATE are added by the plugin itself -->
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED"/>
    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM"/>

    <application ...>
        <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationReceiver" />
        <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationBootReceiver">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED"/>
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED"/>
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
                <action android:name="com.htc.intent.action.QUICKBOOT_POWERON"/>
            </intent-filter>
        </receiver>
        ...
    </application>
</manifest>
```

- `SCHEDULE_EXACT_ALARM` **Android 14+'ta varsayılan olarak verilmez**. Servis
  `canScheduleExactNotifications()` ile kontrol eder ve `inexactAllowWhileIdle`'a düşer (işletim sistemi geciktirebilir).
  Kullanıcıdan istemek için `requestExactAlarmsPermission()` çağrılır (sistem ayarlarını açar).
- Uygulama bir çalar saat / takvim değilse `USE_EXACT_ALARM` kullanılmaz: Google Play bunu kısıtlar.
- Diğer özellikler ek kayıt ister (action'lar → `ActionBroadcastReceiver`, full-screen intent,
  foreground service, DnD): plugin README'sine bakın.

**c) Bildirim ikonu: `android/app/src/main/res/drawable/ic_notification.xml`:**

Şeffaf arka plan üzerinde beyaz siluet (Android ikonu renklendirir; renkli bir launcher icon beyaz kare olarak görünür).
Vektör bir ikon kullanılır (örneğin bir zil). Android Studio → *New → Image Asset → Notification Icons* ile
oluşturulur. `AndroidInitializationSettings('ic_notification')` içinde adıyla referans verilir.

**d) İkonu release build'lerde koru: `android/app/src/main/res/raw/keep.xml`:**

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools"
    tools:keep="@drawable/ic_notification" />
```

Bu dosya olmazsa R8 resource shrinking ikonu silebilir → bildirimler release'te sessizce başarısız olur.
Plugin v19'dan beri ProGuard kuralı gerekmez.

### 3. iOS: `ios/Runner/AppDelegate.swift`

UIScene / implicit engine şablonunu (`FlutterImplicitEngineDelegate`) kullanan uygulamalar için:

```swift
import Flutter
import UIKit
import flutter_local_notifications

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self as UNUserNotificationCenterDelegate
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    FlutterLocalNotificationsPlugin.setPluginRegistrantCallback { (registry) in
      GeneratedPluginRegistrant.register(with: registry)
    }
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }
}
```

- Delegate satırı, tıklama callback'leri ve uygulama ön plandayken bildirim göstermek için gereklidir.
- `setPluginRegistrantCallback` sadece bildirim action'ları (background isolate) için gerekir ama zararsızdır.

### 4. macOS / Windows / Linux / Web

- **macOS:** native değişiklik yok.
- **Windows:** projede değişiklik yok ama **build makinesinde Visual Studio "C++ ATL" bileşeni gerekir**:
  aşağıdaki [Windows: C++ ATL kurulumu](#windows-c-atl-kurulumu-build-için-zorunlu) bölümüne bakın.
  `WindowsInitializationSettings` için `appName`, `appUserModelId` ve uygulama başına **benzersiz bir GUID** gerekir
  (PowerShell'de `[guid]::NewGuid()`). MSIX paketlemesi olmadan `cancel` hiçbir şey yapmaz.
- **Linux:** native değişiklik yok. `defaultActionName` zorunludur. Zamanlama yok.
- **Web:** HTML/JS değişikliği yok. Permission **sadece** bir kullanıcı hareketinden (buton tıklaması) istenebilir:
  sayfa yüklenirken istemek, sitenin tarayıcı tarafından kalıcı olarak engellenmesine yol açabilir.

### Windows: C++ ATL kurulumu (build için zorunlu)

`flutter_local_notifications_windows`, `atlbase.h` içeren native C++ kodu derler.
Visual Studio / Build Tools **ATL'yi varsayılan olarak kurmaz** (tek başına "Desktop development with C++" workload'u
yetmez), bu yüzden ilk Windows build'i şu hatayla başarısız olur:

```text
plugin.cpp(5,10): error C1083: Cannot open include file: 'atlbase.h': No such file or directory
```

Bu, makine başına bir kerelik bir kurulumdur (Windows için build alan her geliştirici ve her CI agent'ı).

**ATL kurulu mu kontrol et:**

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -products * -requires Microsoft.VisualStudio.Component.VC.ATL -property installationPath
```

Kurulum yolunu yazdırırsa → kurulu. Hiçbir şey yazdırmazsa → kurulu değil.

**Seçenek A: Visual Studio Installer (arayüz):**

1. Başlat menüsü → **Visual Studio Installer**
2. **Visual Studio Build Tools 2022** (veya Visual Studio 2022) yanında → **Modify**
3. **Individual components** sekmesi → `ATL` ara
4. **C++ ATL for latest v143 build tools (x86 & x64)** seçeneğini işaretle
5. **Modify** (sağ alt) ve bitmesini bekle

**Seçenek B: komut satırı (Yönetici olarak PowerShell), TEK satır olarak yapıştır:**

```powershell
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\setup.exe" modify --installPath "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools" --add Microsoft.VisualStudio.Component.VC.ATL --passive
```

- Build Tools yerine Visual Studio kullanılıyorsa `--installPath` değiştirilir
  (örn. `C:\Program Files\Microsoft Visual Studio\2022\Community`). Yol şu komutla bulunur:
  `vswhere.exe -products * -property installationPath`.
- Önce açık olan Visual Studio Installer pencereleri kapatılır: aynı anda sadece bir installer çalışabilir.
- Yapıştırırken komut birden fazla satıra bölünmez: sondaki `` ` `` eksik kalırsa `setup.exe` argümansız başlar
  (installer arayüzünü açar) ve ardından
  `modify : The term 'modify' is not recognized` hatasıyla başarısız olur.

**Sonra yeniden build al:**

```bash
flutter clean
flutter run -d windows
```

### 5. Servis: `lib/notifications/notification_service.dart`

Tüm plugin çağrıları tek bir serviste tutulur. Ana parçalar:

```dart
class NotificationService {
  NotificationService._();
  static final instance = NotificationService._();

  final _plugin = FlutterLocalNotificationsPlugin();
  final tappedPayload = ValueNotifier<String?>(null);

  bool get supportsScheduling => !kIsWeb && defaultTargetPlatform != TargetPlatform.linux;

  Future<void> init() async {
    // 1. Time zones (needed for zonedSchedule)
    tz.initializeTimeZones();                                   // package:timezone/data/latest_all.dart
    final timezone = await FlutterTimezone.getLocalTimezone();  // v5 returns TimezoneInfo
    tz.setLocalLocation(tz.getLocation(timezone.identifier));   // wrap in try/catch → falls back to UTC

    // 2. Plugin — don't request permissions here; do it from a user action
    final darwin = DarwinInitializationSettings(
      requestAlertPermission: false,
      requestBadgePermission: false,
      requestSoundPermission: false,
    );
    await _plugin.initialize(
      settings: InitializationSettings(
        android: const AndroidInitializationSettings('ic_notification'),
        iOS: darwin,
        macOS: darwin,
        linux: const LinuxInitializationSettings(defaultActionName: 'Open'),
        windows: const WindowsInitializationSettings(
          appName: 'My App',
          appUserModelId: 'com.example.myapp',
          guid: '00000000-0000-0000-0000-000000000000',  // replace: generate once per app with [guid]::NewGuid()
        ),
        web: const WebInitializationSettings(),
      ),
      onDidReceiveNotificationResponse: (response) => tappedPayload.value = response.payload,
    );

    // 3. App opened by tapping a notification (callback above only fires while running)
    final launch = await _plugin.getNotificationAppLaunchDetails();
    if (launch?.didNotificationLaunchApp ?? false) {
      tappedPayload.value = launch!.notificationResponse?.payload;
    }
  }
}
```

- Uygulamanın çalıştığı her platformun ayarları `InitializationSettings` içinde **olmak zorundadır**; aksi halde
  `initialize` runtime'da `ArgumentError` fırlatır.

**Permission'lar** (platforma özel implementasyon üzerinden):

```dart
// Web
final web = _plugin.resolvePlatformSpecificImplementation<WebFlutterLocalNotificationsPlugin>();
await web?.requestNotificationsPermission();          // only inside onPressed!
// Android 13+
await _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
    ?.requestNotificationsPermission();
// iOS (macOS: MacOSFlutterLocalNotificationsPlugin)
await _plugin.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>()
    ?.requestPermissions(alert: true, badge: true, sound: true);
// Windows / Linux: nothing to request
```

**Hemen göster:**

```dart
await _plugin.show(
  id: id,
  title: title,
  body: body,
  payload: payload,
  notificationDetails: NotificationDetails(
    android: AndroidNotificationDetails(
      'general',            // channel id — never change after release
      channelName,          // shown in system settings (localized)
      importance: Importance.high,   // high = heads-up popup
      priority: Priority.high,
    ),
  ),
);
```

- Aynı `id` → mevcut bildirimin yerine geçer. Ayrı bildirimler için benzersiz id'ler kullanılır.
- Android 8+: ses/titreşim/önem derecesi **channel'a** aittir ve channel oluşturulduktan sonra değişmez:
  yeni bir channel id kullanılır (veya geliştirme sırasında uygulama yeniden kurulur).

**Zamanla:**

```dart
await _plugin.zonedSchedule(
  id: id,
  title: title,
  body: body,
  scheduledDate: tz.TZDateTime.now(tz.local).add(const Duration(seconds: 5)),
  notificationDetails: details,
  androidScheduleMode: canScheduleExact
      ? AndroidScheduleMode.exactAllowWhileIdle
      : AndroidScheduleMode.inexactAllowWhileIdle,
  // matchDateTimeComponents: DateTimeComponents.time,  // repeat daily at that time
);
```

**Belirli bir tarih ve saatte alarm** (örn. "20 Eylül 2026 saat 07:30'da çal"):

Alarmlar için **ayrı bir channel** kullanılır: Android, bir channel'ın ses/önem ayarını ilk oluşturulduğunda kilitler,
bu yüzden `general` channel'ını yeniden kullanmak onu sonradan daha yüksek sesli yapamaz.

```dart
Future<bool> scheduleAlarm({
  required DateTime at,          // local date & time picked by the user
  required String title,
  required String body,
  required String channelName,
  String? payload,
}) async {
  if (!at.isAfter(DateTime.now())) {
    throw ArgumentError.value(at, 'at', 'must be in the future');
  }

  final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
  final exact = android == null || (await android.canScheduleExactNotifications() ?? false);

  await _plugin.zonedSchedule(
    // same minute → same id → replaces the previous alarm for that minute
    id: (at.millisecondsSinceEpoch ~/ Duration.millisecondsPerMinute) & 0x7FFFFFFF,
    title: title,
    body: body,
    payload: payload,
    scheduledDate: tz.TZDateTime.from(at, tz.local),   // same instant as `at`
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        'alarm',
        channelName,
        importance: Importance.max,
        priority: Priority.max,
        category: AndroidNotificationCategory.alarm,
        audioAttributesUsage: AudioAttributesUsage.alarm,   // alarm volume stream
      ),
    ),
    androidScheduleMode: exact
        ? AndroidScheduleMode.alarmClock                   // exact, even in Doze
        : AndroidScheduleMode.inexactAllowWhileIdle,       // fallback, OS may delay
  );
  return exact;
}
```

Önce exact alarm permission'ı istenir (Android 12+; *Ayarlar → Alarmlar ve hatırlatıcılar* ekranını açar):

```dart
Future<bool> requestExactAlarmPermission() async {
  final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
  if (android == null) return true;
  if (await android.canScheduleExactNotifications() ?? false) return true;

  await android.requestExactAlarmsPermission();
  return await android.canScheduleExactNotifications() ?? false;
}
```

Arayüzde tarih + saat seçimi (örneğin `notification_section.dart` içinde):

```dart
final date = await showDatePicker(
  context: context,
  initialDate: now,
  firstDate: DateUtils.dateOnly(now),
  lastDate: now.add(const Duration(days: 365)),
);
if (date == null || !context.mounted) return;

final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(now));
if (time == null) return;

final at = DateTime(date.year, date.month, date.day, time.hour, time.minute);
await service.requestPermission();
await service.requestExactAlarmPermission();
final exact = await service.scheduleAlarm(at: at, title: ..., body: ..., channelName: ...);
```

| Android schedule mode | Tam zamanında mı? | Doze'da tetiklenir mi? | Permission |
|---|---|---|---|
| `alarmClock` | ✅ | ✅ (status bar'da alarm ikonu gösterir) | `SCHEDULE_EXACT_ALARM` verilmiş |
| `exactAllowWhileIdle` | ✅ | ✅ | `SCHEDULE_EXACT_ALARM` verilmiş |
| `exact` | ✅ | ❌ | `SCHEDULE_EXACT_ALARM` verilmiş |
| `inexactAllowWhileIdle` | ❌ (dakikalarca gecikebilir) | ✅ | yok |
| `inexact` | ❌ | ❌ | yok |

- **Android 14+:** `SCHEDULE_EXACT_ALARM` yeni kurulumlarda **varsayılan olarak kapalıdır**. Kullanıcı bu izni geri alırsa
  Android uygulamanın **tüm exact alarmlarını iptal eder**: uygulama açılırken alarmlar yeniden zamanlanır.
- Seçilen `DateTime` yerel duvar saatidir; `TZDateTime.from(at, tz.local)` aynı anı korur,
  bu yüzden `tz.local` UTC'ye düşmüş olsa bile sonuç doğrudur.
- Tekrarlayan alarm: `matchDateTimeComponents: DateTimeComponents.time` (her gün aynı saatte) veya
  `DateTimeComponents.dayOfWeekAndTime` (her hafta) verilir.
- Bildirim gerçek bir çalar saat ekranı değildir. Kilit ekranı üzerinde tam ekran alarm için
  `USE_FULL_SCREEN_INTENT`, `fullScreenIntent: true` ve activity üzerinde `showWhenLocked`/`turnScreenOn` eklenir
  (plugin README'sindeki "Full-screen intent notifications" bölümüne bakın). Google Play buna sadece alarm/arama uygulamalarında izin verir.
- iOS: en fazla **64 bekleyen** bildirim; alarmlar cihazın sessiz anahtarına / Odak moduna uyar.

### 6. `lib/main.dart` içinde başlat

```dart
Future<void> main() async {
  final widgetsBinding = WidgetsFlutterBinding.ensureInitialized();
  FlutterNativeSplash.preserve(widgetsBinding: widgetsBinding);

  try {
    await NotificationService.instance.init();
  } catch (error, stackTrace) {
    // e.g. browser without Notification / Service Worker support — app still starts
    debugPrint('Notification init failed: $error\n$stackTrace');
  }

  runApp(const MainApp());
  FlutterNativeSplash.remove();
}
```

- Başarısız bir bildirim başlatması uygulamanın açılmasını asla engellemez.

### 7. Yerelleştirilmiş metinler

Bildirim metinleri ARB dosyalarından gelir (her `app_<locale>.arb`, örn. `app_en.arb` ve `app_tr.arb`, aynı yapıda:
bkz. [Yerelleştirme](localization.tr.md)). Örnek anahtarlar: `notifications`, `notificationChannelName`,
`showNotification`, `scheduleNotification`, `cancelNotifications`, `notificationTitle`, `notificationBody`,
`notificationScheduled`, `notificationPermissionDenied`, `schedulingNotSupported`, `lastTappedNotification`,
`setAlarm`, `alarmChannelName`, `alarmTitle`, `alarmBody`, `alarmScheduled`, `alarmTimeInPast`, `alarmInexact`.

Servis zaten yerelleştirilmiş metinleri (`title`, `body`, `channelName`) alır: servisin `BuildContext`'i yoktur.
Zamanlanmış bildirimler, zamanlandıkları dilde kalır.

### 8. Arayüz: `lib/notifications/notification_section.dart`

Bir bildirim bölümü (örneğin ana sayfanın en altında) şunları sunar:

- **Bildirim göster** → permission ister → `show`
- **5 saniye sonra zamanla** → permission ister → `schedule` (web/Linux'ta devre dışı)
- **Tarih ve saatte alarm kur** → tarih seçici → saat seçici → permission → exact alarm permission (Android)
  → `scheduleAlarm` (web/Linux'ta devre dışı)
- **Tümünü iptal et** → `cancelAll`
- Son tıklanan bildirimin payload'unu gösterir

`ScaffoldMessenger.of(context)` ve `context.l10n`, `await`'ten **önce** alınır (async boşluklar arasında `BuildContext` kullanılmaz).

### 9. Testler

Plugin çağrıları gerçek bir platform ister: widget testlerinde platform channel yoktur, bu yüzden sadece arayüz test edilir
(örneğin `test/notifications_test.dart`). Test edilen widget'lardan `NotificationService.instance.init()` çağrılmaz.

## Doğrulama

```bash
flutter run -d windows   # Show → toast in the bottom-right; Schedule → after 5 s
flutter run -d chrome    # click Show → browser permission prompt → notification
flutter run -d <android> # Android 13+: permission dialog on first tap
```

- Android: zamanlanmış bildirimler, uygulama arka plandayken **ve** tamamen kapatılmışken test edilir.
  Bazı üreticiler (Xiaomi, Huawei, Samsung…) arka plandaki uygulamaları öldürür: bkz. https://dontkillmyapp.com.
- iOS: `AppDelegate.swift` içindeki delegate satırı yoksa, uygulama ön plandayken simulator'da bildirimler görünmez.
- Web: `localhost` güvenli bağlam (secure context) sayılır; production HTTPS üzerinden sunulmalıdır.

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| `Dependency ':flutter_local_notifications' requires core library desugaring` | Adım 2a |
| Windows build: `Cannot open include file: 'atlbase.h'` | **C++ ATL for latest v143 build tools (x86 & x64)** kurulur: bkz. [Windows: C++ ATL kurulumu](#windows-c-atl-kurulumu-build-için-zorunlu), ardından `flutter clean` |
| `modify : The term 'modify' is not recognized` (VS installer komutu) | Komut satırlara bölünmüş: tek satır olarak yapıştırılır; önce açtığı installer penceresi kapatılır |
| Android build: `this and base files have different roots` (Kotlin incremental cache'leri) | Pub cache ve proje farklı sürücülerde (örn. `C:` ve `D:`) → `android/gradle.properties` dosyasına `kotlin.incremental=false` eklenir, ardından `flutter clean` |
| Android'de bildirim görünmüyor, hata yok | `ic_notification` drawable'ı eksik/geçersiz, permission reddedilmiş ya da channel önem derecesi çok düşük |
| Debug'da çalışıyor, release'te çalışmıyor (Android) | `keep.xml` eksik (adım 2d) |
| Android 14+'ta zamanlanmış bildirim / alarm gecikiyor | Exact alarm permission verilmemiş → inexact mod. Ayarlar → Uygulamalar → *uygulama* → **Alarmlar ve hatırlatıcılar** → izin ver, sonra alarm yeniden kurulur |
| Permission değiştikten sonra alarmlar kayboldu | "Alarmlar ve hatırlatıcılar" izninin geri alınması tüm exact alarmları iptal eder: uygulama açılışında yeniden zamanlanır |
| Yeniden başlatmadan sonra zamanlanmış bildirimler gitti | `RECEIVE_BOOT_COMPLETED` + boot receiver eksik |
| Android build uyarısı: `plugins that apply Kotlin Gradle Plugin (KGP): flutter_timezone` | Sadece uyarı (plugin henüz Built-in Kotlin'e geçmedi); build yine başarılı olur. Geçiş yapılmış bir sürüm çıkınca `flutter_timezone` yükseltilir |
| `initialize` sırasında `ArgumentError` | Mevcut platformun ayarları verilmemiş |
| `zonedSchedule` sırasında `UnimplementedError` / `UnsupportedError` | Linux / web: `supportsScheduling` kontrol edilir |
| `LocationNotFoundException` | Saat dilimi tanımlayıcısı `timezone` tarafından bilinmiyor: yakalanır ve UTC'ye düşülür |
| Web: permission penceresi hiç çıkmıyor | Sayfa yüklenirken istenmiş ya da site tarayıcı ayarlarında engellenmiş |
| Windows: `cancel` hiçbir şey yapmıyor | Uygulama MSIX paketli değil (işletim sistemi kısıtı) |
| `show(0, 'title', ...)` derlenmiyor | v22 named parameter'ları: `show(id: 0, title: ...)` |
