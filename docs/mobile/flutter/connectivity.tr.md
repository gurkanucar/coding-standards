# Bağlantı Durumu (Connectivity)

[🇬🇧 English](connectivity.md) | 🇹🇷 Türkçe

Uygulamalar hangi ağ tiplerinin aktif olduğunu (Wi-Fi, mobil, ethernet, VPN…) öğrenmek ve değişiklikleri bir
stream olarak almak için [`connectivity_plus`](https://pub.dev/packages/connectivity_plus) **7.x** kullanır.

| Android | iOS | macOS | Web | Linux | Windows |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

> ⚠️ **Bağlantı ≠ internet.** `wifi` sadece bir Wi-Fi arayüzünün açık olduğunu gösterir. Bu, giriş sayfasının
> arkasında kalan bir otel/havalimanı ağı olabilir ya da internete hiç çıkışı olmayabilir. Bu plugin yüzünden hiçbir
> istek atlanmaz; timeout ve ağ hataları her zaman ele alınır. Plugin UX için kullanılır (çevrimdışı banner'ı,
> "bağlantı gelince tekrar dene").

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add connectivity_plus
```
- **Android:** bir şey gerekmez; plugin'in manifest'i `ACCESS_NETWORK_STATE` ekler.
- **iOS / macOS:** bir şey gerekmez.
- **Linux:** makinede NetworkManager gerekir (çoğu masaüstü dağıtımında varsayılandır).
- Gereksinimler: Java 17, AGP ≥ 8.12.1, iOS ≥ 13, macOS ≥ 10.15.

### 2. Bir kez kontrol et
```dart
import 'package:connectivity_plus/connectivity_plus.dart';

final List<ConnectivityResult> results = await Connectivity().checkConnectivity();

if (results.contains(ConnectivityResult.none)) {
  // no network interface
} else if (results.contains(ConnectivityResult.wifi)) {
  // Wi-Fi (Android reports only Wi-Fi when Wi-Fi and mobile are both on)
}
```
v6'dan beri API bir **`List`** döner: aynı anda birden fazla arayüz aktif olabilir (ör. `[wifi, vpn]`).

### 3. Değişiklikleri dinle
```dart
StreamSubscription<List<ConnectivityResult>>? _subscription;

@override
void initState() {
  super.initState();
  _subscription = Connectivity().onConnectivityChanged.listen((results) {
    // update UI
  });
}

@override
void dispose() {
  _subscription?.cancel();   // always cancel
  super.dispose();
}
```

### 4. Tekrarları eleyen state'li servis — `lib/connectivity/`

`connectivity_status.dart` (Equatable, bkz. [equatable ile Değer Eşitliği](equatable.tr.md)):
```dart
class ConnectivityStatus extends Equatable {
  const ConnectivityStatus(this.results);

  final List<ConnectivityResult> results;

  /// Some network interface is up. Does NOT guarantee internet access.
  bool get isOnline => results.any((result) => result != ConnectivityResult.none);

  @override
  List<Object?> get props => [results];
}
```

`connectivity_service.dart`:
```dart
class ConnectivityService {
  ConnectivityService({Connectivity? connectivity})
      : _connectivity = connectivity ?? Connectivity();

  final Connectivity _connectivity;
  StreamSubscription<List<ConnectivityResult>>? _subscription;

  /// null until the first check; only notifies on real changes (Equatable).
  final status = ValueNotifier<ConnectivityStatus?>(null);

  Future<void> start() async {
    _subscription ??= _connectivity.onConnectivityChanged.listen(_update);
    await refresh();
  }

  Future<void> refresh() async => _update(await _connectivity.checkConnectivity());

  void _update(List<ConnectivityResult> results) =>
      status.value = ConnectivityStatus(results);

  Future<void> dispose() async {
    await _subscription?.cancel();
    _subscription = null;
    status.dispose();
  }
}
```
- `start()` çağrılır. Stream mevcut durumu hemen yaymaz; bu yüzden başta bir `checkConnectivity()` yapılır.
- Testlerde mock'lanabilmesi için `Connectivity` constructor'dan inject edilir.

### 5. Sayfa — `lib/connectivity/connectivity_page.dart`
Bağlantı sayfası (örneğin `ConnectivityPage`) çevrimiçi/çevrimdışı ikonunu, aktif tipleri, "Check again"
butonunu ve Android/iOS/macOS'ta `app_settings` üzerinden "Wi-Fi settings" butonunu
([Sistem Uygulama Ayarlarını Açma](app-settings.tr.md)) gösterir.
```dart
ValueListenableBuilder<ConnectivityStatus?>(
  valueListenable: _service.status,
  builder: (context, status, _) {
    if (status == null) return const CircularProgressIndicator();
    return ListTile(
      leading: Icon(status.isOnline ? Icons.wifi : Icons.wifi_off),
      title: Text(status.isOnline ? l10n.connectivityOnline : l10n.connectivityOffline),
      subtitle: Text(l10n.connectivityTypes(status.results.map((r) => r.name).join(', '))),
    );
  },
)
```

## Her platformun döndürdüğü değerler

| | Android | iOS | Web | macOS | Windows | Linux |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| wifi | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| ethernet | ✅ | ✅ | | ✅ | ✅ | ✅ |
| mobile | ✅ | ✅ | | ✅ | | |
| vpn | ✅ | | | | ✅ | ✅ |
| bluetooth | ✅ | | | | | ✅ |
| satellite | ✅ | ✅ | | | | |
| other | ✅ | ✅ | | ✅ | ✅ | ✅ |
| none | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Platform notları
- **Android 8+:** uygulama **arka plandayken** değişiklikler iletilmez. Uygulama ön plana döndüğünde `refresh()`
  çağrılır (`AppLifecycleListener(onResume: service.refresh)`).
- **iOS / macOS:** `NWPathMonitor` tekrarlanan veya gidip gelen değerler (`none` ardından `wifi`) yayabilir.
  Uygulama banner gösteriyorsa debounce uygulanır; birebir aynı değerleri Equatable zaten eler. VPN `other` olarak görünür.
  iOS **simülatörü** Mac'in Wi-Fi'ı değiştiğinde güncellenmeyebilir; gerçek cihazda test edilir.
- **Web:** `navigator.onLine` üzerinden sadece `wifi` (çevrimiçi) veya `none` (çevrimdışı); SSID veya gerçek tip yoktur.
- **Gerçek internet kontrolü:** uygulamanın kendi backend'ine kısa timeout'lu hafif bir istek atılır
  (ör. `HEAD /health`) ya da bir reachability package'ı kullanılır. Bağlantı tipine güvenilmez.

## Test
- Model unit test ile test edilir (örneğin `test/equatable_test.dart` içinde): eşitlik ve `ValueNotifier` tekrar eleme.
- Widget testlerinde platform channel yoktur. Gerçek plugin yerine `ConnectivityService`'e sahte bir
  `Connectivity` verilir.
