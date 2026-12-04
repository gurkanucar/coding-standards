# Flutter Localization (Çoklu Dil Desteği)

[🇬🇧 English](localization.md) | 🇹🇷 Türkçe

Uygulamalar Flutter'ın yerleşik `gen-l10n` aracını kullanır (ARB dosyaları → üretilen `AppLocalizations` sınıfı).
Örneklerde iki dil kullanılır: **İngilizce (`en`, template)** ve **Türkçe (`tr`)**.

> Güncel Flutter (3.47) sentetik `package:flutter_gen` package'ını artık desteklemez
> (`synthetic-package` deprecated'dır ve açılamaz).
> Üretilen dosyalar `lib/l10n/` altına yazılır ve relative/package path ile import edilir.
> `package:flutter_gen/gen_l10n/app_localizations.dart` gibi eski import'lar değiştirilmelidir.

## Adımlar

### 1. Dependency'leri ekle
```bash
flutter pub add flutter_localizations --sdk=flutter
flutter pub add intl:any
```

Ya da `pubspec.yaml` içinde elle:
```yaml
dependencies:
  flutter_localizations:
    sdk: flutter
  intl: any   # version is pinned by flutter_localizations; a fixed ^ constraint may conflict after SDK upgrades
```

### 2. `pubspec.yaml` içinde üretimi aç
```yaml
flutter:
  generate: true
```

### 3. Proje kökünde `l10n.yaml` oluştur
```yaml
arb-dir: lib/l10n
template-arb-file: app_en.arb
output-localization-file: app_localizations.dart
nullable-getter: false                       # AppLocalizations.of(context) without `!`
untranslated-messages-file: untranslated.json  # lists missing translations per locale (project root)
# preferred-supported-locales: [tr]          # optional: fallback locale when device locale is unsupported
# required-resource-attributes: true         # optional: force "@key" description for every message
```
- `synthetic-package` **eklenmez** — deprecated'dır ve açılamaz.
- `untranslated.json` `.gitignore`'a eklenir (ya da eksik key'leri review'da takip etmek için commit'lenir).

### 4. `lib/l10n/` altında ARB dosyalarını oluştur

Kurallar:
- Dosyalar **UTF-8** kaydedilir (Türkçe karakterler: ş, ğ, ı, ö, ü, ç).
- Key'ler geçerli Dart identifier'ı olmalıdır → `camelCase` (`loginButton`; `login_button` veya `login.button` değil).
- Metadata (`@key`) sadece template'te (`app_en.arb`) **zorunludur**. Her çeviri dosyası (burada `app_tr.arb`)
  yapısal olarak aynı tutulur (aynı key'ler, aynı sıra, aynı `@key` blokları); böylece dosyalar satır satır
  diff'lenir ve hiçbir şey unutulmaz. `gen-l10n` placeholder tiplerini/formatlarını her zaman
  template'ten alır.

**app_en.arb** (template):
```json
{
  "@@locale": "en",

  "appTitle": "My App",
  "@appTitle": { "description": "App name shown in task switcher / browser tab" },

  "hello": "Hello!",
  "@hello": { "description": "A simple greeting" },

  "welcome": "Welcome, {name}!",
  "@welcome": {
    "placeholders": { "name": { "type": "String", "example": "John" } }
  },

  "itemCount": "{count, plural, =0{No items} =1{1 item} other{{count} items}}",
  "@itemCount": {
    "placeholders": { "count": { "type": "int" } }
  },

  "userRole": "{role, select, admin{Administrator} user{User} other{Guest}}",
  "@userRole": {
    "placeholders": { "role": { "type": "String" } }
  },

  "lastLogin": "Last login: {date}",
  "@lastLogin": {
    "placeholders": { "date": { "type": "DateTime", "format": "yMMMd" } }
  },

  "price": "Price: {amount}",
  "@price": {
    "placeholders": {
      "amount": {
        "type": "double",
        "format": "currency",
        "optionalParameters": { "name": "TRY", "decimalDigits": 2 }
      }
    }
  }
}
```

**app_tr.arb** (çeviri — template ile aynı yapı):
```json
{
  "@@locale": "tr",

  "appTitle": "My App",
  "@appTitle": { "description": "App name shown in task switcher / browser tab" },

  "hello": "Merhaba!",
  "@hello": { "description": "A simple greeting" },

  "welcome": "Hoş geldin, {name}!",
  "@welcome": {
    "placeholders": { "name": { "type": "String", "example": "John" } }
  },

  "itemCount": "{count, plural, =0{Öğe yok} =1{1 öğe} other{{count} öğe}}",
  "@itemCount": {
    "placeholders": { "count": { "type": "int" } }
  },

  "userRole": "{role, select, admin{Yönetici} user{Kullanıcı} other{Misafir}}",
  "@userRole": {
    "placeholders": { "role": { "type": "String" } }
  },

  "lastLogin": "Son giriş: {date}",
  "@lastLogin": {
    "placeholders": { "date": { "type": "DateTime", "format": "yMMMd" } }
  },

  "price": "Fiyat: {amount}",
  "@price": {
    "placeholders": {
      "amount": {
        "type": "double",
        "format": "currency",
        "optionalParameters": { "name": "TRY", "decimalDigits": 2 }
      }
    }
  }
}
```
- Türkçede sayılan isimlerde tekil/çoğul ayrımı yoktur ("1 öğe", "5 öğe"); `=1{...}` sadece
  template ile aynı yapıda kalmak için tutulur.
- Bir placeholder'ın `type`/`format` değeri değişirse **tüm** ARB dosyalarında değiştirilir.
- Tarih/sayı formatları otomatik olarak **geçerli locale**'i kullanır (`Sep 13, 2026` ve `13 Eyl 2026`).

### 5. Üret
```bash
flutter pub get
flutter gen-l10n    # also runs automatically on flutter run / build / hot reload when ARB files change
```
`lib/l10n/` altındaki çıktı: `app_localizations.dart`, `app_localizations_en.dart`, `app_localizations_tr.dart`.
Bu dosyalar commit'lenir — temiz bir checkout'ta `gen-l10n` çalışana kadar uygulama onlarsız derlenmez.

### 6. `MaterialApp`'i yapılandır

> **`package:material_ui` kullanan uygulamalar** ([Go Router](go-router.tr.md#material_ui-geçişi)):
> üretilen `AppLocalizations.localizationsDelegates` hâlâ `flutter_localizations`'ın Material/Cupertino
> delegate'lerini listeler; `material_ui` widget'ları bunları göremez → `No MaterialLocalizations found`.
> Bunun yerine ortak bir liste kullanılır (uygulamada **ve** widget testlerinde):
> ```dart
> // lib/l10n/app_localization_delegates.dart
> final List<LocalizationsDelegate<dynamic>> appLocalizationDelegates = [
>   AppLocalizations.delegate,
>   ...GlobalMaterialLocalizations.delegates,   // from package:material_ui
>   FormBuilderLocalizations.delegate,
> ];
> ```
> Aşağıdaki örnekler düz `flutter/material.dart` kurulumunu gösterir; `material_ui` ile
> `AppLocalizations.localizationsDelegates` yerine `appLocalizationDelegates`, go_router ile
> `MaterialApp` yerine `MaterialApp.router` kullanılır ([Go Router](go-router.tr.md)).

**a) Cihaz dilini takip et (en basiti):**
```dart
import 'package:flutter/material.dart';

import 'l10n/app_localizations.dart';

class MainApp extends StatelessWidget {
  const MainApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const HomePage(),
    );
  }
}
```
- `MaterialApp` `const` yapılmaz ve tanımlanmadıkça `locale:` verilmez (bkz. b).
- `localizationsDelegates` zaten `GlobalMaterialLocalizations`, `GlobalCupertinoLocalizations`
  ve `GlobalWidgetsLocalizations` içerir — date picker'lar, dialog'lar, "Kopyala/Yapıştır" menüleri de çevrilir.
- `title:` değil `onGenerateTitle` kullanılır — `title` `AppLocalizations`'a erişemez.
- Cihaz dili desteklenmiyorsa Flutter, `preferred-supported-locales` ayarlı değilse
  `supportedLocales` listesinin ilk elemanına (alfabetik → `en`) döner.

**b) Kullanıcının dili runtime'da değiştirmesine izin ver:**
```dart
/// `null` = follow the device language.
final localeNotifier = ValueNotifier<Locale?>(null);

class MainApp extends StatelessWidget {
  const MainApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Locale?>(
      valueListenable: localeNotifier,
      builder: (context, locale, _) => MaterialApp(
        locale: locale,
        onGenerateTitle: (context) => AppLocalizations.of(context).appTitle,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const HomePage(),
      ),
    );
  }
}

// Anywhere:
localeNotifier.value = const Locale('tr');
localeNotifier.value = null; // back to system language
```
- Seçim kalıcı hale getirilir (ör. `shared_preferences`) ve `main()` içinde `runApp`'ten önce geri yüklenir.
- Gerçek bir uygulamada bu değer global yerine state management içinde (Riverpod/Bloc/Provider) tutulur.

**c) Bayraklı dil seçici (önerilen):**

[`country_flags`](https://pub.dev/packages/country_flags) kullanılır (SVG bayraklar, görsel asset gerekmez).
```bash
flutter pub add country_flags
```

Menü metinleri **tüm** ARB dosyalarına eklenir:
```jsonc
// app_en.arb
"language": "Language",
"@language": { "description": "Tooltip of the language selector" },
"systemLanguage": "System language",
"@systemLanguage": { "description": "Language menu item that follows the device language" },

// app_tr.arb
"language": "Dil",
"@language": { "description": "Tooltip of the language selector" },
"systemLanguage": "Sistem dili",
"@systemLanguage": { "description": "Language menu item that follows the device language" },
```

`lib/l10n/supported_languages.dart` — diller ve seçili locale için tek doğruluk kaynağı:
```dart
import 'package:flutter/widgets.dart';

class LanguageOption {
  final Locale locale;
  final String countryCode;
  final String label;

  const LanguageOption({
    required this.locale,
    required this.countryCode,
    required this.label,
  });

  /// Option matching [locale] by language code, or the first supported language.
  static LanguageOption fromLocale(Locale locale) => supportedLanguages.firstWhere(
        (option) => option.locale.languageCode == locale.languageCode,
        orElse: () => supportedLanguages.first,
      );
}

/// Labels are native names on purpose — users look for their own language.
const supportedLanguages = [
  LanguageOption(locale: Locale('tr'), countryCode: 'TR', label: 'Türkçe'),
  LanguageOption(locale: Locale('en'), countryCode: 'US', label: 'English'),
];

/// Selected app locale. `null` = follow the device language.
final localeNotifier = ValueNotifier<Locale?>(null);
```
- `countryCode`, `locale`'den ayrıdır çünkü bir dil bir ülke değildir
  (`en` → 🇺🇸 veya 🇬🇧, `pt` → 🇧🇷 veya 🇵🇹). `CountryFlag.fromLanguageCode` vardır ama tahmin eder.
- `localeNotifier` burada tutulur (`main.dart` dışında), böylece widget'lar `main.dart`'ı import etmez.

`lib/l10n/language_selector.dart`:
```dart
import 'package:country_flags/country_flags.dart';
import 'package:flutter/material.dart';

import 'l10n_extension.dart';
import 'supported_languages.dart';

/// App bar language menu: device language + [supportedLanguages] with flags.
class LanguageSelector extends StatelessWidget {
  const LanguageSelector({super.key});

  // PopupMenuButton treats a null value as "cancelled", so use string keys.
  static const _systemKey = 'system';

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final current = LanguageOption.fromLocale(Localizations.localeOf(context));

    return ValueListenableBuilder<Locale?>(
      valueListenable: localeNotifier,
      builder: (context, selectedLocale, _) {
        final selectedKey = selectedLocale?.languageCode ?? _systemKey;

        return PopupMenuButton<String>(
          tooltip: l10n.language,
          initialValue: selectedKey,
          onSelected: (key) =>
              localeNotifier.value = key == _systemKey ? null : Locale(key),
          itemBuilder: (context) => [
            PopupMenuItem(
              value: _systemKey,
              child: _MenuRow(
                leading: const Icon(Icons.phone_android, size: 20),
                label: l10n.systemLanguage,
                selected: selectedKey == _systemKey,
              ),
            ),
            const PopupMenuDivider(),
            for (final option in supportedLanguages)
              PopupMenuItem(
                value: option.locale.languageCode,
                child: _MenuRow(
                  leading: LanguageFlag(option.countryCode),
                  label: option.label,
                  selected: selectedKey == option.locale.languageCode,
                ),
              ),
          ],
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: LanguageFlag(current.countryCode),
          ),
        );
      },
    );
  }
}

class LanguageFlag extends StatelessWidget {
  const LanguageFlag(this.countryCode, {super.key});

  final String countryCode;

  @override
  Widget build(BuildContext context) {
    return CountryFlag.fromCountryCode(
      countryCode,
      theme: const ImageTheme(width: 28, height: 20, shape: RoundedRectangle(4)),
    );
  }
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({
    required this.leading,
    required this.label,
    required this.selected,
  });

  final Widget leading;
  final String label;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(width: 28, child: Center(child: leading)),
        const SizedBox(width: 12),
        Expanded(child: Text(label)),
        if (selected) const Icon(Icons.check, size: 20),
      ],
    );
  }
}
```

Herhangi bir `AppBar` içinde kullanımı:
```dart
AppBar(
  title: Text(context.l10n.appTitle),
  actions: const [LanguageSelector()],
)
```
- App bar'daki bayrak **etkin** dili gösterir (`Localizations.localeOf`), bu yüzden
  "Sistem dili" modunda da doğrudur.
- `country_flags` ≥ 4 API'si: `CountryFlag.fromCountryCode(code, theme: ImageTheme(...))`
  (şekiller: `Rectangle()`, `Circle()`, `RoundedRectangle(r)`; ya da `EmojiTheme(size:)`).
- `supportedLanguages` ARB dosyalarıyla senkron tutulur — bunu bir test kontrol eder (bkz. adım 9).

### 7. Widget'larda kullan

İsteğe bağlı kısayol — `lib/l10n/l10n_extension.dart`:
```dart
import 'package:flutter/widgets.dart';

import 'app_localizations.dart';

extension AppLocalizationsX on BuildContext {
  AppLocalizations get l10n => AppLocalizations.of(this);
}
```

```dart
final l10n = context.l10n;            // or AppLocalizations.of(context)
Text(l10n.hello);                     // Simple string
Text(l10n.welcome('John'));           // Placeholder
Text(l10n.itemCount(3));              // Plural
Text(l10n.userRole('admin'));         // Select
Text(l10n.lastLogin(DateTime.now())); // DateTime, locale-aware format
Text(l10n.price(149.9));              // Currency, locale-aware format

// Current locale (e.g. for API "Accept-Language" header):
final languageCode = Localizations.localeOf(context).languageCode;
```
- `AppLocalizations.of(context)` `MaterialApp`'in **altındaki** bir context ister — `MainApp.build`
  içinde çalışmaz (orada `onGenerateTitle` kullanılır).

### 8. Platform yapılandırması

**iOS / macOS — App Store ve sistem dil ayarları için zorunludur.**
`ios/Runner/Info.plist` ve `macos/Runner/Info.plist` dosyalarında `<dict>` içine eklenir:
```xml
<key>CFBundleLocalizations</key>
<array>
  <string>en</string>
  <string>tr</string>
</array>
```
Bu olmadan iOS, Flutter'a sadece İngilizce bildirebilir ve uygulama sadece İngilizce olarak listelenir.

**Android 13+ — uygulama başına dil (isteğe bağlı).** Kullanıcının uygulama dilini sistem ayarlarından seçmesini sağlar.
1. `android/app/src/main/res/xml/locales_config.xml` oluşturulur:
   ```xml
   <?xml version="1.0" encoding="utf-8"?>
   <locale-config xmlns:android="http://schemas.android.com/apk/res/android">
     <locale android:name="en"/>
     <locale android:name="tr"/>
   </locale-config>
   ```
2. `android/app/src/main/AndroidManifest.xml` içinde `<application>` üzerine:
   `android:localeConfig="@xml/locales_config"`

**Web:** varsayılan belge dili `web/index.html` içinde ayarlanır → `<html lang="en">`.

**Windows / Linux:** ek bir şey gerekmez — cihaz locale'i otomatik okunur.

### 9. Widget testleri
```dart
Widget wrap(Widget child, {Locale locale = const Locale('en')}) => MaterialApp(
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: child,
    );

testWidgets('shows Turkish greeting', (tester) async {
  await tester.pumpWidget(wrap(const HomePage(), locale: const Locale('tr')));
  await tester.pumpAndSettle();
  expect(find.text('Merhaba!'), findsOneWidget);
});

// Fails when an ARB file is added/removed without updating supportedLanguages.
test('supportedLanguages matches AppLocalizations.supportedLocales', () {
  expect(
    supportedLanguages.map((o) => o.locale.languageCode).toSet(),
    AppLocalizations.supportedLocales.map((l) => l.languageCode).toSet(),
  );
});
```
- Bir test global `localeNotifier`'ı kullanıyorsa sıfırlanır: `tearDown(() => localeNotifier.value = null);`
- Localization testleri, `LanguageSelector`'a dokunan test de dahil, tek bir dosyada tutulur (ör. `test/l10n_test.dart`).

## Yeni dil ekleme
1. `"@@locale": "de"` ile `lib/l10n/app_XX.arb` (ör. `app_de.arb`) oluşturulur.
2. Başlangıç olarak `app_en.arb` kopyalanır ve değerler çevrilir — key'ler, sıra ve `@key` blokları aynı kalır.
3. `flutter gen-l10n` (ya da sadece `flutter run`) çalıştırılır ve eksik key'ler için `untranslated.json` kontrol edilir.
4. Dil kodu `CFBundleLocalizations` (iOS/macOS) ve `locales_config.xml` (Android) listelerine eklenir.
5. `supportedLanguages` listesine bir `LanguageOption` eklenir (yerel ad + bayrak ülke kodu),
   ör. `LanguageOption(locale: Locale('de'), countryCode: 'DE', label: 'Deutsch')`.

## ARB key tipleri
| Tip | Örnek |
|---|---|
| Basit | `"hello": "Hello!"` |
| Placeholder | `"welcome": "Welcome, {name}!"` + `@welcome.placeholders` |
| Plural | `"{count, plural, =0{None} =1{One} other{{count} items}}"` |
| Select | `"{role, select, admin{Admin} other{Guest}}"` |
| DateTime | `"type": "DateTime", "format": "yMMMd"` |
| Sayı / para birimi | `"type": "double", "format": "currency"` (`compact`, `decimalPattern`, `percentPattern`…) |

## Sorun giderme
| Sorun | Çözüm |
|---|---|
| `Undefined name '_locale'` | `locale:` kaldırılır ya da tanımlanır (adım 6b); `MaterialApp`'ten `const` da kaldırılır |
| `MaterialApp` üzerinde `Invalid constant value` | `const MaterialApp(...)` içinde const olmayan bir değer var (ör. `locale: _locale`, `onGenerateTitle`) — `const` kaldırılır |
| `package:flutter_gen/...` bulunamıyor | Bunun yerine `l10n/app_localizations.dart` import edilir; `l10n.yaml` içinden `synthetic-package` silinir |
| `AppLocalizations.of(context)` null dönüyor / hata fırlatıyor | Context `MaterialApp`'in üstünde ya da delegate'ler eklenmemiş |
| ARB değişiklikleri görünmüyor | `flutter gen-l10n` çalıştırılır; hot restart yapılır |
| iOS'ta metin İngilizce görünüyor | `CFBundleLocalizations` eklenir (adım 8) |
| `{` veya `'` ayrıştırmayı bozuyor | `l10n.yaml` içinde `use-escaping: true` ayarlanır ve literal'ler tek tırnağa alınır: `'{'` |
