# ditredi ile 3D Şekiller ve OBJ Modelleri

[🇬🇧 English](3d-models-ditredi.md) | 🇹🇷 Türkçe

Uygulamalar nokta, çizgi, küp ve mesh'ler için, sürükleyerek döndürme ve zoom destekli, saf Dart ile yazılmış bir
3D renderer (Canvas) olan [`ditredi`](https://pub.dev/packages/ditredi) **2.0.x** kullanır.

| Android | iOS | macOS | Windows | Linux | Web |
|:-:|:-:|:-:|:-:|:-:|:-:|
| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Neden flutter_cube değil

[`flutter_cube`](https://pub.dev/packages/flutter_cube) sık akla gelen ilk seçenektir, ama son sürümü (0.1.1)
null-safe değildir ve Dart 3 sadece null-safe kod çalıştırır: `flutter pub add flutter_cube` version solving
aşamasında başarısız olur. ditredi bakımı süren, null-safe ve native kod içermeyen bir package'tır.

**Daha fazlası gerektiğinde:** ditredi bir `Canvas` üzerinde düz gölgelendirilmiş (flat-shaded) üçgenler çizer:
texture yok, GLTF yok, PBR yok ve birkaç bin yüzün üzerinde performans düşer. Texture'lı GLB/GLTF modeller için
[`model_viewer_plus`](https://pub.dev/packages/model_viewer_plus) (WebView tabanlı; Android/iOS/web) veya
[`flutter_scene`](https://pub.dev/packages/flutter_scene) (Impeller, deneysel) kullanılır.

## Adımlar

### 1. Dependency'leri ekleme

```bash
flutter pub add ditredi vector_math
```

`vector_math` açıkça eklenir, çünkü kod `Vector3`'ü doğrudan ondan import eder (`depend_on_referenced_packages`).

### 2. Asset

`pubspec.yaml`:

```yaml
flutter:
  assets:
    - assets/3d/torus.obj
```

OBJ dosyasında `v` (vertex) ve `f` (face) satırları olmalıdır; materyaller (`.mtl`) ve texture'lar yok sayılır.

### 3. Controller ve sahne

```dart
import 'package:ditredi/ditredi.dart';
import 'package:vector_math/vector_math_64.dart' show Vector3;

final _controller = DiTreDiController(
  rotationX: -20,
  rotationY: 30,
  light: Vector3(-0.5, -0.5, 0.5),
  maxUserScale: 5,
);
late final Future<List<Face3D>> _model = ObjParser().loadFromResources('assets/3d/torus.obj');

DiTreDiDraggable(                     // drag = rotate, pinch / scroll = zoom
  controller: _controller,
  child: DiTreDi(
    controller: _controller,
    figures: [Cube3D(2, Vector3.zero(), color: colors.primary)],
    // or: [Mesh3D(faces)]  (faces from the FutureBuilder)
    config: const DiTreDiConfig(supportZIndex: true),
  ),
)
```

Diğer figürler: `Point3D`, `Line3D`, `Face3D`, `Group3D`, `TransformModifier3D` (bir figürü taşıma/döndürme/ölçekleme).

Görünümü sıfırlama:

```dart
_controller.update(rotationX: -20, rotationY: 30, rotationZ: 0, userScale: 1);
```

### 4. Örnek ekran

Bir 3D demo ekranı (örneğin `lib/three_d/three_d_page.dart`) bir `SegmentedButton` ile küp ve torus OBJ
(`assets/3d/torus.obj`, 512 vertex / 1024 yüz) arasında geçiş yapabilir; sürükleyerek döndürme, pinch veya scroll
ile zoom ve bir "Reset view" butonu sunar.

## Notlar

- Modeller bir kez yüklenir (`late final Future`), `build` içinde yüklenmez.
- İndirilen modeller için `ObjParser().parse(String)`, web dışı platformlarda `loadFromFile(Uri)` kullanılır.
- Düşük segment telefonlarda akıcı sürükleme için mesh'ler küçük tutulur (≲ 5k yüz); gerekirse Blender'da
  decimate edilir.
