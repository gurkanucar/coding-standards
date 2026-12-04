# local_auth ile Biyometrik Kimlik Doğrulama

[🇬🇧 English](local-auth.md) | 🇹🇷 Türkçe

Uygulamalar parmak izi / yüz / cihaz kimlik bilgisi (PIN, desen, şifre) ile doğrulama için
[`local_auth`](https://pub.dev/packages/local_auth) **3.0.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ Windows Hello | ❌ | ❌ |

> `local_auth` sadece "cihazın sahibi burada" sorusunu cevaplar. Tek başına bir login **değildir**. Daha önce
> saklanmış bir token'ın kilidini açmak için kullanılır (ör. `flutter_secure_storage` içinde, bkz.
> [Güvenli Depolama](secure-storage.tr.md)).

## Adımlar

### 1. Dependency'leri ekleme
```bash
flutter pub add local_auth local_auth_android local_auth_darwin
```
`local_auth_android` / `local_auth_darwin` sadece platforma özel dialog metinleri (`AndroidAuthMessages`,
`IOSAuthMessages`) için gerekir.

### 2. Platform kurulumu
**Android** — sistemin `BiometricPrompt`'u bir `FragmentActivity` ister.

`android/app/src/main/kotlin/.../MainActivity.kt`:
```kotlin
import io.flutter.embedding.android.FlutterFragmentActivity

class MainActivity : FlutterFragmentActivity()
```
Varsayılan `FlutterActivity` ile `authenticate()`, `LocalAuthException` (`uiUnavailable`) fırlatır.

`LaunchTheme` bir AppCompat teması olmalıdır — `android/app/src/main/res/values/styles.xml`:
```xml
<style name="LaunchTheme" parent="Theme.AppCompat.Light.NoActionBar">
```
ve `values-night/styles.xml`:
```xml
<style name="LaunchTheme" parent="Theme.AppCompat.NoActionBar">
```
> `dart run flutter_native_splash:create` (bkz. [Native Splash Ekranı Üretme](generate-native-splash.tr.md))
> bu dosyaları yeniden yazar. Çalıştırdıktan sonra parent'lar tekrar kontrol edilir.

`USE_BIOMETRIC` permission'ı plugin manifest'inden merge edilir; eklenecek bir şey yoktur.

**iOS** — `ios/Runner/Info.plist` (Face ID için zorunludur, yoksa uygulama çöker):
```xml
<key>NSFaceIDUsageDescription</key>
<string>Unlock the app with Face ID.</string>
```

**macOS** — `macos/Runner/Info.plist`, aynı anahtar (Touch ID metni).

**Windows** — bir şey gerekmez. Windows Hello kullanılır; orada `biometricOnly: true` desteklenmez.

### 3. Cihazın neler sunduğunu kontrol etme
```dart
import 'package:local_auth/local_auth.dart';

final auth = LocalAuthentication();

final bool deviceSupported = await auth.isDeviceSupported();  // biometrics OR device credential
final bool hasBiometricHardware = await auth.canCheckBiometrics;
final List<BiometricType> enrolled = await auth.getAvailableBiometrics();
// e.g. [BiometricType.strong, BiometricType.face]
```
`enrolled` boş ama `deviceSupported` true ise kullanıcı yine de PIN/şifre ile doğrulama yapabilir.

### 4. Doğrulama
```dart
import 'package:local_auth_android/local_auth_android.dart';
import 'package:local_auth_darwin/local_auth_darwin.dart';

try {
  final ok = await auth.authenticate(
    localizedReason: l10n.biometricReason,          // shown in the dialog
    biometricOnly: false,                            // true = no PIN fallback (not on Windows)
    persistAcrossBackgrounding: true,                // retry when the app returns to foreground
    authMessages: [
      AndroidAuthMessages(signInTitle: l10n.biometricPromptTitle, signInHint: l10n.biometricPromptHint,
          cancelButton: l10n.cancel),
      IOSAuthMessages(cancelButton: l10n.cancel),
    ],
  );
  // ok == false → failed (wrong finger etc.)
} on LocalAuthException catch (e) {
  switch (e.code) {
    case LocalAuthExceptionCode.userCanceled:
      break;                                         // not an error
    case LocalAuthExceptionCode.noBiometricsEnrolled:
    case LocalAuthExceptionCode.noCredentialsSet:
      // offer app_settings to enrol
      break;
    case LocalAuthExceptionCode.temporaryLockout:
    case LocalAuthExceptionCode.biometricLockout:
      // too many attempts
      break;
    default:
      // show e.description
  }
}
```
Kayıtlı biyometri yoksa sistem ayarlarını açmak önerilir (bkz. [Sistem Uygulama Ayarlarını Açma](app-settings.tr.md)).
3.x, eski `PlatformException` hata kodlarını ve `AuthenticationOptions` sınıfını `LocalAuthException` + isimli
parametrelerle değiştirdi.

### 5. Örnek ekran — `lib/biometric/biometric_auth_page.dart`
Bir biyometri ayar veya test ekranı; cihaz desteğini, donanımı ve kayıtlı tipleri gösterir, "Authenticate"
(biyometri veya PIN) ve "Biometrics only" butonlarını sunar (ikincisi Windows'ta gizlenir). Desteklenmeyen
platformlarda (Linux, web) bunların yerine bir mesaj gösterilir.

## Notlar
- Başarısızlıkta `authenticate()` döngüye sokulmaz: işletim sistemi birkaç denemeden sonra kilitler.
- `stopAuthentication()` açık bir dialog'u iptal eder (Android/Windows).
- Gerçek bir cihazda ya da parmak izi kayıtlı bir emülatörde test edilir
  (Android emülatörü → Extended controls → Fingerprint).
- Widget testlerinde plugin çağrılmaz. `LocalAuthentication` kendi interface'inizin arkasına sarılır ve fake'lenir.
