# Çalıştırma ve Build

[🇬🇧 English](run-and-build.md) | 🇹🇷 Türkçe

- [1. Cihazlar](#1-cihazlar)
- [2. Çalıştırma](#2-çalıştırma)
- [3. Environment'lar (dev / staging / prod)](#3-environmentlar-dev--staging--prod)
- [4. Build](#4-build)
- [5. Versiyonlama](#5-versiyonlama)
- [6. Release imzalama](#6-release-imzalama)
- [7. Obfuscation ve semboller](#7-obfuscation-ve-semboller)
- [8. pubspec.yaml içinde proje script'leri](#8-pubspecyaml-içinde-proje-scriptleri)
- [9. CI örneği](#9-ci-örneği)
- [Sorun giderme](#sorun-giderme)

**Özet**: aşağıdaki her komut `pubspec.yaml` üzerinden kısa bir komut olarak da çalışır ([8](#8-pubspecyaml-içinde-proje-scriptleri)):

```bash
dart run rps ls                       # list commands
dart run rps start dev -d windows     # run with env/dev.json
dart run rps build apk staging        # codegen + l10n + build with env/staging.json
dart run rps check                    # codegen + analyze + test
```

---

## 1. Cihazlar

```bash
flutter devices
```

```text
SM A165F (mobile) • RZ8N1234ABC • android-arm64  • Android 14 (API 34)
Windows (desktop) • windows     • windows-x64    • Microsoft Windows
Chrome (web)      • chrome      • web-javascript • Google Chrome
Edge (web)        • edge        • web-javascript • Microsoft Edge
```

Sütunlar: **ad** • **id** • platform • işletim sistemi.

`-d` bir cihazın **id**'siyle ya da **adının** başıyla eşleşir, platform adıyla değil:

```bash
flutter run -d windows        # id
flutter run -d RZ8N1234ABC    # Android phone by id
flutter run -d "SM A165F"     # same phone by name
flutter run -d all            # every connected device
```

❌ `flutter run -d android` → `No supported devices found with name or id matching 'android'`.

## 2. Çalıştırma

Her zaman bir environment dosyası verilir (bkz. [3](#3-environmentlar-dev--staging--prod)):

```bash
flutter run -d windows --dart-define-from-file=env/dev.json
dart run rps start dev -d windows          # same, via pubspec script
```

| Platform | Komut | Host OS | Gereksinimler |
|---|---|---|---|
| Windows | `-d windows` | Windows | VS Build Tools "Desktop development with C++" + **C++ ATL** ([Yerel Bildirimler](local-notifications.tr.md#windows-c-atl-kurulumu-build-için-zorunlu)), pdfrx için **Developer Mode** ([pdfrx](pdfrx.tr.md)) |
| Web | `-d chrome` / `-d edge` | herhangi | Chrome veya Edge |
| Android | `-d <device-id>` | herhangi | Android SDK (Platform 37) + lisanslar, USB debugging |
| macOS | `-d macos` | macOS | Xcode |
| iOS | `-d <simulator-or-iphone>` | macOS | Xcode; gerçek cihazlar için signing team |
| Linux | `-d linux` | Linux | `clang cmake ninja-build pkg-config libgtk-3-dev libsecret-1-dev` |

Eksikleri `flutter doctor -v` gösterir.

### Windows

- Pencereyi kapatmak session'ı bitirir → `Lost connection to device.` (normaldir).
- Windows ve Android build'leri **tek tek** alınır: paralel build'ler dosyaları kilitler.

### Web

```bash
dart run rps start dev -d chrome
flutter run -d web-server --web-port 8080 --dart-define-from-file=env/dev.json   # open http://localhost:8080
```

`web/index.html`, ikonlar veya manifest değiştikten sonra hard refresh (`Ctrl+Shift+R`) yapılır.

### Android (USB)

1. Telefon: **Ayarlar → Telefon hakkında → Yazılım bilgileri → "Yapım numarası"na 7 kez dokun** (Samsung).
2. **Geliştirici seçenekleri → USB hata ayıklama** → açık.
3. Bağla, kilidi aç, **"USB hata ayıklamaya izin verilsin mi?"** sorusunu onayla.
4. `adb devices` → `device` (`unauthorized` değil), ardından `dart run rps start dev -d <id>`.

Kablosuz (Android 11+): *Geliştirici seçenekleri → Kablosuz hata ayıklama → Eşleştirme koduyla eşleştir* → `adb pair <ip>:<port>`,
`adb connect <ip>:<port>`. Emulator: `flutter emulators --launch <id>`.

### iOS (Mac)

`open -a Simulator` → `dart run rps start dev -d "iPhone 16"`. Gerçek cihaz: Xcode → *Runner → Signing & Capabilities →
Team*, iPhone'da *Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu*, ilk kurulumdan sonra sertifikaya güvenilir.

### Modlar ve tuşlar

| Mod | Komut | Kullanım |
|---|---|---|
| Debug (varsayılan) | `flutter run` | Hot reload, assert'ler |
| Profile | `flutter run --profile` | DevTools ile performans (sadece gerçek cihazlar) |
| Release | `flutter run --release` | Gerçek hız/boyut, debug yok |

| Tuş | İşlem |
|---|---|
| `r` | Hot reload (state korunur) |
| `R` | Hot restart (`main` yeniden çalışır) |
| `q` | Çık |
| `d` | Ayrıl (uygulama çalışmaya devam eder) |

`pubspec.yaml`, `l10n.yaml`, native dosyalar, **env dosyaları** veya Hive/Drift modelleri değiştikten sonra uygulama
durdurulup yeniden çalıştırılır (`dart run rps gen` kodu + yerelleştirmeleri yeniden üretir).

---

## 3. Environment'lar (dev / staging / prod)

Konfigürasyon **build zamanında** `--dart-define-from-file` ile verilir ve `const fromEnvironment` ile okunur.
Tek kod tabanı; environment'lar arasında kod değişikliği yok.

```mermaid
flowchart LR
    F["env/dev.json<br/>env/staging.json<br/>env/prod.json"] -->|"--dart-define-from-file"| B["flutter run / build"]
    D["--dart-define=KEY=value<br/>aynı key'i override eder"] --> B
    B --> X["Değerler binary'ye derlenir"]
    X --> A["AppEnvironment<br/>const fromEnvironment"]
    A --> U["Dio baseUrl, logging, Sentry"]
```

### Dosyalar: `env/`

| Dosya | Commit edilir mi | İçerik |
|---|---|---|
| `env/dev.json` | ✅ | dev API, loglama açık |
| `env/staging.json` | ✅ | staging API |
| `env/prod.example.json` | ✅ | prod için şablon |
| `env/prod.json` | ❌ `.gitignore` | gerçek prod değerleri: örnek dosya yerelde kopyalanır ya da CI'da oluşturulur |
| `env/*.local.json` | ❌ `.gitignore` | kişisel override'lar |

```json
{
  "APP_FLAVOR": "staging",
  "API_BASE_URL": "https://staging.api.example.com",
  "ENABLE_LOGGING": "true",
  "SENTRY_DSN": ""
}
```

`.env` dosyaları da çalışır (`--dart-define-from-file=env/dev.env`, `KEY=value` satırları). Birden fazla dosya verilebilir;
`--dart-define=KEY=value`, dosyadaki aynı key'i **ezer**.

### Değerleri oku: `lib/config/app_environment.dart`

```dart
enum AppFlavor { dev, staging, prod }

abstract final class AppEnvironment {
  static const flavorName = String.fromEnvironment('APP_FLAVOR', defaultValue: 'dev');
  static const apiBaseUrl =
      String.fromEnvironment('API_BASE_URL', defaultValue: 'https://dev.api.example.com');
  static const enableLogging = bool.fromEnvironment('ENABLE_LOGGING', defaultValue: true);
  static const sentryDsn = String.fromEnvironment('SENTRY_DSN');   // '' = disabled
  static const isConfigured = bool.hasEnvironment('APP_FLAVOR');

  static AppFlavor get flavor => parseFlavor(flavorName);
  static bool get isProduction => flavor == AppFlavor.prod;

  static AppFlavor parseFlavor(String name) =>
      AppFlavor.values.firstWhere((f) => f.name == name, orElse: () => AppFlavor.dev);
}
```

Kurallar:

- **Her zaman `const`.** `String.fromEnvironment` const bağlam dışında çalışmayabilir (web'de çalışmaz).
- Düz bir `flutter run` da çalışsın diye **dev varsayılanları** verilir.
- Tipler: `String`, `bool.fromEnvironment` (`"true"`/`"false"`), `int.fromEnvironment`.
- `if (AppEnvironment.isProduction)` branch'leri diğer environment'larda derleme zamanında kaldırılır.

### Kullanım

```dart
final dio = Dio(BaseOptions(baseUrl: AppEnvironment.apiBaseUrl));
if (AppEnvironment.enableLogging) dio.interceptors.add(LogInterceptor());
if (AppEnvironment.sentryDsn.isNotEmpty) { /* init crash reporting */ }
```

Önerilir:

- Değerleri ve build modunu listeleyen bir **Environment** ekranı (örneğin `lib/config/environment_page.dart`).
- `MaterialApp.router(builder: (context, child) => EnvironmentBanner(child: child!))` ile köşede **DEV**/**STAGING**
  şeridi gösteren bir environment banner'ı (örneğin `lib/config/environment_banner.dart`; prod'da gizli).

### ⚠️ Secret'lar için değil

`--dart-define` ile verilen her şey **binary'nin içine derlenir** ve APK/IPA/JS'ten çıkarılabilir.
Uygun: API base URL'leri, feature flag'ler, public DSN'ler, analytics id'leri. Uygun değil: private API key'leri,
veritabanı şifreleri, signing key'ler: bunlar backend'de tutulur.

### IDE

**VS Code**: `dev`, `staging`, `prod (profile)` konfigürasyonlarını içeren `.vscode/launch.json` commit edilir:

```json
{
  "name": "staging",
  "request": "launch",
  "type": "dart",
  "program": "lib/main.dart",
  "args": ["--dart-define-from-file=env/staging.json"]
}
```

**Android Studio / IntelliJ**: *Run → Edit Configurations → main.dart → Additional run args*:
`--dart-define-from-file=env/dev.json` (her environment için konfigürasyon çoğaltılır).

### Testler

```bash
flutter test                   # dev defaults
dart run rps test staging      # flutter test --dart-define-from-file=env/staging.json
```

Bir environment testi (örneğin `test/environment_test.dart`) `APP_FLAVOR` verildiğinde varsayılan değer testini atlar,
staging testini ise sadece staging dosyasıyla çalıştırır.

### Flavor'lar ve dart-define

`--flavor` (Android product flavor'ları / Xcode scheme'leri) sadece environment'ların farklı application id, ikon veya
uygulama adlarıyla **yan yana** kurulması gerektiğinde lazımdır. Her platform için native Gradle/Xcode kurulumu ister.
"Aynı uygulama, farklı backend" için `--dart-define-from-file` yeterlidir ve her platformda çalışır.

---

## 4. Build

Hangi platformun nerede build edilebileceği:

| Hedef | Windows | macOS | Linux |
|---|:-:|:-:|:-:|
| `apk`, `appbundle` (Android) | ✅ | ✅ | ✅ |
| `web` | ✅ | ✅ | ✅ |
| `windows` | ✅ | | |
| `ios`, `ipa`, `macos` | | ✅ | |
| `linux` | | | ✅ |

Build öncesi: `dart run rps gen` (Hive/Drift kodu + yerelleştirmeler). `build` script'leri bunu otomatik yapar.

### Android

```bash
dart run rps build apk staging                    # universal APK (testers, sideload)
dart run rps build appbundle prod                 # AAB for Google Play (obfuscated)
flutter build apk --release --split-per-abi --dart-define-from-file=env/prod.json   # smaller per-ABI APKs
```

Çıktı: `build/app/outputs/flutter-apk/app-release.apk`, `build/app/outputs/bundle/release/app-release.aab`.
Google Play, upload key ile imzalanmış bir **AAB** ister ([6](#6-release-imzalama)).

### iOS (Mac)

```bash
dart run rps build ipa prod
```

Çıktı: `build/ios/ipa/*.ipa` → **Transporter** ile yüklenir ya da `build/ios/archive/Runner.xcarchive` Xcode'da açılır →
*Distribute App*. `flutter build ios` sadece `.app` üretir.

### macOS (Mac)

```bash
dart run rps build macos prod
```

Çıktı: `build/macos/Build/Products/Release/<App>.app`: App Store dışında dağıtım için imzalanır + notarize edilir.

### Windows

```bash
dart run rps build windows staging
```

Çıktı: `build/windows/x64/runner/Release/`: **klasörün tamamı** dağıtılır (exe + `data/` + DLL'ler).
Installer için MSIX (`msix` package) veya Inno Setup kullanılır; MSIX bazı Windows özellikleri için de zorunludur
(örn. `flutter_local_notifications` `cancel`).

### Linux

```bash
dart run rps build linux prod
```

Çıktı: `build/linux/x64/release/bundle/` → deb/rpm/AppImage/Snap/Flatpak olarak paketlenir.

### Web

```bash
dart run rps build web prod
dart run rps build web prod --wasm                 # WebAssembly (JS fallback)
dart run rps build web prod --base-href /app/      # served under /app/
```

Çıktı: `build/web/` → herhangi bir statik host. Path URL'leri kullanılıyorsa bilinmeyen yollar için `index.html`
sunulur ([go_router](go-router.tr.md#deep-linkler-ve-web)). Drift, `web/` içinde `sqlite3.wasm` + `drift_worker.js` ister
([Drift](drift.tr.md#5-web-kurulumu)).

---

## 5. Versiyonlama

`pubspec.yaml`:

```yaml
version: 1.2.0+42     # build-name + build-number
```

| | Android | iOS / macOS | Windows |
|---|---|---|---|
| `1.2.0` (build name) | `versionName` | `CFBundleShortVersionString` | `ProductVersion` |
| `42` (build number) | `versionCode` (Play için artmak zorunda) | `CFBundleVersion` | dosya versiyonu |

Build başına override (örn. CI); ek argümanlar script'in sonuna eklenir:

```bash
dart run rps build appbundle prod --build-name=1.2.0 --build-number=42
```

Uygulama içinde `package_info_plus` ile gösterilir ([Package Info](package-info.tr.md)).

---

## 6. Release imzalama

### Android

Şablon, release build'leri **debug key** ile imzalar: Play bunu reddeder.

1. Bir kez upload keystore oluşturulur (dosya ve şifreler güvenli saklanır: kaybedilirse güncelleme yayımlanamaz):

   ```bash
   keytool -genkey -v -keystore <home-folder>/upload-keystore.jks -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```

   `keytool` JDK ile gelir (Android Studio: `<Android Studio>/jbr/bin/keytool`).
2. `android/key.properties` (**asla commit edilmez**: `.gitignore` içinde olduğundan emin olun):

   ```properties
   storePassword=<password>
   keyPassword=<password>
   keyAlias=upload
   storeFile=<home-folder>/upload-keystore.jks
   ```

3. `android/app/build.gradle.kts`:

   ```kotlin
   import java.io.FileInputStream
   import java.util.Properties

   val keystoreProperties = Properties()
   val keystorePropertiesFile = rootProject.file("key.properties")
   if (keystorePropertiesFile.exists()) {
       keystoreProperties.load(FileInputStream(keystorePropertiesFile))
   }

   android {
       signingConfigs {
           create("release") {
               keyAlias = keystoreProperties["keyAlias"] as String?
               keyPassword = keystoreProperties["keyPassword"] as String?
               storeFile = keystoreProperties["storeFile"]?.let { file(it) }
               storePassword = keystoreProperties["storePassword"] as String?
           }
       }
       buildTypes {
           release {
               signingConfig = if (keystorePropertiesFile.exists()) {
                   signingConfigs.getByName("release")
               } else {
                   signingConfigs.getByName("debug")   // local builds without the keystore
               }
           }
       }
   }
   ```

4. Play Console'da **Play App Signing** açılır (app signing key Google'da, upload key sizde kalır).

CI'da build'den önce `key.properties` ve keystore secret'lardan yazılır ([9](#9-ci-örneği)).

### iOS / macOS

Xcode → *Runner → Signing & Capabilities* → Team + "Automatically manage signing". `flutter build ipa` bunu kullanır;
CI için: `dart run rps build ipa prod --export-options-plist=ios/ExportOptions.plist`.

---

## 7. Obfuscation ve semboller

`prod` build script'leri bunu zaten ekler:

```bash
flutter build appbundle --release --obfuscate --split-debug-info=build-symbols/appbundle/prod --dart-define-from-file=env/prod.json
```

- `--obfuscate` **mutlaka** `--split-debug-info` (sembol klasörü) ile birlikte kullanılır.
- `apk`, `appbundle`, `ios`, `ipa`, `macos`, `windows` için kullanılabilir (`flutter build <target> -h` ile kontrol edildi);
  Linux host'ta `flutter build linux -h` ile kontrol edilir. Web için yok (JS zaten minify edilir; `--source-maps` kullanılır).
- Semboller **her release için** saklanır (Crashlytics/Sentry'ye yüklenir); `build-symbols/` `.gitignore` içindedir.
- Obfuscate edilmiş bir crash'ten okunabilir stack trace:

  ```bash
  flutter symbolize -i crash.txt -d build-symbols/appbundle/prod/app.android-arm64.symbols
  ```

- Obfuscation identifier'ları yeniden adlandırır: `runtimeType.toString()`, `Enum.toString()` ve sınıf adlarına dayanan
  kod bozulur. `enum.name` (korunur) ve açık string'ler kullanılır.
- Bu bir güvenlik önlemi değildir: string'ler, URL'ler ve `--dart-define` değerleri okunabilir kalır.

---

## 8. pubspec.yaml içinde proje script'leri

Dart/pub'da yerleşik bir `scripts:` bölümü (`npm run` gibi) yoktur. Uygulamalar
[`rps`](https://pub.dev/packages/rps) (Run Pubspec Script, MIT) kullanır; böylece tüm run/build komutları `pubspec.yaml`
içinde durur ve Windows, macOS, Linux ve CI'da aynı şekilde çalışır.

### Kurulum

`rps` bir **dev dependency**'dir, bu yüzden `flutter pub get` onu herkes için kurar; global araç gerekmez:

```bash
flutter pub add "dev:rps:^0.10.1"
dart run rps ls
```

İsteğe bağlı kısayol: `dart pub global activate rps` → sonra sadece `rps ls`, `rps build apk staging`.

(`derry` bir seçenek değildir: son sürümü 2023, Dart 3'ü desteklemez. `melos` monorepo'lar içindir.)

### Script'ler: `pubspec.yaml`

```yaml
scripts:
  gen:
    $description: Code generation (Hive adapters, Drift) + localizations
    $script: dart run build_runner build
    $after: flutter gen-l10n
  check:
    $description: gen, then analyze and test (run before committing)
    $before: rps gen
    $script: flutter analyze
    $after: flutter test
  clean:
    $description: Delete build outputs
    $script: flutter clean

  start:                      # NOT `run` — that's a built-in rps command
    dev:
      $description: Debug run with env/dev.json (append -d <device>)
      $script: flutter run --dart-define-from-file=env/dev.json
    staging: flutter run --dart-define-from-file=env/staging.json
    prod: flutter run --release --dart-define-from-file=env/prod.json

  test:
    staging: flutter test --dart-define-from-file=env/staging.json

  build:
    $before: rps gen          # runs before every `build ...` command
    apk:
      dev: flutter build apk --release --dart-define-from-file=env/dev.json
      staging: flutter build apk --release --dart-define-from-file=env/staging.json
      prod: flutter build apk --release --obfuscate --split-debug-info=build-symbols/apk/prod --dart-define-from-file=env/prod.json
    # abbreviated below: each `...` is the same pattern as `apk` with its own target and env file
    appbundle:
      staging: ...
      prod: ...
    ipa: { staging: ..., prod: ... }
    macos: { prod: ... }
    windows: { dev: ..., staging: ..., prod: ... }
    linux: { prod: ... }
    web: { staging: ..., prod: ... }
```

### Komutlar

| Komut | Ne yapar |
|---|---|
| `dart run rps ls` | Tüm komutları açıklamalarıyla listeler |
| `dart run rps gen` | `build_runner build` → `flutter gen-l10n` |
| `dart run rps check` | gen → `flutter analyze` → `flutter test` |
| `dart run rps start dev -d windows` | Bir cihazda `env/dev.json` ile çalıştırır |
| `dart run rps start staging -d chrome` | `env/staging.json` ile çalıştırır |
| `dart run rps start prod -d <phone>` | `env/prod.json` ile release çalıştırır |
| `dart run rps test staging` | Staging değerleriyle testler |
| `dart run rps build apk dev\|staging\|prod` | gen → APK |
| `dart run rps build appbundle staging\|prod` | gen → AAB |
| `dart run rps build ipa staging\|prod` | gen → IPA (macOS) |
| `dart run rps build macos prod` | gen → macOS uygulaması |
| `dart run rps build windows dev\|staging\|prod` | gen → Windows (dev = debug) |
| `dart run rps build linux prod` | gen → Linux bundle |
| `dart run rps build web staging\|prod` | gen → web |
| `dart run rps clean` | `flutter clean` |
| `dart run rps env init-prod` | Örnekten `env/prod.json` oluşturur (mevcut dosyayı korur) |

### Ek argümanlar

Komut adından sonra gelen her şey script'in sonuna eklenir:

```bash
dart run rps start dev -d RZ8N1234ABC
dart run rps build appbundle prod --build-name=1.2.0 --build-number=42
dart run rps build web prod --wasm
dart run rps test staging test/environment_test.dart
```

CI/işletim sistemi environment variable'larından gelen secret'lar: `--dart-define`, env dosyasındaki değeri ezer:

```bash
dart run rps build appbundle prod --dart-define=SENTRY_DSN=<value-from-ci-secret>
```

(Yine de uygulamanın içine derlenir: sadece public olabilecek değerler için.)

### Komut ekleme

```yaml
scripts:
  format: dart format lib test
  build:
    apk:
      qa:
        $description: QA build with a separate env file
        $script: flutter build apk --release --dart-define-from-file=env/qa.json
```

Faydalı rps özellikleri:

- `$before` / `$after` hook'ları, bir grup üzerinde de (her alt komut bunları çalıştırır).
- Referanslar: hook içindeki `rps <other command>` yeni bir process başlatmaz.
- Pozisyonel argümanlar: `build: flutter build ${0} --release` → `dart run rps build apk` (hook'larda yok).
- İşletim sistemine göre script'ler (örneğin `env init-prod` script'i):

  ```yaml
  scripts:
    env:
      init-prod:
        $script:
          $windows: if not exist env\prod.json copy env\prod.example.json env\prod.json
          $default: cp -n env/prod.example.json env/prod.json
  ```

  Düz `flutter`/`dart` komutları her yerde çalışır; sadece shell'e özel sözdizimi (`copy`/`cp`, değişkenler, `&&`)
  `$windows`/`$default` ister.
- **Bir script'e veya gruba `run` adı verilmez**: `rps run <script>` yerleşik bir komuttur, bu yüzden `rps run dev`
  `dev` adlı bir script arar ("Missing script"). `start` kullanılır.

### Script'leri hangi shell çalıştırır: `rps.yaml`

rps varsayılan olarak **Windows'ta PowerShell**, **macOS/Linux'ta bash** kullanır. PowerShell her komuttan önce kullanıcının
profilini yükler, bu yüzden kısıtlı execution policy'ye sahip makineler her adımda
`profile.ps1 cannot be loaded because running scripts is disabled` yazdırır. Windows `cmd`'ye geçirilir:

```yaml
# rps.yaml (project root) — interpreter only, no `scripts:` key
windows:
  interpreter: cmd          # cmd | powershell
```

- `rps.yaml` içinde `scripts:` **yoksa**, rps script'leri yine `pubspec.yaml`'dan okur.
- `scripts:` **varsa**, bunlar `pubspec.yaml` içindekilerin yerine geçer (script'leri pubspec dışında tutmak için bir seçenek).
- Linux/macOS: `linux: { interpreter: zsh }` / `macos: { interpreter: zsh }` (varsayılan `bash`, `sh`, `zsh`).

---

## 9. CI örneği

GitHub Actions: prod için Android App Bundle:

```yaml
name: android-release
on:
  push:
    tags: ['v*']
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: '17' }
      - uses: subosito/flutter-action@v2
        with: { channel: stable }
      - run: flutter pub get
      - name: Create prod env file
        run: echo '${{ secrets.PROD_ENV_JSON }}' > env/prod.json
      - name: Signing
        run: |
          echo '${{ secrets.UPLOAD_KEYSTORE_BASE64 }}' | base64 -d > android/upload-keystore.jks
          cat > android/key.properties <<EOF
          storePassword=${{ secrets.KEYSTORE_PASSWORD }}
          keyPassword=${{ secrets.KEY_PASSWORD }}
          keyAlias=upload
          storeFile=../upload-keystore.jks
          EOF
      - name: Build
        run: >
          dart run rps build appbundle prod
          --build-name=${GITHUB_REF_NAME#v}
          --build-number=${{ github.run_number }}
          --dart-define=SENTRY_DSN=${{ secrets.SENTRY_DSN }}
      - uses: actions/upload-artifact@v4
        with:
          name: app-release
          path: |
            build/app/outputs/bundle/release/app-release.aab
            build-symbols/
```

---

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Windows: `flutter_tts/windows/CMakeLists.txt … nuget.exe not found. Please install it.` | `winget install Microsoft.NuGet`, ardından yeni bir terminal açılır ([flutter_tts](flutter-tts.tr.md)) |
| Android: `GeneratedPluginRegistrant.java: error: cannot find symbol … ScreenProtectorPlugin` | Plugin AGP 9 built-in Kotlin'e dayanıyor ama `android.builtInKotlin=false`: `android/build.gradle.kts` içinde Kotlin geçici çözümü ([screen_protector](screen-protector.tr.md)) |
| `No supported devices found with name or id matching 'android'` | `-d`, `flutter devices` çıktısındaki bir cihaz id'si/adı alır |
| `Lost connection to device.` | Uygulama penceresi kapandı / uygulama öldürüldü. Açılır açılmaz oluyorsa → yukarıdaki logda exception aranır |
| Android telefon listede yok | USB debugging kapalı, onay verilmemiş, sadece şarj kablosu: `adb devices` kontrol edilir |
| `adb devices` çıktısında `unauthorized` | Telefonun kilidi açılır, RSA onayı verilir; *USB hata ayıklama yetkilerini iptal et* ve yeniden bağlan |
| `Android license status unknown` | `flutter doctor --android-licenses` |
| `Could not find package "rps"` | `flutter pub get` (rps bir dev dependency'dir) |
| rps: komut bulunamadı / bilinmeyen script | Tam adlar için `dart run rps ls` (iç içe: `build apk staging`) |
| `Error! Missing script. Command: "run dev ..."` | `run` yerleşik bir rps komutudur: `dart run rps start dev ...` kullanılır (bir script'e asla `run` adı verilmez) |
| Her rps adımında `profile.ps1 cannot be loaded because running scripts is disabled` | rps PowerShell kullanıyor: `windows: interpreter: cmd` içeren `rps.yaml` tutulur |
| Env değerleri varsayılan değerler | Env dosyası verilmemiş (`dart run rps start ...` kullanılır) ya da `fromEnvironment` `const` olarak kullanılmamış |
| `env/*.json` değişti ama uygulama eski değerleri gösteriyor | Değerler derleme zamanında gömülür: durdurup yeniden çalıştır/build al (hot reload/restart bunları uygulamaz) |
| `Did not find the file passed to "--dart-define-from-file". Path: env/prod.json` | `dart run rps env init-prod`, sonra gerçek değerler `env/prod.json` içine yazılır (gitignore'dadır) ya da CI'da oluşturulur |
| Üretilen dosya eksik (`*.g.dart`, `app_localizations.dart`) | `dart run rps gen` |
| Play Console: "signed in debug mode" | Release imzalama konfigüre edilir ([6](#6-release-imzalama)) |
| Play Console: "version code already used" | `--build-number` / pubspec'teki `+N` artırılır |
| `--obfuscate` hatası | `--split-debug-info=<dir>` eklenir |
| Windows: `Cannot open include file: 'atlbase.h'` | C++ ATL kurulur ([Yerel Bildirimler](local-notifications.tr.md#windows-c-atl-kurulumu-build-için-zorunlu)) |
| Windows: pdfrx build'i symlink oluştururken başarısız | **Developer Mode** açılır ([pdfrx](pdfrx.tr.md)) |
| Windows: `C1041: cannot open program database` / dosya kullanımda | Aynı anda iki build: platformlar tek tek build edilir |
| Android: `permission_handler_android requires ... compileSdk of at least 37` | `android/app/build.gradle.kts` içinde `compileSdk = 37` ([Permission Handler](permission-handler.tr.md)) |
| Android: `this and base files have different roots` | `android/gradle.properties` içinde `kotlin.incremental=false` ([Yerel Bildirimler](local-notifications.tr.md#sorun-giderme)) |
| Android release: `Cannot access output property 'outputFile' of task ':<plugin>:createFullJarRelease'` | Geçici Gradle state'i/dosya kilidi (ilk release build'de görülebilir): build yeniden çalıştırılır; tekrarlarsa `dart run rps clean` ve yeniden build |
| `WARNING: ... plugins that apply Kotlin Gradle Plugin (KGP)` | Sadece uyarı; bu plugin'ler geçiş yapınca yükseltilir |
| iOS: `No valid code signing certificates` | Xcode → Signing & Capabilities içinde bir Team seçilir |
