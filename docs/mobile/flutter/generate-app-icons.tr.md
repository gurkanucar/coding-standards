# Uygulama İkonlarını Üretme

[🇬🇧 English](generate-app-icons.md) | 🇹🇷 Türkçe

Launcher icon'ları [`flutter_launcher_icons`](https://pub.dev/packages/flutter_launcher_icons) ile üretilir.
**Android, iOS, Web, Windows, macOS** desteklenir. **Linux desteklenmez** — aşağıdaki manuel adıma bakın.

## Kaynak görseller

Aşağıdaki dosyalar `assets/icon/` altına konur (PNG):

| Dosya | Boyut | Kullanım | Notlar |
|---|---|---|---|
| `icon.png` | 1024x1024 | Tüm platformlar (varsayılan) | Kare, kenardan kenara |
| `icon_foreground.png` | 1024x1024 | Android adaptive foreground | Şeffaf arka plan, logo ortadaki ~%66'lık güvenli alanın içinde |
| `icon_monochrome.png` | 1024x1024 | Android 13+ themed icon | Şeffaf üzerine tek renk (beyaz) |
| `icon_ios_dark.png` | 1024x1024 | iOS 18+ dark mode | Şeffaf arka plan |
| `icon_web_maskable.png` | 1024x1024 | (isteğe bağlı) Web | Logo ortadaki %80'lik alanın içinde |

> Sadece `icon.png` zorunludur. Elinizde olmayan görsellerin satırlarını kaldırın.

## Adımlar

### 1. Dependency ekle
```bash
flutter pub add dev:flutter_launcher_icons
```

### 2. `pubspec.yaml` dosyasına config ekle
```yaml
flutter_launcher_icons:
  image_path: "assets/icon/icon.png"   # default for every platform

  # ---------- Android ----------
  android: true                         # true = overwrite ic_launcher
  min_sdk_android: 21                   # only used if minSdk can't be read from gradle
  # ⚠ Uncomment ONLY if the image files exist — a missing file aborts the whole run
  #   after Android, so iOS/Web/Windows/macOS icons are never generated.
  # adaptive_icon_background: "#FFFFFF"   # hex color or image path
  # adaptive_icon_foreground: "assets/icon/icon_foreground.png"
  # adaptive_icon_foreground_inset: 16    # padding %, tweak if logo is clipped
  # adaptive_icon_monochrome: "assets/icon/icon_monochrome.png"  # Android 13+ themed icons

  # ---------- iOS ----------
  ios: true
  remove_alpha_ios: true                # App Store rejects transparent icons
  background_color_ios: "#FFFFFF"       # fill color for removed alpha
  # image_path_ios_dark_transparent: "assets/icon/icon_ios_dark.png"  # iOS 18+ dark (needs file)

  # ---------- Web ----------
  web:
    generate: true                      # favicon.png + web/icons/Icon-*.png (incl. maskable)
    background_color: "#FFFFFF"         # -> web/manifest.json (PWA splash bg)
    theme_color: "#0175C2"              # -> web/manifest.json (browser/toolbar color)

  # ---------- Windows ----------
  windows:
    generate: true                      # -> windows/runner/resources/app_icon.ico
    icon_size: 256                      # 48–256, default 48. Use 256 for crisp HiDPI/taskbar

  # ---------- macOS ----------
  macos:
    generate: true                      # -> macos/Runner/Assets.xcassets/AppIcon.appiconset
```

Platforma özel görsel (isteğe bağlı): `image_path_android`, `image_path_ios` ve `web` / `windows` / `macos` blokları içinde `image_path`.

### 3. Çalıştır
```bash
dart run flutter_launcher_icons
```
(`flutter pub run` deprecated'dır.)

### 4. Linux (manuel — package desteklemez)

1. İkonu `pubspec.yaml` içinde Flutter asset'i olarak kaydet:
   ```yaml
   flutter:
     assets:
       - assets/icon/icon.png
   ```
2. `linux/runner/my_application.cc` içinde, `gtk_window_set_default_size(...)` satırından sonra:
   ```cpp
   g_autofree gchar* exe_path = g_file_read_link("/proc/self/exe", nullptr);
   g_autofree gchar* exe_dir = g_path_get_dirname(exe_path);
   g_autofree gchar* icon_path = g_build_filename(
       exe_dir, "data", "flutter_assets", "assets", "icon", "icon.png", nullptr);
   gtk_window_set_icon_from_file(window, icon_path, nullptr);
   ```
3. Dock / uygulama menüsü ikonu (özellikle Wayland'de) paketleme sırasında (snap / flatpak / deb)
   `.desktop` dosyasından gelir: `Icon=<app-id>` yazılır ve PNG
   `share/icons/hicolor/512x512/apps/<app-id>.png` yoluna kurulur.

### 5. Doğrula
```bash
flutter clean
flutter run -d windows   # check title bar + taskbar icon
flutter run -d chrome    # hard refresh (Ctrl+Shift+R) — favicon is cached aggressively
```
- Android: önce eski uygulamayı kaldırın; launcher'lar ikonları önbellekte tutar.
- iOS/macOS: eski ikon kalıyorsa Xcode'da build klasörünü temizleyin.

## Notlar
- 1024x1024, köşeleri yuvarlatılmamış bir PNG kullanılır — her işletim sistemi kendi maskesini uygular.
- `remove_alpha_ios: true` — Apple şeffaflık içeren ikonları reddeder.
- Web: package `web/manifest.json` içindeki `name` / `short_name` / `description` alanlarını ve
  `web/index.html` içindeki `<title>` değerini değiştirmez — bunlar elle düzenlenir.
- Windows: taskbar'da / başlık çubuğunda görünen uygulama adı `windows/runner/main.cpp`
  (`window.Create(L"...")`) ve `windows/runner/Runner.rc` (`FileDescription`, `ProductName`) dosyalarından gelir.
- `android/`, `ios/`, `web/`, `windows/`, `macos/` altında üretilen dosyalar commit'lenir.
