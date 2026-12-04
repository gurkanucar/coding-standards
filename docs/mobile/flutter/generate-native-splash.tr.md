# Native Splash Ekranı Üretme

[🇬🇧 English](generate-native-splash.md) | 🇹🇷 Türkçe

Native splash ekranı için [`flutter_native_splash`](https://pub.dev/packages/flutter_native_splash) kullanılır.
**Android, iOS, Web** desteklenir. Windows / macOS / Linux'ta native splash yoktur — pencere
doğrudan Flutter ile açılır (bkz. [Masaüstü](#masaüstü)).

Splash, [Uygulama İkonlarını Üretme](generate-app-icons.tr.md) adımındaki uygulama ikonunu yeniden kullanır.
Aşağıdaki örnekler `assets/icon/icon.png` dosyasını kullanır — 1254×1254, şeffaf arka plan, marka rengi `#1168E3`.

## Adımlar

### 1. Dependency ekle
```bash
flutter pub add flutter_native_splash
```
Normal dependency'dir (`dev:` değil) — `FlutterNativeSplash.preserve/remove` runtime'da çağrılır.

### 2. `pubspec.yaml` dosyasına config ekle
```yaml
flutter_native_splash:
  # ---------- Platforms ----------
  android: true
  ios: true
  web: true

  # ---------- Android <12, iOS, Web ----------
  color: "#FFFFFF"
  color_dark: "#121212"
  image: assets/icon/icon.png           # treated as 4x (xxxhdpi) → ~313dp canvas
  # image_dark: assets/icon/icon_dark.png   # only if the logo needs a dark variant (file must exist)

  # ---------- Android 12+ ----------
  android_12:
    color: "#FFFFFF"
    color_dark: "#121212"
    image: assets/icon/icon.png         # fits the circle mask as-is — see below
    # icon_background_color: "#1168E3"  # only if you want a filled circle behind the icon

  # ---------- Layout ----------
  android_gravity: center
  ios_content_mode: center
  web_image_mode: center
  fullscreen: false                     # true hides status bar (mobile only)
```

### 3. Üret
```bash
dart run flutter_native_splash:create
```
Değişen dosyalar:
- **Android:** `res/drawable*/launch_background.xml`, `res/drawable-*/splash.png`, `res/values*/styles.xml`, `values-v31/` (Android 12)
- **iOS:** `Runner/Assets.xcassets/LaunchImage.imageset`, `LaunchBackground.imageset`, `Base.lproj/LaunchScreen.storyboard`, `Info.plist`
- **Web:** `web/splash/img/*`, `web/index.html` (inline splash CSS + `<picture>`)

### 4. (İsteğe bağlı) Async init sırasında splash'i açık tut — `lib/main.dart`

Bu yapılmazsa splash, Flutter ilk frame'i çizdiğinde otomatik kaldırılır.
Sadece `main` içinde gerçek bir async başlangıç işi (DI, Firebase, local storage, auth kontrolü…) olduğunda eklenir:

```dart
import 'package:flutter/material.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';

Future<void> main() async {
  final widgetsBinding = WidgetsFlutterBinding.ensureInitialized();
  FlutterNativeSplash.preserve(widgetsBinding: widgetsBinding);

  // await initDependencies();
  // await Firebase.initializeApp();

  runApp(const MainApp());
  FlutterNativeSplash.remove();
}
```
- `remove()` her zaman çağrılır — hata yollarında da (`try/finally`); aksi halde uygulama splash'te takılı kalır.
- Burada yavaş network çağrıları beklenmez; bunun yerine uygulama içinde bir loading state gösterilir.

### 5. Doğrula
```bash
flutter run -d chrome     # hard refresh (Ctrl+Shift+R)
flutter run -d <android>  # cold start: uninstall or kill the app first
```
- Hot reload / hot restart native splash'i hiçbir zaman göstermez — tam bir cold start yapın.
- Android 12+: `flutter run`/Android Studio ile başlatıldığında splash görünmeyebilir;
  uygulamayı kapatıp launcher'dan açın.
- Dark mode'u test edin: cihazı koyu temaya alıp tekrar cold start yapın.

## Android 12 ikon boyutu gereksinimi

Android 12+ SplashScreen API'sini kullanır ve ikonu bir daireye kırpar:

| Mod | Canvas | Görünen daire | Oran |
|------|--------|----------------|-------|
| `icon_background_color` yok (yukarıdaki config) | 1152×1152 px | 768 px çap | %66,7 |
| `icon_background_color` var | 960×960 px | 640 px çap | %66,7 |

İkon yeniden kullanılmadan önce ölçülür. Bir `assets/icon/icon.png` için örnek ölçüm:

| | Değer |
|---|---|
| Canvas | 1254×1254, şeffaf |
| Logonun sınır kutusu | (290,292) – (962,964) → ~672 px |
| Merkezden en uzak opak piksel | 826 px çap = canvas'ın **%65,9**'u |

%65,9 < %66,7 → **yuvarlak köşeli kare logo ek padding olmadan maskeye sığar**, bu yüzden aynı
dosya hem `image` hem `android_12.image` için kullanılır. Pay küçüktür (1152'de ~5 px):
logo değişir veya büyürse tekrar kontrol edin ya da padding'li bir kopya oluşturun
(ör. logosu ortadaki %66'lık alanda olan `assets/icon/splash_android12.png`) ve
`android_12.image` değerini ona yönlendirin.

## Masaüstü

`flutter_native_splash` Windows / macOS / Linux'ta hiçbir şey yapmaz. Seçenekler:
- Olduğu gibi bırakmak — masaüstünde açılış hızlıdır; pencere ilk Flutter frame'ini gösterir.
- Async init sürerken Flutter seviyesinde bir splash (basit bir widget/route) göstermek.
- Windows: runner, pencereyi ilk frame'e kadar zaten göstermez
  (`windows/runner/flutter_window.cpp` → `SetNextFrameCallback`), bu yüzden beyaz bir yanıp sönme olmaz.

## Notlar
- Logo veya renkler her değiştiğinde `dart run flutter_native_splash:create` yeniden çalıştırılır.
- Tüm native değişiklikleri geri almak için: `dart run flutter_native_splash:remove`.
- Splash ile uygulama arasında yanıp sönme olmaması için `color`, uygulamanın ilk ekranı / `ThemeData`
  arka planıyla aynı tutulur.
- `android_12` ayrıca konfigüre edilmelidir; aksi halde Android 12+ launcher icon'unu
  varsayılan arka plan üzerinde gösterir.
- `android/`, `ios/`, `web/` altında üretilen dosyalar commit'lenir.
