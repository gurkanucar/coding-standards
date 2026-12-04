# Rename App Display Name

🇬🇧 English | [🇹🇷 Türkçe](rename-app-display-name.tr.md)

The app display name (shown on the home screen / launcher) is set separately per platform.
Do not edit each platform file by hand; use the `rename_app` package to change all of them in one run.

## Use `rename_app` package
```bash
flutter pub add rename_app --dev
dart run rename_app:main all="Your App Name"
flutter pub remove rename_app
```
