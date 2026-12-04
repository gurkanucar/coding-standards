# Secure Storage (tokens, secrets)

🇬🇧 English | [🇹🇷 Türkçe](secure-storage.tr.md)

Apps use [`flutter_secure_storage`](https://pub.dev/packages/flutter_secure_storage) **11.x** for key/value strings
encrypted by the platform's secure store.

| Platform | Backend |
|---|---|
| Android | Android Keystore (RSA-OAEP key) + AES-GCM encrypted SharedPreferences |
| iOS / macOS | Keychain |
| Windows | DPAPI |
| Linux | libsecret (GNOME Keyring / KWallet) |
| Web | WebCrypto + localStorage: **experimental, not truly secure** |

Use it for **small secrets**: auth/refresh tokens, API keys, encryption keys (e.g. for Hive, see
[Key-Value Storage with Hive CE](hive.md)). Do not use it for large data or anything you query.

## Steps

### 1. Add dependency
```bash
flutter pub add flutter_secure_storage
```

### 2. Platform setup

**Android**
- `minSdk` 24 (v11). Flutter's default is 24; nothing to change.
- **Backups:** Auto Backup restores the encrypted prefs on a new device, but the Keystore key does not move →
  `InvalidKeyException: Failed to unwrap key`. Either disable backup or exclude the secure storage file from it
  with backup rules. Disabling backup:
  ```xml
  <application android:allowBackup="false" ...>
  ```
- Biometrics (`AndroidOptions.biometric()`): add `<uses-permission android:name="android.permission.USE_BIOMETRIC"/>`.

**iOS**: nothing to do. Choose the accessibility if you read in the background:
```dart
const IOSOptions(accessibility: KeychainAccessibility.first_unlock)
```

**macOS**: add to `macos/Runner/DebugProfile.entitlements` **and** `Release.entitlements`:
```xml
<key>keychain-access-groups</key>
<array/>
```
With App Groups use `$(AppIdentifierPrefix)your.group`; a wrong group makes writes fail silently.

**Windows**: needs the Visual Studio **C++ ATL** component (same as
[Local Notifications](local-notifications.md#windows-install-c-atl-required-to-build)).

**Linux**: `sudo apt install libsecret-1-dev libsecret-1-0` and a running, unlocked keyring.
Headless CI:
```bash
eval $(dbus-launch --sh-syntax)
echo "" | gnome-keyring-daemon --unlock --daemonize --components=secrets
```

**Web**: HTTPS or `localhost` only. Anything in a browser can be read by injected scripts;
prefer HttpOnly cookies for web auth.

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
Everything is a `String`; `jsonEncode` objects if needed. All calls are async and can throw
`PlatformException` (locked keyring, corrupted key); catch it at startup.

### 4. Keep the session in an auth controller
Keep the login token in secure storage, so the user stays signed in after a restart. Put all access behind one
controller (for example `lib/auth/auth_controller.dart`) and inject the storage for tests:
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
Wrap `restore()` in `main.dart` in `try/catch`, so a locked Linux keyring does not crash startup.
Routing/redirect details: [Navigation with go_router](go-router.md).

## Options (v11)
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
**v11 breaking changes:** `encryptedSharedPreferences`, `sharedPreferencesName`, `RSA_ECB_PKCS1Padding` and
`AES_CBC_PKCS7Padding` were removed. Apps still on v9 data must upgrade to **v10 first** (it migrates),
then to v11; otherwise old values cannot be read.

## Listening
```dart
storage.registerListener(key: 'auth_token', listener: (value) => debugPrint('token changed: $value'));
storage.unregisterAllListeners();
```

## Testing
```dart
FlutterSecureStorage.setMockInitialValues({'auth_token': 'test-token', 'auth_user_name': 'Ada'});
final auth = AuthController();
await auth.restore();
expect(auth.isLoggedIn, isTrue);
```
Set mock values in every test that builds the app or a signed-in screen (router and localization tests, for example).

## Notes
- iOS Keychain items **survive app uninstall**. Clear them on first launch if that matters
  (store a "first run" flag in normal storage and `deleteAll()` when it is missing).
- Do not keep secrets in `SharedPreferences`, Hive or Drift without encryption.
- Secure storage protects data at rest on the device; it does not protect against a compromised/rooted device.
