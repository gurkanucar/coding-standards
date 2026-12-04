# Klavye Görünürlüğü

[🇬🇧 English](keyboard-visibility.md) | 🇹🇷 Türkçe

Uygulamalar, ekran klavyesinin ne zaman açılıp kapandığını öğrenmek ve bir alanın dışına dokunulduğunda klavyeyi
kapatmak için [`flutter_keyboard_visibility`](https://pub.dev/packages/flutter_keyboard_visibility) **7.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | her zaman `false` | her zaman `false` | her zaman `false` | her zaman `false` |

Masaüstünde ekran klavyesi yoktur; web'de ise package şu an her zaman `false` döner.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add flutter_keyboard_visibility
```
Native kurulum gerekmez. v7, AGP 9 / Java 17 ile build olur (eski 5.x/6.x fork'larında Android namespace sorunları vardı).

### 2. Dışarı dokununca klavyeyi kapat
```dart
import 'package:flutter_keyboard_visibility/flutter_keyboard_visibility.dart';

return KeyboardDismissOnTap(
  child: Scaffold(...),
);
```
- Varsayılan olarak butonlara/diğer etkileşimli widget'lara yapılan dokunuşlar "dışarı" **sayılmaz**.
  `dismissOnCapturedTaps: true` her dokunuşta klavyeyi kapatır.
- `IgnoreKeyboardDismiss(child: ...)` bir alanı hariç tutar (ör. klavyenin üstündeki emoji çubuğu).
- Uygulama genelinde alternatif; böylece her route bunu alır:
  ```dart
  MaterialApp(
    builder: (context, child) => KeyboardDismissOnTap(child: child!),
    ...
  )
  ```

### 3. Görünürlük değişince yeniden build et
**a) Builder** (lokal, en basit):
```dart
KeyboardVisibilityBuilder(
  builder: (context, isKeyboardVisible) => isKeyboardVisible
      ? const SizedBox.shrink()                 // hide hint/illustration/footer
      : Text(l10n.keyboardTip),
)
```

**b) Provider** (altındaki her yerden okunur):
```dart
KeyboardVisibilityProvider(child: const MyPage());

// inside MyPage
final isKeyboardVisible = KeyboardVisibilityProvider.isKeyboardVisible(context);
```

**c) Controller** (widget olmayan kod, yan etkiler):
```dart
final controller = KeyboardVisibilityController();
late final StreamSubscription<bool> _subscription;

@override
void initState() {
  super.initState();
  debugPrint('visible now: ${controller.isVisible}');
  _subscription = controller.onChange.listen((visible) {
    if (!visible) _saveDraft();
  });
}

@override
void dispose() {
  _subscription.cancel();
  super.dispose();
}
```

## Örnek — bir form sayfası
Bir form sayfası (örneğin `lib/forms/sign_up_form_page.dart`, bkz.
[flutter_form_builder ile Formlar](form-builder.tr.md)):
- Sayfanın tamamı `KeyboardDismissOnTap` ile sarılır.
- App bar'daki ikon `Icons.keyboard` / `Icons.keyboard_hide` arasında değişir.
- "Tap outside a field to close the keyboard." ipucu klavye açıkken gizlenir.

## Package gerçekten gerekli mi?
Basit durumlarda Flutter bunu dependency olmadan yapabilir:
```dart
final isKeyboardVisible = MediaQuery.viewInsetsOf(context).bottom > 0;   // rebuilds on change
FocusManager.instance.primaryFocus?.unfocus();                           // close keyboard
```
Stream/controller, hazır `KeyboardDismissOnTap` (`IgnoreKeyboardDismiss` ile birlikte) veya kolay test override'ları
gerektiğinde package kullanılır. `viewInsets` başka sebeplerle de sıfırdan farklı olabilir (ör. yüzen klavyeler,
bazı tabletler); bu yüzden yaklaşık bir değer olarak ele alınır.

## Test
```dart
setUp(() => KeyboardVisibilityTesting.setVisibilityForTesting(false));

testWidgets('keyboard tip is hidden while the keyboard is visible', (tester) async {
  KeyboardVisibilityTesting.setVisibilityForTesting(true);
  await tester.pumpWidget(wrap(const SignUpFormPage()));
  await tester.pumpAndSettle();
  expect(find.text('Tap outside a field to close the keyboard.'), findsNothing);
});
```
`wrap`, localization delegate'leriyle bir `MaterialApp` kuran test yardımcısıdır (bkz.
[flutter_form_builder ile Formlar](form-builder.tr.md) içindeki test bölümü).
Override **globaldir**, bu yüzden `setUp` içinde sıfırlanır. Builder'lar/provider'lar mock için `controller:` da kabul eder.

## Notlar
- `Scaffold(resizeToAvoidBottomInset: true)` (varsayılan) içeriği zaten yukarı kaydırır; bu package layout için değil,
  *tepki vermek* (widget gizleme/gösterme, taslak kaydetme) içindir.
- Odaklı alanı içeren widget'ları gizlemek klavyeyi kapatır. Sadece dekorasyon gizlenir.
