# introduction_screen ile Onboarding

[🇬🇧 English](introduction-screen.md) | 🇹🇷 Türkçe

Uygulamalar noktalı (dots) ve Skip / Next / Done butonlu, kaydırılabilir tanıtım sayfaları için
[`introduction_screen`](https://pub.dev/packages/introduction_screen) **3.1.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Neden 4.0.0 değil de 3.1.6

4.0.0, `flutter_keyboard_visibility` **^8** ister; bu da `flutter_keyboard_visibility` **7** kullanan uygulamalarla
çakışır (bkz. [Klavye Görünürlüğü](keyboard-visibility.tr.md)). O package yükseltilene kadar 3.1.x'e sabitlenir:

```bash
flutter pub add introduction_screen:^3.1.6
```

4.x'te `override*` parametreleri dokunma callback'ini alan builder'lardır; 3.1.x'te ise düz widget'lardır
(bkz. adım 3).

## Adımlar

### 1. Sayfalar

```dart
PageViewModel(
  title: l10n.onboardingPage1Title,          // or titleWidget:
  body: l10n.onboardingPage1Body,            // or bodyWidget:
  image: Icon(Icons.waving_hand, size: 140, color: colors.primary),  // Image.asset / SvgPicture / Lottie
  decoration: PageDecoration(
    titleTextStyle: theme.textTheme.headlineMedium!.copyWith(color: colors.onSurface),
    bodyTextStyle: theme.textTheme.bodyLarge!.copyWith(color: colors.onSurfaceVariant),
    pageColor: colors.surface,
  ),
)
```

### 2. material_ui notları

`package:material_ui` kullanan uygulamalar için: package `flutter/material.dart` üzerine kuruludur ve kendi legacy
`Scaffold`'unu getirir, bu yüzden material_ui uygulamasında **çökmez**. Ama varsayılanları uygulamanın temasını
değil legacy yedek temayı okur; bu yüzden renkler açıkça verilir: `PageDecoration` metin stilleri / `pageColor`,
`globalBackgroundColor`, `DotsDecorator.activeColor`.

### 3. Temalı butonlu ekran

```dart
final _introKey = GlobalKey<IntroductionScreenState>();

IntroductionScreen(
  key: _introKey,
  pages: pages,
  globalBackgroundColor: colors.surface,
  showSkipButton: true,
  // 3.1.x: override* are plain widgets → drive navigation through the state.
  overrideSkip: TextButton(onPressed: () => _introKey.currentState?.skipToEnd(), child: Text(l10n.skip)),
  overrideNext: TextButton(onPressed: () => _introKey.currentState?.next(), child: Text(l10n.next)),
  overrideDone: FilledButton(onPressed: _finish, child: Text(l10n.done)),
  onDone: _finish,                  // assert: required when `done`/`overrideDone` is set
  dotsDecorator: DotsDecorator(     // re-exported by introduction_screen, no extra import
    color: colors.outlineVariant,
    activeColor: colors.primary,
    activeSize: const Size(22, 10),
    activeShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
  ),
)
```

Override kullanılmıyorsa `skip: Text(...)`, `next: Icon(...)`, `done: Text(...)` verilir (`showNextButton` true
olduğu sürece `next` zorunludur). Diğer state metotları: `previous()`, `animateScroll(page)`.

### 4. Sadece bir kez gösterme

```dart
Future<void> _finish() async {
  await Hive.box<String>(HiveBoxes.settings).put('onboardingCompleted', 'true');
  if (mounted) await Navigator.of(context).maybePop();   // or context.go(Routes.home)
}
```

Gerçek bir uygulamada bu ekrana bir `go_router` redirect'i ile yönlendirilir (bkz. [go_router ile Navigasyon](go-router.tr.md)):

```dart
redirect: (context, state) {
  if (!OnboardingPage.isCompleted && state.matchedLocation != Routes.onboarding) return Routes.onboarding;
  return null;
},
```

### 5. Örnek ekran

Bir onboarding demo ekranı (örneğin `lib/onboarding/onboarding_page.dart`) üç sayfadan oluşabilir; Done flag'i
kaydeder ve sayfayı kapatır. Ekran açılışta değil bir menüden açılıyorsa redirect'e gerek yoktur.
`test/onboarding_test.dart` gibi bir widget test'iyle kapsanır (Next → Next → Done ve Skip).

## Notlar

- Kısa tutulur (≤ 3–4 sayfa) ve atlamaya her zaman izin verilir.
- Permission'lar hepsi birden açılışta değil, onları açıklayan sayfada istenir.
