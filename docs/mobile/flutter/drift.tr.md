# Drift ile SQL Veritabanı

[🇬🇧 English](drift.md) | 🇹🇷 Türkçe

Uygulamalar; üretilen kodla tip güvenli SQLite, reaktif sorgular (`watch`) ve migration'lar için
[`drift`](https://pub.dev/packages/drift) **2.35** + `drift_flutter` 0.3 + `drift_dev` kullanır. Tüm platformlarda
çalışır (web'de WASM ile).

## Adımlar

### 1. Dependency'leri ekleme
```bash
flutter pub add drift drift_flutter dev:drift_dev dev:build_runner
```
- **Android / iOS / macOS / Windows / Linux:** SQLite, `sqlite3` 3.x build hook'ları tarafından otomatik paketlenir
  (hazır binary'ler build sırasında indirilir; bu yüzden ilk build ağ bağlantısı ister).
  `sqlite3_flutter_libs` artık gerekmez.
- **Web:** 5. adıma bakın.

### 2. Tablolar ve veritabanı — `lib/storage/drift/app_database.dart`
```dart
import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';

part 'app_database.g.dart';

class Todos extends Table {                               // → row class `Todo`, `TodosCompanion`
  IntColumn get id => integer().autoIncrement()();
  TextColumn get title => text().withLength(min: 1, max: 200)();
  BoolColumn get done => boolean().withDefault(const Constant(false))();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();
}

@DriftDatabase(tables: [Todos])
class AppDatabase extends _$AppDatabase {
  AppDatabase([QueryExecutor? executor]) : super(executor ?? _openConnection());

  @override
  int get schemaVersion => 1;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) => m.createAll(),
        onUpgrade: (m, from, to) async {},
      );

  static QueryExecutor _openConnection() => driftDatabase(
        name: 'app_db',                                   // <documents>/app_db.sqlite
        web: DriftWebOptions(
          sqlite3Wasm: Uri.parse('sqlite3.wasm'),
          driftWorker: Uri.parse('drift_worker.js'),
        ),
      );
}

final appDatabase = AppDatabase();                        // one instance for the whole app
```
Üretilen satır sınıfının adını değiştirmek için tabloya `@DataClassName('TodoItem')` eklenir.

### 3. Kod üretme
```bash
dart run build_runner build        # or: dart run build_runner watch
```
`app_database.g.dart` dosyasını oluşturur. Her tablo değişikliğinden sonra tekrar çalıştırılır. (build_runner 2.16
`--delete-conflicting-outputs` seçeneğini kaldırdı; artık gerekmez.)

### 4. Sorgular
```dart
// insert → returns the new id
Future<int> addTodo(String title) => into(todos).insert(TodosCompanion.insert(title: title));

// reactive select — emits again whenever the table changes
Stream<List<Todo>> watchTodos() => (select(todos)
      ..orderBy([
        (t) => OrderingTerm(expression: t.done),
        (t) => OrderingTerm.desc(t.createdAt),
      ]))
    .watch();

// one-shot select
Future<List<Todo>> openTodos() => (select(todos)..where((t) => t.done.equals(false))).get();

// update
Future<void> toggleTodo(Todo todo) => (update(todos)..where((t) => t.id.equals(todo.id)))
    .write(TodosCompanion(done: Value(!todo.done)));

// delete
Future<int> deleteTodo(int id) => (delete(todos)..where((t) => t.id.equals(id))).go();

// transaction
await transaction(() async {
  await addTodo('a');
  await addTodo('b');
});
```
- `TodosCompanion.insert(...)`: zorunlu kolonlar parametre olarak verilir, varsayılanları veritabanı doldurur.
- `Value(x)` = kolonu ayarla, `Value.absent()` = değiştirme.

### 5. Web kurulumu
`web/` klasörüne iki dosya konur:

| Dosya | Kaynak |
|---|---|
| `web/sqlite3.wasm` | `simolus3/sqlite3.dart` GitHub release'i, **pubspec.lock'taki `sqlite3` sürümüyle eşleşen** (ör. `sqlite3-3.5.2`) → `sqlite3.wasm` asset'i |
| `web/drift_worker.js` | Pub cache'ten kopyalanır: `drift-2.35.0/drift_worker.js` |

```powershell
# version from pubspec.lock → release sqlite3-<version>
Invoke-WebRequest https://github.com/simolus3/sqlite3.dart/releases/download/sqlite3-3.5.2/sqlite3.wasm -OutFile web\sqlite3.wasm
Copy-Item "$env:LOCALAPPDATA\Pub\Cache\hosted\pub.dev\drift-2.35.0\drift_worker.js" web\drift_worker.js
```
`drift`/`sqlite3` güncellenirken ikisi de güncellenir. `sql.js` wasm'ı çalışmaz. Web'de depolama, tarayıcı desteğine
göre OPFS/IndexedDB kullanır.

### 6. UI — `lib/storage/drift/todos_page.dart`
```dart
class _TodosPageState extends State<TodosPage> {
  late final AppDatabase _db = widget.database ?? appDatabase;
  late final Stream<List<Todo>> _todos = _db.watchTodos();     // once, not in build

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<Todo>>(
      stream: _todos,
      builder: (context, snapshot) {
        final todos = snapshot.data;
        if (todos == null) return const CircularProgressIndicator();
        return ListView(children: [
          for (final todo in todos)
            CheckboxListTile(
              value: todo.done,
              onChanged: (_) => _db.toggleTodo(todo),              // UI updates via the stream
              title: Text(todo.title),
            ),
        ]);
      },
    );
  }
}
```
Yazma işlemlerinden sonra `setState` gerekmez: `watch()` yeni listeyi gönderir.

## Migration'lar
```dart
@override
int get schemaVersion => 2;

@override
MigrationStrategy get migration => MigrationStrategy(
      onCreate: (m) => m.createAll(),
      onUpgrade: (m, from, to) async {
        if (from < 2) {
          await m.addColumn(todos, todos.priority);   // after adding `priority` to the table
        }
      },
    );
```
- Eski bir adım asla düzenlenmez; yeni bir `if (from < N)` bloğu eklenir.
- Büyük uygulamalarda `drift_dev make-migrations` kullanılır (şema snapshot'ları + üretilen adım adım migration'lar ve testler).
- Sürüm düşürme hata fırlatır. `schemaVersion` düşürülmez.

## Test — `test/drift_test.dart`
```dart
import 'package:drift/native.dart';

late AppDatabase db;

setUp(() => db = AppDatabase(NativeDatabase.memory()));
tearDown(() => db.close());

test('insert, toggle and delete a todo', () async {
  final id = await db.addTodo('Write docs');
  var todos = await db.watchTodos().first;
  expect(todos.single.done, isFalse);

  await db.toggleTodo(todos.single);
  expect((await db.watchTodos().first).single.done, isTrue);

  await db.deleteTodo(id);
  expect(await db.watchTodos().first, isEmpty);
});
```
Bellek içi SQLite, masaüstü host'larda `flutter test` ile çalışır (`sqlite3` hook'ları tarafından paketlenir).

## Notlar
- Her veritabanı dosyası için **tek** `AppDatabase` instance'ı tutulur; aynı dosyada birden fazla instance kilit
  hatalarına yol açar (drift uyarı basar).
- `drift_dev` ve `hive_ce_generator` (bkz. [Hive](hive.tr.md)) aynı `build_runner` kurulumunu paylaşabilir (uyumlu
  analyzer 14 / build 4).
- Ana isolate'te ağır sorgular: `DriftNativeOptions(shareAcrossIsolates: true)` kullanılır ya da sorgular arka plan
  isolate'inde çalıştırılır.
- Üretilen `*.g.dart` dosyaları commit edilir ya da CI'da `flutter build`'den önce build_runner çalıştırılır.
