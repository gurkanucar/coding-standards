# equatable ile Değer Eşitliği

[🇬🇧 English](equatable.md) | 🇹🇷 Türkçe

Uygulamalar, `==` ve `hashCode`'u elle yazmadan veya code generation çalıştırmadan değere göre karşılaştırmak için
[`equatable`](https://pub.dev/packages/equatable) **2.x** kullanır. Saf Dart'tır, tüm platformlarda çalışır.

## Neden
```dart
class Person {
  const Person(this.name);
  final String name;
}

Person('Bob') == Person('Bob');   // false — compares identity
[1, 2] == [1, 2];                 // false — lists too
```
Bu durum testlerde `expect(a, b)`'yi, `Set`/`Map` key'lerini, `ValueNotifier`/state management'taki
"değişti mi?" kontrollerini (fazladan rebuild'ler) ve stream'lerdeki `distinct()`'i bozar.

## Adımlar

### 1. Dependency'yi ekle
```bash
flutter pub add equatable
```

### 2. `Equatable`'dan türet ve alanları `props` içinde listele
```dart
import 'package:equatable/equatable.dart';

class DeviceSummary extends Equatable {
  const DeviceSummary({
    required this.platform,
    required this.model,
    required this.osVersion,
    this.isPhysicalDevice,
  });

  final String platform;
  final String model;
  final String osVersion;
  final bool? isPhysicalDevice;

  @override
  List<Object?> get props => [platform, model, osVersion, isPhysicalDevice];
}
```
Kurallar:
- **Tüm alanlar `final`'dır** (immutable). `props` içindeki değiştirilebilir bir alan `Set`/`Map` aramalarını bozar.
- **Eşitliği belirleyen her alan `props`'a girer.** Unutulan bir alan, sessizce "eşit" sayılan nesneler demektir.
- Bir alan nullable ise `List<Object?>` kullanılır.
- `props` içindeki koleksiyonlar (List/Set/Map) **içeriğe göre** karşılaştırılır.

### 3. Zaten bir üst sınıf var mı? Mixin'i kullan
```dart
class EquatableDateTime extends DateTime with EquatableMixin {
  EquatableDateTime(super.year, [super.month, super.day]);

  @override
  List<Object> get props => [year, month, day];
}
```
Alt sınıf: `List<Object?> get props => [...super.props, extraField];`

### 4. `toString`
```dart
@override
bool get stringify => true;   // DeviceSummary(Android, Pixel 9, Android 16, true)
```
Global: `EquatableConfig.stringify = true;`. Varsayılan değer **debug'da true, release'de false**'tur.
Sınıf bazındaki override önceliklidir.

## Tipik kullanımlar

**1. Model eşitliği:** örneğin `lib/device_info/device_summary.dart` (yukarıya ve
[Cihaz Bilgisi](device-info.tr.md) dokümanına bakın).

**2. Stream event'lerindeki tekrarları eleme:** örneğin `lib/connectivity/connectivity_status.dart`:
```dart
class ConnectivityStatus extends Equatable {
  const ConnectivityStatus(this.results);

  final List<ConnectivityResult> results;

  bool get isOnline => results.any((result) => result != ConnectivityResult.none);

  @override
  List<Object?> get props => [results];
}
```
`connectivity_plus` `List<ConnectivityResult>` yayar ve iOS/macOS aynı değeri tekrar edebilir
(bkz. [Bağlantı Durumu (Connectivity)](connectivity.tr.md)). `ValueNotifier` sadece `newValue != oldValue` olduğunda
bildirim yapar, bu yüzden:
- ham `List` → her event UI'ı yeniden build eder (listeler hiçbir zaman `==` değildir),
- `ConnectivityStatus` → tekrarlar atlanır.

**3. Form sonucu:** örneğin `lib/forms/sign_up_data.dart` içindeki `SignUpData`
([flutter_form_builder ile Formlar](form-builder.tr.md)).

## Testler — `test/equatable_test.dart`
```dart
const pixel = DeviceSummary(platform: 'Android', model: 'Google Pixel 9', osVersion: 'Android 16');
const other = DeviceSummary(platform: 'Android', model: 'Google Pixel 9', osVersion: 'Android 16');

test('instances with the same values are equal', () {
  expect(pixel, other);
  expect(pixel.hashCode, other.hashCode);
  expect({pixel, other}, hasLength(1));
});

test('ValueNotifier skips duplicate statuses', () {
  final notifier = ValueNotifier<ConnectivityStatus?>(null);
  var notifications = 0;
  notifier.addListener(() => notifications++);

  notifier.value = const ConnectivityStatus([ConnectivityResult.wifi]);
  notifier.value = const ConnectivityStatus([ConnectivityResult.wifi]); // duplicate
  expect(notifications, 1);
});
```

## Ne zaman kullanılmaz
- Kimliği olan entity'ler (`id`'si olan `User`): aynı isimli iki kullanıcı aynı kullanıcı değildir.
  `props`'a sadece `id` konur ya da Equatable kullanılmaz.
- Değiştirilebilir (mutable) sınıflar / widget'lar / controller'lar.
- Çok sık karşılaştırılan büyük listeler: derin karşılaştırma her `==`'de O(n) maliyetlidir.
- `copyWith`, JSON, union gerekiyor mu? Bunun yerine code generation (`freezed`, `dart_mappable`) düşünülür.
