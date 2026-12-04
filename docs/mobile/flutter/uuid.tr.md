# uuid ile ID Üretme

[🇬🇧 English](uuid.md) | 🇹🇷 Türkçe

Uygulamalar RFC 9562 UUID'leri (v1, v4, v5, v6, v7, v8) için [`uuid`](https://pub.dev/packages/uuid) **4.6.x**
kullanır. Saf Dart'tır ve varsayılan olarak kriptografik olarak güvenli bir RNG kullanır.

## Adımlar

### 1. Dependency ekleme
```bash
flutter pub add uuid
```

### 2. Üretimi tek yerde tutma
Tüm id üretimi tek bir yardımcıda durur, örneğin `lib/ids/ids.dart`; uygulamanın geri kalanı `Uuid()`'yi doğrudan
değil, `Ids`'i çağırır:
```dart
abstract final class Ids {
  static const _uuid = Uuid();

  static String uuidV4() => _uuid.v4();
  static String uuidV7() => _uuid.v7();
  static String uuidV5(String name, {Namespace namespace = Namespace.url}) => _uuid.v5(namespace.value, name);
  static bool isValidUuid(String value) => Uuid.isValidUUID(fromString: value);
}
```
Yardımcı unit testlerle kapsanır (örneğin `test/ids_test.dart`).

### 3. Hangi versiyon?
| Versiyon | İçerik | Kullanım |
|---|---|---|
| **v7** | Unix ms zaman damgası + rastgele | **Veritabanı primary key'leri**, mesaj/olay id'leri: oluşturma zamanına göre sıralanır, böylece B-tree index'leri kompakt kalır |
| **v4** | 122 rastgele bit | Sıranın önemsiz olduğu ya da oluşturma zamanının sızmaması gereken id'ler |
| **v5** | namespace + isim'in SHA-1'i | Deterministik id'ler: aynı girdi → aynı UUID (idempotency key'leri, harici kaynaklar için id'ler) |
| v1 / v6 | zaman damgası + node | Eski; kullanılmaz |

İstemcide üretilen id'ler kayıtların offline oluşturulmasına ve iyimser (optimistic) olarak eklenmesine izin verir
([flutter_chat_ui ile Sohbet Ekranları](flutter-chat-ui.tr.md) içindeki sohbet mesajları v7 kullanır).

### 4. Doğrulama ve ayrıştırma
```dart
Uuid.isValidUUID(fromString: input);                         // strict RFC 9562 (version/variant bits)
Uuid.isValidUUID(fromString: input, validationMode: ValidationMode.nonStrict);
Uuid.isValidUUIDFormat(fromString: input);                   // 8-4-4-4-12 hex only (4.6.0+)

final value = UuidValue.withValidation(input);               // throws FormatException
value.version;   // 4, 7, …
value.toBytes(); // 16 bytes, e.g. for BLOB columns
```

### 5. Örnek ekran
Örneğin bir `UniqueIdsPage` (`lib/ids/unique_ids_page.dart`) v4/v7 üretir, bir isimden canlı v5 üretir ve bir
doğrulayıcı içerir; ayrıca Nano ID ([nanoid ile Kısa Rastgele ID'ler](nanoid.tr.md)) ve cihaz id'sini
([flutter_udid ile Cihaz Kimliği](flutter-udid.tr.md)) gösterir.

## Notlar
- 4.x API'si: `Namespace.url.value` (büyük harfli `Namespace.URL` ve `Uuid.NAMESPACE_*` deprecated'dır), eski
  `options:` map'i yerine `config:`, `isValidUUID(fromString:)` named parametredir.
- UUID'ler gizli değildir: access token ya da şifre sıfırlama kodu olarak kullanılmaz.
- v7 oluşturma zamanını açığa çıkarır; bunun hassas olduğu yerde v4 kullanılır.
