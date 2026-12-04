# showcaseview ile Özellik Turu

[🇬🇧 English](showcaseview.md) | 🇹🇷 Türkçe

Uygulamalar widget'ları bir tooltip ile adım adım vurgulamak ("coach marks") için
[`showcaseview`](https://pub.dev/packages/showcaseview) **5.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add showcaseview
```

### 2. Kaydetme, başlatma, kaydı silme (v5 API)

v5, `ShowCaseWidget` sarmalayıcısını ve `ShowCaseWidget.of(context)`'i kaldırdı. Bunun yerine sayfanın state'inde
bir `ShowcaseView` kaydedilir:

```dart
import 'package:showcaseview/showcaseview.dart';

class _FeatureTourPageState extends State<FeatureTourPage> {
  static const scope = 'featureTour';
  final _searchKey = GlobalKey();
  final _firstItemKey = GlobalKey();
  final _fabKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    ShowcaseView.register(
      scope: scope,                 // named scope: tours on different pages don't collide
      enableAutoScroll: true,       // scroll off-screen targets into view
      onFinish: () { /* save "tour seen" */ },
    );
    // Targets need a size → start after the first frame.
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => ShowcaseView.getNamed(scope).startShowCase([_searchKey, _firstItemKey, _fabKey]),
    );
  }

  @override
  void dispose() {
    ShowcaseView.getNamed(scope).unregister();
    super.dispose();
  }
}
```

Scope kullanılmıyorsa `ShowcaseView.register()` / `ShowcaseView.get()` kullanılır.

### 3. Hedefleri sarmalama

```dart
Showcase(
  key: _fabKey,
  scope: scope,
  title: l10n.tourFabTitle,
  description: l10n.tourFabBody,
  titleTextStyle: theme.textTheme.titleMedium!.copyWith(color: colors.onSurface),
  descTextStyle: theme.textTheme.bodyMedium!.copyWith(color: colors.onSurfaceVariant),
  tooltipBackgroundColor: colors.surfaceContainerHigh,
  targetShapeBorder: const CircleBorder(),            // highlight shape
  tooltipActions: [
    TooltipActionButton(type: TooltipDefaultActionType.previous, name: l10n.previous),
    TooltipActionButton(type: TooltipDefaultActionType.next, name: l10n.next),
    TooltipActionButton(type: TooltipDefaultActionType.skip, name: l10n.skip),
  ],
  child: FloatingActionButton(onPressed: () {}, child: const Icon(Icons.add)),
)
```

- `name:` varsayılan aksiyon etiketlerini yerelleştirir (verilmezse İngilizce kalır).
- Tamamen özel bir buton için `TooltipActionButton.custom(button: ...)` kullanılır.
- Tamamen özel bir tooltip için `Showcase.withWidget(container: ..., height:, width:)` kullanılır.

### 4. material_ui notları

`package:material_ui` kullanan uygulamalar için: material_ui uygulamasında sarmalayıcı olmadan çalışır (test
edildi). Varsayılanları legacy yedek temayı okur; bu yüzden `titleTextStyle`, `descTextStyle`,
`tooltipBackgroundColor` ve aksiyon butonu renkleri uygulamanın temasından verilir. Aksi halde tooltip dark mode'u
yok sayar.

### 5. Örnek ekran

Bir özellik turu demo ekranı (örneğin `lib/tour/feature_tour_page.dart`) turu otomatik başlatabilir (arama ikonu →
listenin ilk elemanı → FAB), turu yeniden başlatan bir "Start tour" butonu sunabilir ve tur bitince bir snackbar
gösterebilir.

## Bir kez gösterme

`onFinish` / `onDismiss` tetiklendiğinde bir flag saklanır (örneğin [Hive CE ile Key-Value Storage](hive.tr.md) ile) ve
`startShowCase` sadece flag yoksa çağrılır. Sonradan yeni adımlar eklendiğinde key içindeki versiyon numarası
artırılır.

## Notlar

- Tur başladığında her `GlobalKey`, mount edilmiş tam olarak bir `Showcase`'e bağlı olmalıdır.
- Tur bir dialog'un üstünde veya bir route geçişi sırasında başlatılmaz: post-frame callback beklenir.
