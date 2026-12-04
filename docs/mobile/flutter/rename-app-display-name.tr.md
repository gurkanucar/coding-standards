# Uygulama Görünen Adını Değiştirme

[🇬🇧 English](rename-app-display-name.md) | 🇹🇷 Türkçe

Uygulamanın görünen adı (ana ekranda / launcher'da gösterilen ad) her platformda ayrı ayarlanır.
Her platformun dosyası elle düzenlenmez; hepsini tek seferde değiştirmek için `rename_app` package'ı kullanılır.

## `rename_app` package'ını kullan
```bash
flutter pub add rename_app --dev
dart run rename_app:main all="Your App Name"
flutter pub remove rename_app
```
