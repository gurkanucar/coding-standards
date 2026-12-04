# speech_to_text ile Konuşma Tanıma

[🇬🇧 English](speech-to-text.md) | 🇹🇷 Türkçe

Uygulamalar konuşmayı platformun tanıyıcısıyla, seçilebilir bir tanıma diliyle metne çevirmek için
[`speech_to_text`](https://pub.dev/packages/speech_to_text) **7.4.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ⚠️ beta | ❌ | ✅ Chrome/Edge |

Windows (SAPI), package tarafından "production için hazır değil" olarak işaretlenmiştir: `locales()` en-US/en-GB
olarak sabit kodlanmıştır, seçilen locale yok sayılır, hata ve ses seviyesi raporlanmaz.

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add speech_to_text
```

### 2. Platform ayarları

**Android**: `AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.RECORD_AUDIO"/>
<uses-permission android:name="android.permission.INTERNET"/>  <!-- also in src/main, not only debug -->

<queries>
    <intent>
        <action android:name="android.speech.RecognitionService"/>
    </intent>
</queries>
```

`SpeechToText.androidNoBluetooth` kullanılmazsa (aşağıya bakın) uygulamanın `BLUETOOTH`, `BLUETOOTH_ADMIN` ve
`BLUETOOTH_CONNECT` permission'larına da ihtiyacı olur: `initialize()` kulaklık mikrofonları için
`BLUETOOTH_CONNECT` ister.

**iOS**: `ios/Runner/Info.plist`:

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Record your voice to convert it to text.</string>
<key>NSSpeechRecognitionUsageDescription</key>
<string>Convert your speech to text.</string>
```

**macOS**: aynı iki key `macos/Runner/Info.plist` içine, ayrıca **iki** entitlements dosyasına da şu eklenir:

```xml
<key>com.apple.security.device.audio-input</key>
<true/>
```

Plugin'in podspec'i **macOS 11.0**, `Package.swift`'i 10.14 ister. macOS build'i Swift Package Manager kullanıyorsa
10.15 uygulama target'ı yeterlidir; CocoaPods kullanıyorsa (örneğin flutter_tts gibi başka bir plugin'de
`Package.swift` olmadığı için) ve `pod install` başarısız olursa `MACOSX_DEPLOYMENT_TARGET` (ve Podfile'daki
`platform :osx`) 11.0'a yükseltilir. Bu bir macOS build makinesinde doğrulanmadı: kendi kurulumunuzda teyit edin.

**Windows / Web**: bir şey gerekmez (web'de mikrofon erişimi için HTTPS veya localhost gerekir).

### 3. Bir kez başlatma

```dart
final speech = SpeechToText(); // singleton

bool available;
try {
  available = await speech.initialize(   // asks for the permission(s)
    onError: (error) => showError(error.errorMsg),   // e.g. error_no_match, error_network
    onStatus: (status) => setState(() {}),           // listening / notListening / done
    options: [SpeechToText.androidNoBluetooth],
  );
} on PlatformException {
  available = false;                     // Android can throw instead of returning false
}
```

`SpeechToText` bir singleton'dır ve ikinci `initialize()` çağrısı önbellekteki sonucu **yeni callback'leri
kaydetmeden** döndürür. Yeniden açılan bir sayfa callback'leri tekrar bağlamalıdır:

```dart
speech..errorListener = _onError..statusListener = _onStatus;   // and set them to null in dispose()
```

`available` false ise `await speech.hasPermission` kontrol edilir ve kalıcı olarak reddedilmiş mikrofon için
`AppSettings.openAppSettings()` sunulur (bkz. [Sistem Uygulama Ayarlarını Açma](app-settings.tr.md)).

### 4. Dil seçimi

```dart
final List<LocaleName> locales = await speech.locales();   // LocaleName(localeId, name) — on-device languages
final LocaleName? system = await speech.systemLocale();

final localeId = bestLocaleMatch(locales.map((l) => l.localeId), Localizations.localeOf(context))
    ?? system?.localeId;
```

Locale id'leri platforma göre farklıdır (`tr-TR`, `tr_TR`): ortak tek bir yardımcıda normalize edilir (örneğin
[Metinden Sese](flutter-tts.tr.md) ile paylaşılan `lib/speech/locale_matching.dart`). Web en fazla bir locale
döndürür; iOS/Android sadece tanıyıcının desteklediği dilleri listeler.

### 5. Dinleme

```dart
await speech.listen(
  onResult: (result) => setState(() {
    words = result.recognizedWords;
    isFinal = result.finalResult;
    confidence = result.hasConfidenceRating ? result.confidence : null;
  }),
  onSoundLevelChange: (level) => setState(() => this.level = level), // not on Windows/web
  listenOptions: SpeechListenOptions(          // 7.x: these moved out of listen()
    localeId: localeId,
    partialResults: true,
    cancelOnError: true,
    listenMode: ListenMode.dictation,          // iOS only
    listenFor: const Duration(seconds: 30),
    pauseFor: const Duration(seconds: 3),
  ),
);

await speech.stop();    // delivers the final result
await speech.cancel();  // discards it
```

Ses seviyeleri farklı birimlerdedir (Android rms dB ≈ -2…10, Apple dB): gözlenen min/max değerlerine göre
normalize edilir.

### 6. Örnek ekran

Bir sesten metne demo ekranı (örneğin `lib/speech/speech_to_text_page.dart`) aranabilir bir tanıma dili
dropdown'ı (uygulama dilinden önceden seçili), mikrofon butonu, canlı ara sonuçlar, final flag'i, güven değeri
(confidence) ve bir ses seviyesi çubuğu sunabilir.

## Dikkat edilecekler

- **Android emülatör:** mikrofon permission'ı verilmiş Google uygulaması ve "Virtual microphone uses host audio"
  ayarının açık olması gerekir. Android kendi başlama/bitiş bip seslerini çalar.
- **iOS:** oturum başına bir dakika sınırı vardır; simülatör sıklıkla başarısız olur, bu yüzden cihazda test
  edilir. Dinlemeden hemen önce TTS kullanmak başarısız olabilir: konuşma tamamlanana kadar beklenir.
- **Gizlilik:** Android ve iOS sesi Google/Apple sunucularına gönderebilir. `SpeechListenOptions(onDevice: true)`
  desteklenen yerlerde cihaz üzerinde tanımayı zorlar (dil indirilmemişse başarısız olur).
- **macOS:** uygulama VS Code'dan başlatıldığında permission istekleri çökebilir (flutter#70374): Xcode'dan veya
  build edilmiş uygulamadan başlatılır.
