# screen_protector ile Ekran Görüntüsünü Engelleme

[🇬🇧 English](screen-protector.md) | 🇹🇷 Türkçe

Uygulamalar hassas ekranlarda ekran görüntüsünü ve ekran kaydını engellemek, uygulama değiştiricideki (app switcher)
görüntüyü gizlemek ve iOS'ta ekran görüntüsü alındığını yakalamak için
[`screen_protector`](https://pub.dev/packages/screen_protector) **1.5.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |

Diğer platformlarda her çağrı `MissingPluginException` fırlatır; bu yüzden her çağrı platform kontrolüyle korunur.

> Bu yalnızca çıtayı yükseltir, DRM değildir: başka bir kamera, root/jailbreak yapılmış bir cihaz ya da harici bir
> capture kartı yine işe yarar. Sunucu tarafındaki korumanın yerine buna güvenilmez.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add screen_protector
```
Permission veya native kurulum gerekmez. `protectDataLeakageWithImage('LaunchImage')`, `ios/Runner/Assets.xcassets`
içinde bu isimde bir image set olmasını ister.

**Android build düzeltmesi (AGP 9 + `android.builtInKotlin=false`).** Plugin `kotlin-android`'i yalnızca AGP < 9
olduğunda uygular, aksi halde AGP'nin yerleşik Kotlin desteğine güvenir. Flutter şablonu
`android.builtInKotlin=false` ayarladığı için plugin'in Kotlin kaynakları hiç derlenmez ve build şu hatayla düşer:
```text
GeneratedPluginRegistrant.java: error: cannot find symbol
  new com.prongbang.screen_protector.ScreenProtectorPlugin()
```
Geçici çözüm `android/build.gradle.kts` içinde (Kotlin'i yalnızca bu plugin projesine uygular):
```kotlin
subprojects {
    if (name == "screen_protector") {
        pluginManager.withPlugin("com.android.library") {
            pluginManager.apply("org.jetbrains.kotlin.android")
            tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
                compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
            }
        }
    }
}
```
Plugin bunu düzelttiğinde ya da uygulama `android.builtInKotlin=true`'ya geçtiğinde kaldırılır (bu ancak hiçbir
plugin artık KGP uygulamıyorsa mümkündür; build uyarısı bu plugin'leri listeler).

### 2. Her çağrı ne yapar
| Dart | Android | iOS |
|---|---|---|
| `preventScreenshotOn()` / `Off()` | Pencerede `FLAG_SECURE`: ekran görüntüleri/kayıtlar/yansıtmalar siyah, uygulama son uygulamalarda gizli | Güvenli katman: ekran görüntüleri ve kayıtlar boş |
| `protectDataLeakageWithBlur()` / `WithColor(color)` / `WithImage(name)` (+ `…Off()`) | etkisiz | App switcher görüntüsünü örter |
| `addListener(onScreenshot, onScreenRecord)` / `removeListener()` | etkisiz | Ekran görüntüsü alındı (olaydan sonra) / kayıt veya yansıtma başladı/bitti |
| `isRecording()` | her zaman `false` | `UIScreen.isCaptured` |

Android ekran görüntüsü alındığını hiç algılayamaz.

### 3. Tek bir hassas sayfayı koruma
```dart
@override
void initState() {
  super.initState();
  ScreenProtector.preventScreenshotOn();
  if (Platform.isIOS) {
    ScreenProtector.protectDataLeakageWithBlur();
    ScreenProtector.addListener(
      () => log('screenshot taken'),            // e.g. warn the user, audit log
      (isRecording) => setState(() => recording = isRecording),
    );
  }
}

@override
void dispose() {
  if (Platform.isIOS) {
    ScreenProtector.removeListener();
    ScreenProtector.protectDataLeakageWithBlurOff();
  }
  ScreenProtector.preventScreenshotOff();       // FLAG_SECURE stays on the whole Activity otherwise
  super.dispose();
}
```
`FLAG_SECURE` widget'a değil Activity penceresine aittir: açık olduğu sürece üstüne push edilen sayfalar dahil
uygulamanın **her** ekranı korunur. Sayfadan çıkarken her zaman kapatılır.

### 4. Tüm uygulamayı koruma
Bankacılık tarzı uygulamalarda `preventScreenshotOn()`, `main()` içinde `WidgetsFlutterBinding.ensureInitialized()`
sonrasında bir kez çağrılır ve hiç kapatılmaz. Plugin'siz Android alternatifi: `FLAG_SECURE`'u
`MainActivity.onCreate` içinde ayarlamak.

### 5. Örnek ekran
Örneğin bir `ScreenProtectorPage` (`lib/security/screen_protector_page.dart`) kart bilgilerini gösterir; sayfa
açıkken koruma açıktır ve kapatmak için bir switch bulunur. iOS'ta buna app switcher blur switch'i, ekran görüntüsü
sayacı ve kayıt durumu eklenir.

## Test
- **Android:** ekran görüntüsü alın → "Can't take screenshot due to security policy" mesajı ya da siyah bir görüntü;
  son uygulamalar küçük resmi boştur. Android Studio'dan alınan emülatör ekran görüntüleri de engellenir.
- **iOS:** gerçek cihazda test edilir; Denetim Merkezi'nden başlatılan ekran kaydı kayıt durumunu gösterir.
  Simülatör: Device → Trigger Screenshot, ekran görüntüsü listener'ını tetikler.
- Hata raporlarını zorlaştırıyorsa **debug build'lerde kapalı** tutulur (`if (kReleaseMode)`).
