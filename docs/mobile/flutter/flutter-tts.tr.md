# flutter_tts ile Metinden Sese

[🇬🇧 English](flutter-tts.md) | 🇹🇷 Türkçe

Uygulamalar metni platformun konuşma motoruyla, seçilebilir dil ve sesle okumak için
[`flutter_tts`](https://pub.dev/packages/flutter_tts) **4.2.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ SAPI | ❌ | ✅ Web Speech API |

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add flutter_tts
```

### 2. Platform ayarları

**Android**: `android/app/src/main/AndroidManifest.xml` içinde, `<queries>` altına eklenir (Android 11+ package
görünürlüğü; aksi halde hiçbir TTS motoru bulunamaz):

```xml
<intent>
    <action android:name="android.intent.action.TTS_SERVICE"/>
</intent>
```

Plugin **minSdk 24** ister (README hâlâ 21 der); Flutter'ın varsayılan `flutter.minSdkVersion` değeri zaten 24'tür.

**Windows**: plugin'in CMake'i **PATH üzerinde `nuget.exe`** ister (C++/WinRT'yi indirir). Yoksa build
`nuget.exe not found. Please install it.` hatasıyla durur. Makine başına bir kez (ve CI'da) kurulur:

```bash
winget install Microsoft.NuGet
```

PATH'in güncellenmesi için sonrasında yeni bir terminal açılır.

**iOS / macOS / Web**: bir şey gerekmez. Plugin iOS/macOS'ta sadece CocoaPods destekler (`Package.swift` yok).

### 3. Başlatma

```dart
final tts = FlutterTts(); // one instance at a time — the constructor re-registers the handlers

tts
  ..setStartHandler(() => setState(() => status = TtsStatus.speaking))
  ..setCompletionHandler(() => setState(() => status = TtsStatus.idle))
  ..setCancelHandler(() => setState(() => status = TtsStatus.idle))
  ..setPauseHandler(() => setState(() => status = TtsStatus.paused))
  ..setErrorHandler((message) => showError('$message'))
  ..setProgressHandler((text, start, end, word) => highlight(start, end)); // not on Windows

if (Platform.isIOS) {
  await tts.setSharedInstance(true);
  // playback = speak even with the silent switch on; duckOthers = lower music meanwhile
  await tts.setIosAudioCategory(IosTextToSpeechAudioCategory.playback, [IosTextToSpeechAudioCategoryOptions.duckOthers]);
}
```

### 4. Dil seçimi

```dart
final languages = ((await tts.getLanguages) as List).map((l) => '$l').toSet().toList()..sort();
// Android: tr-TR, iOS/macOS: tr-TR, Windows: tr-TR, web: voice.lang
final voices = ((await tts.getVoices) as List)
    .whereType<Map>()
    .map((v) => {for (final e in v.entries) '${e.key}': '${e.value}'})
    .toList(); // every platform: name + locale; Apple adds identifier/quality/gender

if (await tts.setLanguage('tr-TR') != 1) { /* not supported */ }
if (Platform.isAndroid && await tts.isLanguageInstalled('tr-TR') != true) {
  // supported, but the voice data isn't downloaded yet
}
await tts.setVoice(voices.firstWhere((v) => v['locale'] == 'tr-TR'));
```

İki liste de `dynamic`'tir: her zaman dönüştürülür. Locale id'leri farklı biçimlerde gelir (`tr-TR`, `tr_TR`); bu
yüzden ortak tek bir yardımcıyla eşleştirilir (örneğin `lib/speech/locale_matching.dart` içindeki
`bestLocaleMatch`, `test/locale_matching_test.dart` ile test edilir) ve uygulama locale'inin dili önceden seçilir.

`setVoice`'tan sonra dili değiştirmek eski sesi korur → yeni dilin bir sesi de ayarlanır (veya ses temizlenir:
`clearVoice()` sadece Android/iOS'ta vardır).

**Web:** tarayıcılar sesleri tembel (lazy) yükler; ilk `getLanguages` çağrısı boş dönebilir. Birkaç kez yeniden
denenir.

### 5. Konuşma

```dart
await tts.setVolume(1.0);      // 0–1
await tts.setPitch(1.0);       // 0.5–2
await tts.setSpeechRate(0.5);  // native: 0.5 = normal, web: 1.0 = normal
await tts.speak(text);
await tts.pause();             // Android 8+: resumes from the last word on the next speak(sameText)
await tts.stop();
```

- `awaitSpeakCompletion(true)`, `speak`'in sona kadar beklemesini sağlar: sıralı okumalar için faydalıdır ama
  çağıranı bloklar.
- **Volume, pitch'ten önce** ayarlanır: iOS/macOS'ta volume 0.5'in altındayken `setPitch` yok sayılır (plugin hatası).
- `dispose()` içinde durdurulur: aksi halde sayfadan çıkıldıktan sonra konuşma devam eder.

### 6. Örnek ekran

Bir metinden sese demo ekranı (örneğin `lib/speech/text_to_speech_page.dart`) bir metin alanı, aranabilir bir dil
dropdown'ı (uygulama dilinden önceden seçili), o dilin sesleri, hız/pitch/volume slider'ları, Speak/Pause/Stop ve
okunan kelimenin vurgulanmasını sunabilir.

## Platform notları

| Konu | Ayrıntı |
|---|---|
| Android emülatör | Ses verisi olan bir TTS motoru gerekir (Settings → System → Languages → Text-to-speech) |
| Windows | Sadece SAPI sesleri: sadece Narrator/OneCore için kurulan sesler eksik olabilir. `isLanguageAvailable` ve progress handler implement edilmemiştir. |
| Sadece Android API'leri | `getEngines`, `setEngine`, `isLanguageInstalled`, `setQueueMode`, `setSilence` (await edilmez: hiç tamamlanmaz) |
| Dosyaya çıktı | Android/iOS/macOS'ta `synthesizeToFile` |
