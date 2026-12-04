# Uygulama Package Adını Değiştirme

[🇬🇧 English](change-app-package.md) | 🇹🇷 Türkçe

Package adı (Android `applicationId` / iOS bundle identifier) proje oluşturulurken belirlenir ve birden çok
platform dosyasına dağılmıştır. Bu dosyalar elle düzenlenmez; değişiklik `change_app_package_name` package'ı
ile yapılır. Son reverse-domain id (örneğin `com.example.myapp`) ilk store release'inden önce seçilir:
yayımlandıktan sonra değiştirilemez.

## Package adını değiştir
```bash
# Add to dev_dependencies in pubspec.yaml
flutter pub add change_app_package_name --dev

# Run the command
dart run change_app_package_name:main com.example.myapp

# Remove the package after (optional)
flutter pub remove change_app_package_name
```

## Değişiklikten sonra
```bash
# Clean build cache
flutter clean

# Get dependencies
flutter pub get

# Rebuild
flutter run
```
