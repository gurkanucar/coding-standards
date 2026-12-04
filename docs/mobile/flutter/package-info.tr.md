# package_info_plus ile Uygulama Versiyonu

[🇬🇧 English](package-info.md) | 🇹🇷 Türkçe

Uygulamalar; uygulama adını, package id'yi, versiyonu ve build numarasını runtime'da okumak için
[`package_info_plus`](https://pub.dev/packages/package_info_plus) **10.x** kullanır.

| Android | iOS | macOS | Web | Linux | Windows |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add package_info_plus
```
Native kurulum gerekmez. Gereksinimler: Flutter ≥ 3.38.1, Java 17, Kotlin 2.2, AGP ≥ 8.12.1, iOS ≥ 13, macOS ≥ 10.15.

### 2. Değerleri oku
```dart
import 'package:package_info_plus/package_info_plus.dart';

final info = await PackageInfo.fromPlatform();   // cached after the first call

info.appName;         // "My App"
info.packageName;     // "com.example.myapp"
info.version;         // "0.1.0"   ← pubspec `version: 0.1.0+1` (before +)
info.buildNumber;     // "1"       ← after +
info.buildSignature;  // Android signing cert SHA-256, '' elsewhere
info.installerStore;  // e.g. "com.android.vending" (Android/iOS), null elsewhere
info.installTime;     // DateTime?, null on web
info.updateTime;      // DateTime?, null on web
```
`runApp`'ten önce okunacaksa önce `WidgetsFlutterBinding.ensureInitialized()` çağrılır.

### 3. UI'da göster
Örneğin profil veya ayarlar ekranındaki bir versiyon satırı **"Version 0.1.0 (1)"** gösterir. Future, `build` içinde
değil, state içinde bir kez oluşturulur:
```dart
class _AppVersionTileState extends State<_AppVersionTile> {
  late final Future<PackageInfo> _info = PackageInfo.fromPlatform();   // once, not in build

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PackageInfo>(
      future: _info,
      builder: (context, snapshot) {
        final info = snapshot.data;
        return ListTile(
          title: Text(info == null ? '…' : l10n.appVersion(info.version, info.buildNumber)),
          subtitle: info == null ? null : Text(info.packageName),
        );
      },
    );
  }
}
```

## Değerler nereden gelir

| Platform | Kaynak |
|---|---|
| Android | Gradle'daki `versionName` / `versionCode` (`flutter.versionName/versionCode` ← pubspec) |
| iOS / macOS | `CFBundleShortVersionString` / `CFBundleVersion` (← `FLUTTER_BUILD_NAME/NUMBER`) |
| Windows | `windows/runner/Runner.rc` içindeki `ProductName`, `InternalName`, `ProductVersion` (Flutter 3.3'ten önce oluşturulmuş projeler migrate edilmelidir) |
| Linux | Çalıştırılabilir dosyanın yanındaki `data/flutter_assets/version.json` |
| Web | `flutter build web` ile üretilen ve HTTP üzerinden çekilen `version.json` |

Versiyon **tek** bir yerde, `pubspec.yaml` içinde tutulur:
```yaml
version: 1.4.0+27    # name+number
```
ya da build bazında ezilir: `flutter build apk --build-name=1.4.0 --build-number=27`.

## Web notları
- `version.json` uygulamanın base URL'inden çekilir. Özel bir `--base-href` ya da CDN kullanılıyorsa
  `PackageInfo.fromPlatform(baseUrl: 'https://example.com/app/')` verilir.
- Agresif cache yapan hosting'ler (ör. Firebase Hosting) eski bir `version.json` sunabilir ya da CORS ile
  engelleyebilir. Bu dosya için no-cache header'ları ayarlanır.

## Test
```dart
PackageInfo.setMockInitialValues(
  appName: 'My App',
  packageName: 'com.example.myapp',
  version: '1.2.3',
  buildNumber: '4',
  buildSignature: '',
);
// ... pump the widget
expect(find.text('Version 1.2.3 (4)'), findsOneWidget);
```
Versiyonu gösteren bir ekranı render eden her widget testinde mock değerler ayarlanır.

## Yaygın kullanımlar
- "Hakkında" / ayarlar ekranı, destek e-postası gövdesi, hata raporları.
- Zorunlu güncelleme kontrolü: `info.version`, backend'den gelen minimum versiyonla karşılaştırılır.
- `packageName` güvenlik kontrolleri için kullanılmaz; root'lu cihazlarda kolayca taklit edilir.
