# nanoid ile Kısa Rastgele ID'ler

[🇬🇧 English](nanoid.md) | 🇹🇷 Türkçe

Uygulamalar özel alfabe ve uzunlukta, kısa ve URL'de güvenle kullanılabilen rastgele id'ler için
[`nanoid`](https://pub.dev/packages/nanoid) **1.0.0** kullanır. Saf Dart'tır.

> Dart portu 2021'den beri güncellenmedi (Dart 3'te eski SDK-constraint kuralı sayesinde çözümlenir).
> `Random.secure()` üzerinde ~20 satırlık bir koddur, bu yüzden risk düşüktür; ama ileride bir Dart sürümü onu
> reddederse kendi fonksiyonunuzla değiştirilir (sona bakın).

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add nanoid
```

### 2. Doğru import'u seçme
| Import | RNG | Dönüş |
|---|---|---|
| `package:nanoid/nanoid.dart` | `Random.secure()` | `String` |
| `package:nanoid/async.dart` | `Random.secure()` | `Future<String>` (aslında asenkron değil) |
| `package:nanoid/non_secure.dart` | `Random()` | `String`: token'lar veya herkese açık id'ler için **asla** |

Hepsi aynı isimleri tanımlar → yalnızca biri import edilir ya da prefix kullanılır.

### 3. Id yardımcısından kullanma
Nano ID üretimi, UUID'lerle aynı `Ids` yardımcısına eklenir ([uuid ile ID Üretme](uuid.tr.md)), örneğin
`lib/ids/ids.dart`:
```dart
import 'package:nanoid/nanoid.dart' as nano;

abstract final class Ids {
  // … UUID helpers

  /// URL-safe (A-Za-z0-9_-), 21 chars ≈ the collision resistance of UUID v4.
  static String nanoId([int size = 21]) => nano.nanoid(size);

  /// No 0/O and 1/I, so codes can be read aloud or typed from a receipt.
  static const orderCodeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  static String orderCode({int length = 8}) => nano.customAlphabet(orderCodeAlphabet, length);
}
```
JS sürümünden farklı olarak `customAlphabet(alphabet, size)` id'yi doğrudan döner (bir üretici fonksiyon değil).

### 4. Ne kadar kısa güvenli?
Çakışma olasılığı alfabe boyutuna ve uzunluğa bağlıdır. 32 karakterlik sipariş kodu alfabesiyle:

| Uzunluk | Olası id sayısı | ~%1 çakışma olasılığına ulaşılan id sayısı |
|---|---|---|
| 6 | 1,07 × 10⁹ | ~4.600 id |
| 8 | 1,1 × 10¹² | ~150.000 id |
| 10 | 1,1 × 10¹⁵ | ~4,7 milyon id |

Kendi değerleriniz için [zelark.github.io/nano-id-cc](https://zelark.github.io/nano-id-cc/) kullanılır. Kısa id'ler
eninde sonunda **mutlaka** çakışır: veritabanında unique index tutulur ve çakışmada yeniden denenir.

### 5. nanoid mi, UUID mi?
| | UUID v7 ([uuid ile ID Üretme](uuid.tr.md)) | Nano ID |
|---|---|---|
| Uzunluk | 36 karakter | 21 (ya da daha kısa) |
| Sıralanabilir | ✅ | ❌ |
| Native DB tipi (`uuid` kolonu) | ✅ | ❌ text |
| Herkese açık, insanlara gösterilen (URL'ler, kodlar) | uzun | ✅ |

Yaygın ayrım: primary key olarak UUID v7, herkese açık tanımlayıcı olarak Nano ID / sipariş kodu.

### 6. Örnek ekran
Örneğin bir `UniqueIdsPage` (`lib/ids/unique_ids_page.dart`) üzerindeki Nano ID bölümü, varsayılan bir id ile bir
sipariş kodunu ve yeniden üretme butonunu gösterir. Yardımcı unit testlerle kapsanır (örneğin `test/ids_test.dart`).

## Package olmadan
```dart
import 'dart:math';

final _random = Random.secure();
String customId(String alphabet, int size) =>
    List.generate(size, (_) => alphabet[_random.nextInt(alphabet.length)]).join();
```
