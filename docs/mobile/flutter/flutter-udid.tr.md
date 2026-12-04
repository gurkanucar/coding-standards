# flutter_udid ile Cihaz Kimliği

[🇬🇧 English](flutter-udid.md) | 🇹🇷 Türkçe

Uygulamalar, genellikle uygulama yeniden kurulduğunda da korunan cihaz başına bir kimlik için
[`flutter_udid`](https://pub.dev/packages/flutter_udid) **4.1.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add flutter_udid
```
Native kurulum gerekmez (iOS/macOS id'yi Keychain'de saklar).

### 2. Okuma
```dart
import 'package:flutter_udid/flutter_udid.dart';

if (!kIsWeb) {
  try {
    final deviceId = await FlutterUdid.consistentUdid;   // SHA-256 hex (64 chars) — send this
    // FlutterUdid.udid → raw platform value, don't send/store it
  } on PlatformException catch (e) {
    // UNAVAILABLE — e.g. iOS Keychain locked before the first unlock after a reboot
  }
}
```

### 3. Nereden gelir
| Platform | Kaynak | Ne zaman değişir |
|---|---|---|
| Android | `Settings.Secure.ANDROID_ID` (Android 8'den beri imzalama anahtarı + kullanıcı + cihaz başına) | fabrika ayarlarına dönüş, farklı imzalama anahtarı (debug ve release farklıdır!) |
| iOS | `identifierForVendor`, Keychain'de önbelleklenir (yalnızca bu cihaz, senkronize edilmez) | cihazın silinmesi, yeni bir cihaza geri yükleme |
| macOS | donanım UUID'si, Keychain'de önbelleklenir | — |
| Windows | BIOS/SMBIOS UUID (WMI) | anakart değişimi; klonlanmış VM'lerde aynı olabilir |
| Linux | `/etc/machine-id` | işletim sistemi yeniden kurulumu; klonlanmış imajlarda aynı olabilir |

### 4. Doğru ve yanlış kullanımlar
**Doğru:** "bu cihazı hatırla" / güvenilen cihaz listeleri, ücretsiz denemeyi cihaz başına sınırlamak, cihaz başına
push/oturum kayıtları, backend'de dolandırıcılık sinyalleri.

**Yanlış:**
- **Kimlik doğrulama**: değer root/jailbreak yapılmış cihazlarda ve emülatörlerde taklit edilebilir. Token'lar,
  biyometrik kilit açma ([local_auth ile Biyometrik Kimlik Doğrulama](local-auth.tr.md)) ve sunucu kontrolleriyle
  birlikte kullanılır.
- **Reklam/uygulamalar arası takip**: `ANDROID_ID` için Google Play politikasına aykırıdır; iOS'ta ATT gerektirir.
- **Kalıcı bir kullanıcı id'si**: kullanıcılar cihaz değiştirir; hesap id'si kullanılır.

### 5. Gizlilik
- **Kişisel veri** olarak ele alınır (GDPR/KVKK): gizlilik politikasında belirtilir, hesapla birlikte silinir.
- **App Store:** privacy nutrition label → "Device ID". **Google Play:** Data safety formu → "Device or other IDs".
- Yalnızca `consistentUdid` (hash'lenmiş) gönderilir; ek ayrım için sunucuda uygulamaya özel bir salt ile yeniden
  hash'lenir.

### 6. Örnek ekran
Örneğin bir `UniqueIdsPage` (`lib/ids/unique_ids_page.dart`) üzerindeki Device ID bölümü `consistentUdid`'i bir
kopyalama butonuyla gösterir (web'de gizlidir).

## Alternatifler
- Uygulama kurulumu id'si: ilk açılışta bir UUID üretilir ([uuid ile ID Üretme](uuid.tr.md)) ve
  `flutter_secure_storage` içinde saklanır ([Güvenli Depolama (token'lar, gizli bilgiler)](secure-storage.tr.md)):
  cihaz parmak izi çıkarmaz; yeniden kurulumda sıfırlanır (Android) ya da Keychain'de korunur (iOS).
- Analitik tarzı kullanımlar için Firebase Installations id / App Set ID (Android).
