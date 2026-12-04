# Change App Package Name

🇬🇧 English | [🇹🇷 Türkçe](change-app-package.tr.md)

The package name (Android `applicationId` / iOS bundle identifier) is set when the project is created and is
spread over several platform files. Change it with the `change_app_package_name` package instead of editing
those files by hand. Choose the final reverse-domain id (for example `com.example.myapp`) before the first
store release: it cannot be changed after publishing.

## Change the package name
```bash
# Add to dev_dependencies in pubspec.yaml
flutter pub add change_app_package_name --dev

# Run the command
dart run change_app_package_name:main com.example.myapp

# Remove the package after (optional)
flutter pub remove change_app_package_name
```

## After Changing
```bash
# Clean build cache
flutter clean

# Get dependencies
flutter pub get

# Rebuild
flutter run
```
