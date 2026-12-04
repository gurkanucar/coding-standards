# Hive CE ile Key-Value Depolama

[🇬🇧 English](hive.md) | 🇹🇷 Türkçe

Uygulamalar hızlı, yerel NoSQL box'lar için [`hive_ce`](https://pub.dev/packages/hive_ce) **2.20** +
`hive_ce_flutter` + `hive_ce_generator` kullanır: saf Dart, tüm platformlar (web'de IndexedDB).

## Hangi Hive?

| Package | Durum (Eylül 2026) | Kullanılır mı? |
|---|---|---|
| `hive` 2.2.3 | Son sürüm **2022**, bakımı yapılmıyor | ❌ |
| `hive` 4.0.0-dev (github.com/isar/hive) | **Ön sürüm** (`4.0.0-dev.2`), `isar_flutter_libs` dev sürümü gerekir, API farklı | ❌ production için |
| **`hive_ce`** 2.20 (Community Edition) | Bakımı yapılıyor, Hive 2 API'si, generator, isolate, WASM | ✅ bu kullanılır |

`hive_ce`, Hive 2 box API'sini (`openBox`, `put`, `get`, `listenable`) korur; bu yüzden Hive 2 eğitimlerinin
çoğu geçerlidir. Sadece `package:hive_ce/hive_ce.dart` / `package:hive_ce_flutter/hive_ce_flutter.dart` import edilir.

**Hive, [Drift](drift.tr.md) ve [secure storage](secure-storage.tr.md) karşılaştırması:**
Hive = ayarlar, cache'ler, anahtarla erişilen küçük nesne listeleri. Drift = ilişkisel veri, sorgular, join'ler,
migration'lar. Secure storage = gizli bilgiler.

## Adımlar

### 1. Dependency'leri ekleme
```bash
flutter pub add hive_ce hive_ce_flutter dev:hive_ce_generator dev:build_runner
```

### 2. Model — `lib/storage/hive/note.dart`
```dart
class Note {
  const Note({required this.title, required this.createdAt, this.pinned = false});

  final String title;
  final DateTime createdAt;
  final bool pinned;
}
```
Düz bir sınıftır; final alanlar constructor parametreleriyle eşleşir. Sınıfta annotation yoktur.

### 3. Adapter'lar — `lib/storage/hive/hive_adapters.dart`
```dart
import 'package:hive_ce/hive_ce.dart';
import 'note.dart';

@GenerateAdapters([AdapterSpec<Note>()])
part 'hive_adapters.g.dart';
```
```bash
dart run build_runner build
```
Dosyanın yanında şunlar üretilir:
- `hive_adapters.g.dart`: `NoteAdapter`
- `hive_adapters.g.yaml`: type id'leri ve alan index'leri. **Commit edilir**: alan eklenip çıkarıldığında id'lerin
  sabit kalmasını sağlar; id'lerin değişmesi mevcut veriyi bozar.
- `hive_registrar.g.dart`: `Hive.registerAdapters()` extension'ı

Sonradan alan eklemek için: alan sınıfa ve constructor'a (varsayılan değerle) eklenir, build_runner tekrar çalıştırılır.
Eski `@HiveType(typeId:)`/`@HiveField(n)` annotation'ları hâlâ çalışır, ama `GenerateAdapters` elle id vermeyi ortadan kaldırır.

### 4. Başlatma — `lib/storage/hive/hive_setup.dart`
Box adları tek yerde, sabit olarak tutulur.
```dart
abstract final class HiveBoxes {
  static const settings = 'settings';
  static const notes = 'notes';
}

Future<void> initHive() async {
  await Hive.initFlutter();          // app documents dir (native) / IndexedDB (web)
  Hive.registerAdapters();           // generated

  final settings = await Hive.openBox<String>(HiveBoxes.settings);
  await Hive.openBox<Note>(HiveBoxes.notes);
  _persistLanguage(settings);
}
```
`main.dart`:
```dart
try {
  await initHive();
} catch (error) {
  debugPrint('Hive init failed: $error');
}
```
Box'lar `runApp`'ten önce açılır → `Hive.box<Note>('notes')` her yerde senkron çalışır.

### 5. Okuma / yazma
```dart
final box = Hive.box<Note>(HiveBoxes.notes);

final key = await box.add(Note(title: 'Buy milk', createdAt: DateTime.now()));   // auto int key
await box.put('custom-key', Note(title: 'Call mom', createdAt: DateTime.now())); // own key
final note = box.get(key);                                                        // sync
box.values;  box.keys;  box.length;  box.toMap();
await box.delete(key);
await box.clear();
```
Nesneler box'a **kopyalanır**. Değiştirmek için nesne mutate edilmez, `put(key, note.copyWith(...))` kullanılır.

### 6. Değişikliklerde UI'ı yeniden çizme — `lib/storage/hive/notes_page.dart`
```dart
ValueListenableBuilder<Box<Note>>(
  valueListenable: box.listenable(),              // or listenable(keys: ['a', 'b'])
  builder: (context, box, _) {
    if (box.isEmpty) return Text(l10n.notesEmpty);
    final entries = box.toMap().entries.toList();
    return ListView(children: [
      for (final entry in entries)
        Dismissible(
          key: ValueKey(entry.key),
          onDismissed: (_) => box.delete(entry.key),
          child: ListTile(title: Text(entry.value.title)),
        ),
    ]);
  },
)
```
Stream'ler: `box.watch(key: 'languageCode').listen((event) => ...)` (`event.deleted`, `event.value`).

### 7. Ayarları kalıcı yapma — kaydedilen dil
```dart
void _persistLanguage(Box<String> settings) {
  final savedCode = settings.get(SettingsKeys.languageCode);
  if (savedCode != null) localeNotifier.value = Locale(savedCode);

  localeNotifier.addListener(() {
    final locale = localeNotifier.value;
    locale == null
        ? settings.delete(SettingsKeys.languageCode)            // back to system language
        : settings.put(SettingsKeys.languageCode, locale.languageCode);
  });
}
```
Böylece uygulamada seçilen dil (bkz. [Çoklu Dil Desteği](localization.tr.md)) yeniden başlatmalardan sonra korunur.

## Şifreleme
```dart
const secureStorage = FlutterSecureStorage();
var encoded = await secureStorage.read(key: 'hive_key');
if (encoded == null) {
  encoded = base64UrlEncode(Hive.generateSecureKey());           // 32 bytes
  await secureStorage.write(key: 'hive_key', value: encoded);
}
final box = await Hive.openBox<String>(
  'secrets',
  encryptionCipher: HiveAesCipher(base64Url.decode(encoded)),   // AES-256
);
```
Sadece değerler şifrelenir, anahtarlar şifrelenmez. Şifreleme anahtarı secure storage'da tutulur, asla kodda tutulmaz.

## Diğer özellikler
- `Hive.openLazyBox<T>`: büyük box'lar için değerler ihtiyaç anında yüklenir (`await lazyBox.get(key)`).
- `IsolatedHive`: box'ları isolate'ler arasında güvenle paylaşır (`HiveObject`/`HiveList` olmadan).
- `box.compact()`, `Hive.close()`, `Hive.deleteBoxFromDisk('notes')`.

## Test — `test/hive_test.dart`
```dart
late Directory directory;

setUpAll(() => Hive.registerAdapters());

setUp(() async {
  directory = await Directory.systemTemp.createTemp('hive_test_');
  Hive.init(directory.path);                   // not initFlutter — no path_provider in tests
});

tearDown(() async {
  await Hive.deleteFromDisk();
  await directory.delete(recursive: true);
});

test('stores a Note with the generated adapter', () async {
  final box = await Hive.openBox<Note>('notes');
  final key = await box.add(Note(title: 'Buy milk', createdAt: DateTime(2026, 9, 13), pinned: true));
  await box.close();
  expect((await Hive.openBox<Note>('notes')).get(key)!.title, 'Buy milk');
});
```

## Notlar
- Adapter'lar her isolate'te **bir kez** register edilir; aynı type id'yi iki kez register etmek hata fırlatır.
- Box adları büyük/küçük harf duyarsızdır ve sabit olarak tanımlanmalıdır.
- Gizli bilgiler şifresiz saklanmaz; ilişkisel veri için Hive kullanılmaz.
- Bir uygulama hem Hive hem [Drift](drift.tr.md) kullanıyorsa tek bir `build_runner` çalıştırması hem
  `hive_ce_generator` hem `drift_dev` için kod üretir.
