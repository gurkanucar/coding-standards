# go_router ile Navigasyon

[🇬🇧 English](go-router.md) | 🇹🇷 Türkçe

Uygulamalar, Flutter'ın Router API'si üzerinde URL tabanlı ve deklaratif routing (deep link, tarayıcı URL'leri,
redirect) için [`go_router`](https://pub.dev/packages/go_router) **18.x** kullanır.

> go_router 18, **`material_ui`** package'ına bağlıdır. Uygulama tipini `material_ui`'ın `MaterialApp`'ini
> arayarak tespit eder. Eski `package:flutter/material.dart` `MaterialApp`'i ile sessizce Material geçişleri
> olmayan düz sayfalara düşer. go_router 18 kullanan uygulamalar önce `material_ui`'a geçer:
> [geçiş notlarına](#material_ui-geçişi) bakın.

## Kapsanan durumlar

Aşağıdaki ekran adları (Home, Products, Profile, Checkout) sadece örnek içindir.

| Durum | Örnek | API |
|---|---|---|
| Alt navigasyon, her tab için state korunur | Home / Products / Profile | `StatefulShellRoute.indexedStack` |
| Path parametresi | `/products/2` | `state.pathParameters['id']` |
| Query parametresi | `/products?sort=price` | `state.uri.queryParameters['sort']` |
| Nesne aktarma | ürün listesi → detay | `context.go(location, extra: product)` |
| Sonuç döndürme | profil → isim düzenleme | `await context.push<String>(...)` + `context.pop(value)` |
| Auth guard + başlangıç sayfasına dönüş | `/profile`, `/checkout` | `redirect` + `refreshListenable` + `?from=` |
| Veri taşıyan korumalı route | Satın al → `/checkout?productId=3` | query parametreleri login redirect'inden sağ çıkar (`extra` çıkmaz) |
| Geri dönmeyi kapatma | sipariş tamamlandı | `PopScope(canPop: false)` + `context.go` |
| Kaydedilmemiş değişiklikleri onaylatma | isim düzenleme | `PopScope(canPop: !hasChanges, onPopInvokedWithResult: ...)` |
| Nav bar'ın üstünde tam ekran | isim düzenleme | `parentNavigatorKey: rootNavigatorKey` |
| 404 | bilinmeyen herhangi bir URL | `errorBuilder` |

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add "go_router:^18.0.1"
```

### 2. Tüm adresler tek yerde — `lib/router/routes.dart`
Bütün path'ler tek bir sınıfta tutulur. `'/products'` gibi string'ler widget'lara dağıtılmaz.
```dart
abstract final class Routes {
  static const home = '/';
  static const login = '/login';
  static const products = '/products';
  static String productsSortedBy(String sort) =>
      Uri(path: products, queryParameters: {'sort': sort}).toString();
  static String productDetail(String id) => '$products/$id';
  static const profile = '/profile';
  static const editProfile = '/profile/edit';
  static const checkout = '/checkout';
  static String checkoutFor(String productId) =>
      Uri(path: checkout, queryParameters: {'productId': productId}).toString();
  static const orderComplete = '/order-complete';
  static String orderCompleteFor(String orderId) =>
      Uri(path: orderComplete, queryParameters: {'orderId': orderId}).toString();

  static const protectedPrefixes = [profile, checkout];
}
```
URL'ler `Uri(...)` ile oluşturulur: query değerlerini encode eder (`?q=a b&c` → `?q=a%20b%26c`).

### 3. Router — `lib/router/app_router.dart`
```dart
GoRouter createAppRouter(AuthController auth, {String initialLocation = Routes.home}) {
  final rootNavigatorKey = GlobalKey<NavigatorState>(debugLabel: 'root');

  return GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: initialLocation,
    refreshListenable: auth,                              // re-run redirect on login/logout
    redirect: (context, state) => _authRedirect(auth, state),
    errorBuilder: (context, state) => NotFoundPage(location: state.uri.toString()),
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) => ScaffoldWithNavBar(shell: shell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: Routes.home, builder: (context, state) => const HomePage()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: Routes.products,
              builder: (context, state) => ProductListPage(sort: state.uri.queryParameters['sort']),
              routes: [
                GoRoute(
                  path: ':id',
                  builder: (context, state) {
                    final id = state.pathParameters['id']!;
                    final extra = state.extra;
                    return ProductDetailPage(
                      productId: id,
                      product: extra is Product ? extra : Product.findById(id),   // extra can be missing!
                      fromExtra: extra is Product,
                    );
                  },
                ),
              ],
            ),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(
              path: Routes.profile,
              builder: (context, state) => const ProfilePage(),
              routes: [
                GoRoute(
                  path: 'edit',
                  parentNavigatorKey: rootNavigatorKey,       // above the bottom nav bar
                  builder: (context, state) => EditProfilePage(initialName: state.extra as String? ?? ''),
                ),
              ],
            ),
          ]),
        ],
      ),
      GoRoute(path: Routes.login, builder: (context, state) => LoginPage(from: state.uri.queryParameters['from'])),
      GoRoute(path: Routes.checkout, builder: ...),
      GoRoute(path: Routes.orderComplete, builder: ...),
      // ...other top-level routes (top-level = full screen, no nav bar)
    ],
  );
}
```

### 4. Uygulama — `lib/main.dart`
```dart
class _MainAppState extends State<MainApp> {
  late final GoRouter _router =
      createAppRouter(widget.auth, initialLocation: widget.initialLocation);   // create ONCE

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AuthScope(
      notifier: widget.auth,
      child: MaterialApp.router(                                 // material_ui's MaterialApp
        routerConfig: _router,
        localizationsDelegates: appLocalizationDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
      ),
    );
  }
}
```
`GoRouter` asla `build` içinde oluşturulmaz: her rebuild (ör. dil değişimi) navigasyonu sıfırlar.

## Navigasyon

| Çağrı | Etkisi | Kullanım |
|---|---|---|
| `context.go('/products/2')` | Stack'i route'un hiyerarşisiyle değiştirir (liste → detay) | Tab'lar, linkler, "şuraya git" |
| `context.push('/demos/pdf')` | Üste ekler, `Future<T?>` döner | Detaylar, sayfa olarak dialog'lar, sonuçlar |
| `context.pop([result])` | En üstteki sayfayı kapatır | Geri / değer döndürme |
| `context.replace(location)` | En üstteki sayfayı değiştirir | Wizard adımları |
| `context.canPop()` | Kapatılacak sayfa var mı? | Özel geri butonları |
| `context.goNamed('productDetail', pathParameters: {'id': '2'})` | `go` ile aynı, route `name`'i ile | Sabit yazılmış path'lerden kaçınma |
| `shell.goBranch(index)` | Tab değiştirir, o tab'ın stack'ini korur | Alt navigasyon |

## Veri aktarma

**Path parametresi**: zorunludur, kimliğin parçasıdır.
```dart
GoRoute(path: ':id', builder: (context, state) => ProductDetailPage(productId: state.pathParameters['id']!))
context.go(Routes.productDetail('2'));
```

**Query parametresi**: isteğe bağlıdır; filtre, sıralama, pagination; yer imine eklenebilir.
```dart
builder: (context, state) => ProductListPage(sort: state.uri.queryParameters['sort'])
context.go(Routes.productsSortedBy('price'));
```

**`extra`**: herhangi bir nesne, **URL'de yer almaz**.
```dart
context.go(Routes.productDetail(product.id), extra: product);
```
⚠️ `extra`; web'de sayfa yenilemede, deep link'lerde, tarayıcının ileri/geri butonlarında ve **redirect'lerde**
(ör. login) **kaybolur**. Her zaman bir fallback (id ile arama) bulunur ya da path/query parametreleri kullanılır.
Web'de state geri yükleme için ayrıca `GoRouter(extraCodec: ...)` gerekir.

**Sonuç döndürme**:
```dart
// caller
final newName = await context.push<String>(Routes.editProfile, extra: auth.userName);
if (newName != null) await auth.updateUserName(newName);

// callee
context.pop(_name.text.trim());
```
`go` sonuç döndürmez; sadece `push` döndürür.

## Auth redirect

Redirect şu sırayla karar verir:

```mermaid
flowchart TD
    N["Navigasyon veya auth bildirimi<br/>(refreshListenable)"] --> L{"auth.isLoggedIn?"}
    L -- hayır --> P{"Korumalı konum mu?<br/>/profile, /checkout"}
    P -- evet --> G["/login?from=orijinal URI"]
    P -- hayır --> S["null: kal"]
    L -- evet --> O{"location == /login?"}
    O -- hayır --> S
    O -- evet --> F{"from uygulama içi bir path mi?<br/>/ ile başlar, // ile başlamaz"}
    F -- evet --> B["from'a geri dön"]
    F -- hayır --> H["Routes.home"]
```

```dart
String? _authRedirect(AuthController auth, GoRouterState state) {
  final location = state.matchedLocation;
  final isProtected = Routes.protectedPrefixes.any(location.startsWith);

  if (!auth.isLoggedIn && isProtected) {
    return Uri(path: Routes.login, queryParameters: {'from': state.uri.toString()}).toString();
  }
  if (auth.isLoggedIn && location == Routes.login) {
    final from = state.uri.queryParameters['from'];
    // only in-app paths — prevents open redirects (?from=https://evil.example)
    return from != null && from.startsWith('/') && !from.startsWith('//') ? from : Routes.home;
  }
  return null;   // stay
}
```
- `refreshListenable: auth`: `AuthController.notifyListeners()` tetiklendiğinde redirect yeniden çalışır.
  Login sayfası → `from`'a geri döner; `/profile`'da logout → login sayfası. Login sayfasının kendisi navigasyon yapmaz.
- Redirect'ler **hızlı ve neredeyse senkron** olmalıdır. Auth state'i bellekte tutulur (`main()` içinde `runApp`'ten
  önce geri yüklenir).
- Döngülere dikkat edilir: her zaman bir adres döndüren redirect `redirectLimit`'e (5) takılır ve hata sayfasını gösterir.
- Route bazlı kurallar için `GoRoute(redirect: ...)` vardır.

## Geri dönmeyi kapatma

**Tamamen**: sipariş, ödeme veya logout sonrasında.
```dart
// CheckoutPage: go() replaces the stack, nothing to return to
context.go(Routes.orderCompleteFor(orderId));

// OrderCompletePage
PopScope(
  canPop: false,                                   // Android back, iOS swipe, browser back-to-app
  child: Scaffold(
    appBar: AppBar(automaticallyImplyLeading: false, title: ...),   // no back arrow
    body: FilledButton(onPressed: () => context.go(Routes.home), child: ...),
  ),
)
```

**Koşullu**: kaydedilmemiş değişiklikler varsa.
```dart
PopScope(
  canPop: !_hasChanges,
  onPopInvokedWithResult: (didPop, result) async {
    if (didPop) return;
    if (await confirmDiscardChanges(context) && context.mounted) context.pop();
  },
  child: ...,
)
```
- `WillPopScope` deprecated'dır ve Router API ile çalışmaz. `PopScope` kullanılır.
- Kendi Kaydet butonunuzdan çağrılan `context.pop(result)`, `PopScope` tarafından **engellenmez**; sadece geri
  hareketleri/butonları engellenir.
- Route seviyesinde alternatif: `GoRoute(onExit: (BuildContext context, GoRouterState state) async => confirm)`.
  Sayfada kalmak için `false` döner. **İki** parametreye dikkat edilir (bazı doküman örnekleri hâlâ tek parametre gösterir).

## Alt navigasyon — `lib/router/scaffold_with_nav_bar.dart`
```dart
Scaffold(
  body: shell,                                        // StatefulNavigationShell
  bottomNavigationBar: NavigationBar(
    selectedIndex: shell.currentIndex,
    onDestinationSelected: (index) =>
        shell.goBranch(index, initialLocation: index == shell.currentIndex),   // re-tap → tab root
    destinations: [...],
  ),
)
```
- `indexedStack`, ziyaret edilen her tab'ı canlı tutar (scroll pozisyonu, text field'lar).
- Nav bar'ı örtmesi gereken sayfalar: top-level route'lar ya da `parentNavigatorKey: rootNavigatorKey`.

## Deep link'ler ve web
- **Web:** URL'ler ek ayar olmadan çalışır (`/#/products/2`). Temiz URL'ler için `runApp`'ten önce
  `package:flutter_web_plugins/url_strategy.dart` içindeki `usePathUrlStrategy()` çağrılır ve sunucu tüm path'ler
  için `index.html` dönecek şekilde ayarlanır.
- **Android / iOS:** App Links (intent filter + `assetlinks.json`) / Universal Links (Associated Domains +
  `apple-app-site-association`) konfigüre edilir. go_router path'i alır ve redirect'leri her zamanki gibi çalıştırır.
  Bkz. docs.flutter.dev/ui/navigation/deep-linking.
- Her adres güvenilmeyen girdi olarak ele alınır: id'ler doğrulanır, "bulunamadı" durumu ele alınır.

## material_ui geçişi
go_router 18, pdfrx ≥ 2.5 ve flutter_form_builder 11, `material_ui`'a bağlıdır. Geçiş adımları:
1. `dart fix --apply --code=migrate_design_widgets`, `package:flutter/material.dart` import'larını
   `package:material_ui/material_ui.dart` olarak yeniden yazar.
2. Localization delegate'leri `material_ui`'dan alınır. Üretilen `AppLocalizations.localizationsDelegates` hâlâ
   `flutter_localizations`'ı gösterir; material_ui widget'ları bunu göremez → "No MaterialLocalizations found".
   ```dart
   final List<LocalizationsDelegate<dynamic>> appLocalizationDelegates = [
     AppLocalizations.delegate,
     ...GlobalMaterialLocalizations.delegates,     // material_ui: Widgets + Material + Cupertino
     FormBuilderLocalizations.delegate,
   ];
   ```
3. Hâlâ `flutter/material.dart` kullanan package'lar (ör. `country_flags`, `photo_view`), Material ata widget'ına
   ihtiyaç duymadıkları sürece `MaterialUiCompatibilityBridge` olmadan çalışır (bu bridge deprecated'dır).

## Test — `test/router_test.dart`
Gerçek uygulama, mock'lanmış storage ile istenen adreste başlatılır:
```dart
Future<AuthController> pumpApp(WidgetTester tester, {String location = Routes.home, bool signedIn = false}) async {
  FlutterSecureStorage.setMockInitialValues(signedIn ? {'auth_token': 't', 'auth_user_name': 'Ada'} : {});
  final auth = AuthController();
  await auth.restore();
  await tester.pumpWidget(MainApp(auth: auth, initialLocation: location));
  await tester.pumpAndSettle();
  return auth;
}

testWidgets('protected route redirects to login, then back after sign in', (tester) async {
  await pumpApp(tester, location: Routes.profile);
  expect(find.text('Sign in to open /profile'), findsOneWidget);
  await tester.enterText(find.byType(TextField), 'Ada');
  await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
  await tester.pumpAndSettle();
  expect(find.text('Signed in as Ada'), findsOneWidget);
});
```
En azından şunlar test edilir: redirect + geri dönüş, logout redirect'i, path parametresi, `extra`, query
parametresi, 404, geri dönülemeyen checkout akışı, login'den sağ çıkan query parametresi, `push`/`pop` sonucu,
kaydedilmemiş değişiklik dialog'u (`tester.binding.handlePopRoute()` = Android geri butonu).
- `enterText`'ten sonra, `enabled` durumu metne bağlı bir butona dokunmadan önce `pumpAndSettle()` çağrılır.

## Sorun giderme
| Sorun | Çözüm |
|---|---|
| Sayfa geçişi yok / düz hata sayfası | `flutter/material`'ın `MaterialApp`'i kullanılıyor → `material_ui`'ın `MaterialApp.router`'ı kullanılır |
| `No MaterialLocalizations found` | `material_ui` `GlobalMaterialLocalizations.delegates` kullanılır |
| Dil/tema değişiminde navigasyon sıfırlanıyor | `GoRouter` `build` içinde oluşturulmuş → `State` içinde bir kez oluşturulur |
| `state.extra` null | URL/yenileme/redirect ile açılmış → id ile aramaya düşülür ya da parametre kullanılır |
| Redirect döngüsü / "too many redirects" | Bir redirect kendi hedefi için hiç `null` dönmüyor |
| "Geri yok" sayfasında geri butonu hâlâ çalışıyor | `PopScope(canPop: false)` eksik ya da sayfa bir stack'e `push` edilmiş |
| Login navigasyon yapmıyor | `refreshListenable` ayarlanmamış ya da `notifyListeners()` çağrılmamış |
