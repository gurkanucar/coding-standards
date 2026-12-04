# pinput ile OTP / PIN Girişi

[🇬🇧 English](pinput.md) | 🇹🇷 Türkçe

Uygulamalar kod girişi için [`pinput`](https://pub.dev/packages/pinput) **6.0.x** kullanır: özelleştirilebilir,
SMS autofill, doğrulama ve tema desteği vardır. Aşağıdaki örnekler **"rounded filled"** stilini kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add pinput
```

### 2. material_ui uyumluluğu

Bu adım `package:material_ui` kullanan uygulamalar için geçerlidir (bkz. [Çoklu Dil Desteği (Localization)](localization.tr.md)).
pinput hâlâ `package:flutter/material.dart` üzerine kuruludur ve legacy ata widget'ları arar (assert). Test edilen
sonuçlar:

| Kurulum | Sonuç |
|---|---|
| `Pinput` doğrudan material_ui `Scaffold` içinde | ❌ `No Material widget found` |
| + legacy `Material` sarmalayıcı | ❌ `No MaterialLocalizations found` |
| + legacy `Material` sarmalayıcı **ve** `flutter_localizations` delegate'i | ✅ |

Bu yüzden iki şey gerekir.

`lib/l10n/app_localization_delegates.dart`:

```dart
import 'package:flutter_localizations/flutter_localizations.dart' as legacy;

const appLocalizationDelegates = [
  AppLocalizations.delegate,
  ...GlobalMaterialLocalizations.delegates,   // material_ui
  FormBuilderLocalizations.delegate,
  legacy.GlobalMaterialLocalizations.delegate, // legacy flutter/material
];
```

`lib/widgets/legacy_material_scope.dart`:

```dart
import 'package:flutter/material.dart' as legacy;

class LegacyMaterialScope extends StatelessWidget {
  const LegacyMaterialScope({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) =>
      legacy.Material(type: legacy.MaterialType.transparency, child: child);
}
```

Hâlâ `flutter/material.dart` kullanan bir uygulamada ikisine de gerek yoktur.

### 3. Rounded filled teması

```dart
final colors = Theme.of(context).colorScheme;

final defaultPinTheme = PinTheme(
  width: 56,
  height: 60,
  textStyle: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: colors.onSurface),
  decoration: BoxDecoration(
    color: colors.surfaceContainerHighest,       // template: Color.fromRGBO(222, 231, 240, .57)
    borderRadius: BorderRadius.circular(12),
    border: Border.all(color: Colors.transparent),
  ),
);
final focusedPinTheme = defaultPinTheme.copyWith(
  width: 64,
  height: 68,                                    // the focused pin grows
  decoration: defaultPinTheme.decoration!.copyWith(border: Border.all(color: colors.primary, width: 2)),
);
final submittedPinTheme = defaultPinTheme.copyDecorationWith(color: colors.primaryContainer);
final errorPinTheme = defaultPinTheme.copyDecorationWith(
  color: colors.errorContainer,
  border: Border.all(color: colors.error),
);
```

Şablondaki sabit renkler yerine `colorScheme` kullanılır; böylece giriş alanı dark mode'da da doğru görünür.

### 4. Giriş alanı

```dart
LegacyMaterialScope(
  child: Pinput(
    length: 4,
    controller: _codeController,
    focusNode: _codeFocus,
    autofocus: true,
    defaultPinTheme: defaultPinTheme,
    focusedPinTheme: focusedPinTheme,
    submittedPinTheme: submittedPinTheme,
    errorPinTheme: errorPinTheme,
    separatorBuilder: (index) => const SizedBox(width: 12),
    hapticFeedbackType: HapticFeedbackType.lightImpact,
    validator: (pin) => pin == '2222' ? null : l10n.otpInvalid,
    pinputAutovalidateMode: PinputAutovalidateMode.onSubmit,
    onCompleted: (pin) => verify(pin),
  ),
)
```

- `Pinput` bir `FormField`'dır: bir `Form` içinde `formKey.currentState!.validate()` onun validator'ını da çalıştırır.
- Sunucu tarafı kontroller için istek başarısız olduktan sonra `forceErrorState: true` + `errorText:` verilir.
- Gizli PIN: `obscureText: true` (isteğe bağlı olarak `obscuringWidget:`).
- Sabit yükseklikli bir `SizedBox` ile sarılmaz: hata metni Pinput içinde kutucukların altında çizilir ve validator
  başarısız olunca taşar ("RenderFlex overflowed").

### 5. SMS autofill

- **iOS / web**: otomatiktir. Varsayılan `autofillHints` değeri `oneTimeCode`'dur; iOS kodu klavyenin üstünde önerir.
- **Android**: pinput 6'da hazır bir retriever yoktur. Package'ın `SmsRetriever` interface'i örneğin
  [`smart_auth`](https://pub.dev/packages/smart_auth) (SMS Retriever / User Consent API) ile implement edilir ve
  `smsRetriever:` parametresine verilir. Retriever API için SMS uygulamanın hash'ini içermelidir.

### 6. Örnek ekran

Bir OTP demo ekranı (örneğin `lib/otp/otp_page.dart`, "OTP code (pinput)") 4 haneli rounded filled bir giriş (demo
kodu **2222**), Verify / Clear butonları ve 6 haneli gizli bir PIN örneği gösterebilir; `test/otp_test.dart` gibi
bir widget test'iyle kapsanır.

## Notlar

- Widget test'leri: autofocus'lu alanın imleci sonsuza kadar yanıp söner, bu yüzden `pumpAndSettle()` timeout'a
  uğrar. Bunun yerine `pump(const Duration(milliseconds: 500))` kullanılır.
- Gerçek OTP'ler asla istemcide kontrol edilmez. Yukarıdaki örnek sadece gösterim amacıyla yerel karşılaştırma yapar.
