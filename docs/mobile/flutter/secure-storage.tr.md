# Güvenli Depolama (token'lar, gizli bilgiler)

[🇬🇧 English](secure-storage.md) | 🇹🇷 Türkçe

Uygulamalar, platformun güvenli deposu tarafından şifrelenen key/value string'ler için
[`flutter_secure_storage`](https://pub.dev/packages/flutter_secure_storage) **11.x** kullanır.

| Platform | Backend |
|---|---|
| Android | Android Keystore (RSA-OAEP anahtarı) + AES-GCM ile şifrelenmiş SharedPreferences |
| iOS / macOS | Keychain |
| Windows | DPAPI |
| Linux | libsecret (GNOME Keyring / KWallet) |
| Web | WebCrypto + localStorage: **deneysel, gerçekten güvenli değil** |

**Küçük gizli bilgiler** için kullanılır: auth/refresh token'ları, API anahtarları, şifreleme anahtarları (ör. Hive
için, bkz. [Hive CE ile Key-Value Depolama](hive.tr.md)). Büyük veri ya da sorgulanan veriler için kullanılmaz.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add flutter_secure_storage
```

### 2. Platform kurulumu

**Android**
- `minSdk` 24 (v11). Flutter'ın varsayılanı 24'tür; değiştirilecek bir şey yoktur.
- **Yedekler:** Auto Backup şifreli prefs'i yeni cihaza geri yükler, ama Keystore anahtarı taşınmaz →
  `InvalidKeyException: Failed to unwrap key`. Ya yedekleme kapatılır ya da güvenli depolama dosyası backup
  kurallarıyla yedek dışında bırakılır. Yedeklemeyi kapatmak:
  ```xml
  <application android:allowBackup="false" ...>
  ```
- Biyometri (`AndroidOptions.biometric()`): `<uses-permission android:name="android.permission.USE_BIOMETRIC"/>` eklenir.

**iOS**: yapılacak bir şey yoktur. Arka planda okunacaksa accessibility seçilir:
```dart
const IOSOptions(accessibility: KeychainAccessibility.first_unlock)
```

**macOS**: `macos/Runner/DebugProfile.entitlements` **ve** `Release.entitlements` dosyalarına eklenir:
```xml
<key>keychain-access-groups</key>
<array/>
```
App Groups ile `$(AppIdentifierPrefix)your.group` kullanılır; yanlış grup yazmaların sessizce başarısız olmasına yol açar.

**Windows**: Visual Studio **C++ ATL** bileşeni gerekir
([Local Notification'lar](local-notifications.tr.md#windows-c-atl-kurulumu-build-için-zorunlu) dokümanındaki Windows ATL kurulumuyla aynı).

**Linux**: `sudo apt install libsecret-1-dev libsecret-1-0` ve çalışan, kilidi açık bir keyring gerekir.
Headless CI:
```bash
eval $(dbus-launch --sh-syntax)
echo "" | gnome-keyring-daemon --unlock --daemonize --components=secrets
```

**Web**: sadece HTTPS veya `localhost`. Tarayıcıdaki her şey enjekte edilen script'ler tarafından okunabilir;
web'de auth için HttpOnly cookie'ler tercih edilir.

### 3. API
```dart
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

const storage = FlutterSecureStorage();

await storage.write(key: 'auth_token', value: token);   // value: null deletes
final token = await storage.read(key: 'auth_token');     // String?
await storage.containsKey(key: 'auth_token');
await storage.delete(key: 'auth_token');
final all = await storage.readAll();                     // Map<String, String>
await storage.deleteAll();
```
Her şey `String`'dir; gerekirse nesneler `jsonEncode` ile yazılır. Tüm çağrılar async'tir ve `PlatformException`
fırlatabilir (kilitli keyring, bozuk anahtar); uygulama açılışında yakalanır.

### 4. Oturumu bir auth controller'da tut
Login token'ı güvenli depolamada tutulur; böylece kullanıcı yeniden başlatmadan sonra da oturum açık kalır. Tüm
erişim tek bir controller'ın arkasına konur (örneğin `lib/auth/auth_controller.dart`) ve testler için storage
inject edilir:
```dart
class AuthController extends ChangeNotifier {
  AuthController({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  static const _tokenKey = 'auth_token';
  static const _userNameKey = 'auth_user_name';

  final FlutterSecureStorage _storage;
  String? _userName;

  bool get isLoggedIn => _userName != null;

  Future<void> restore() async {                     // called in main() before runApp
    final token = await _storage.read(key: _tokenKey);
    _userName = token == null ? null : await _storage.read(key: _userNameKey);
    notifyListeners();
  }

  Future<void> login(String userName) async {
    await _storage.write(key: _tokenKey, value: 'token-from-backend');
    await _storage.write(key: _userNameKey, value: userName);
    _userName = userName;
    notifyListeners();                               // go_router re-runs redirect
  }

  Future<void> logout() async {
    await _storage.delete(key: _tokenKey);
    await _storage.delete(key: _userNameKey);
    _userName = null;
    notifyListeners();
  }
}
```
`main.dart` içinde `restore()` bir `try/catch` ile sarılır; böylece kilitli bir Linux keyring açılışı çökertmez.
Routing/redirect detayları: [go_router ile Navigasyon](go-router.tr.md).

## Seçenekler (v11)
```dart
const storage = FlutterSecureStorage(
  aOptions: AndroidOptions(
    // defaults: RSA_ECB_OAEPwithSHA_256andMGF1Padding + AES_GCM_NoPadding
    resetOnError: true,          // wipe on unrecoverable key errors instead of throwing forever
    storageNamespace: 'auth',    // replaces sharedPreferencesName
  ),
  iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock),
  mOptions: MacOsOptions(accessibility: KeychainAccessibility.first_unlock),
  webOptions: WebOptions(dbName: 'app_secure', publicKey: 'app'),
);
```
**v11 kırıcı değişiklikleri:** `encryptedSharedPreferences`, `sharedPreferencesName`, `RSA_ECB_PKCS1Padding` ve
`AES_CBC_PKCS7Padding` kaldırıldı. Hâlâ v9 verisi olan uygulamalar **önce v10'a** (migrate eder), sonra v11'e
yükseltilir; aksi halde eski değerler okunamaz.

## Dinleme
```dart
storage.registerListener(key: 'auth_token', listener: (value) => debugPrint('token changed: $value'));
storage.unregisterAllListeners();
```

## Test
```dart
FlutterSecureStorage.setMockInitialValues({'auth_token': 'test-token', 'auth_user_name': 'Ada'});
final auth = AuthController();
await auth.restore();
expect(auth.isLoggedIn, isTrue);
```
Uygulamayı ya da oturum açık bir ekranı build eden her testte mock değerler ayarlanır (örneğin router ve
localization testleri).

## Notlar
- iOS Keychain kayıtları **uygulama silindiğinde de kalır**. Bu önemliyse ilk açılışta temizlenir
  (normal depolamada bir "ilk açılış" flag'i tutulur ve yoksa `deleteAll()` çağrılır).
- Gizli bilgiler şifrelenmeden `SharedPreferences`, Hive ya da Drift içinde tutulmaz.
- Güvenli depolama cihazdaki duran veriyi korur; ele geçirilmiş/root'lu bir cihaza karşı korumaz.
