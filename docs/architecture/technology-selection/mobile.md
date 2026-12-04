# Mobile

🇬🇧 English | [🇹🇷 Türkçe](mobile.tr.md)

This document covers how to deliver an app to phones. The deciding question is whether the app will be published to the App Store and Google Play. If it will not, and only a few people will use it (for example 1–2 people, or an internal tool), it is built as a **responsive web app that can be installed on the phone (a PWA)**: no store, no review, no separate codebase. In every other case it is built with **Flutter**. React Native is not part of the default stack: the owner has limited experience with it and its Expo-centered workflow.

## Summary by scale

| Scale | Choice | Why |
| --- | --- | --- |
| Small | PWA if not published and only a few users; otherwise Flutter | A PWA reuses the web app and skips stores; Flutter when the store is needed |
| Medium | Flutter | Store presence, native device features and one codebase for iOS and Android |
| Large | Flutter | Same codebase scales to more features and teams; native modules only where needed |

## Default choice and why

- **PWA for the unpublished, few-user case.** An internal tool for one or two people does not justify developer accounts, store reviews, signing and release pipelines. A responsive React + Vite app (see [Frontend](frontend.md)) with a web app manifest and a service worker can be added to the home screen, opens full screen and updates on every deploy.
- **Flutter for everything else.** One Dart codebase builds iOS and Android apps with consistent UI, good performance and a mature package ecosystem for camera, Bluetooth, notifications, biometrics and secure storage. The team has experience and standards for it: see [Flutter standards](../../mobile/flutter/README.md).
- **Not React Native by default.** It is a capable framework, but my experience with it and with its Expo-centered workflow is limited. Choosing a stack the team knows well lowers delivery risk more than any framework feature.

## Options

### Installable responsive web app (PWA)

- **Choose when:** the app will not be published to the stores, the users are few and known, and the features fit in a browser.
- **Signals:** a personal tool, an internal form or checklist for a few staff, a field app used by one or two people, an admin panel that must also work on a phone.
- **Trade-offs:** device APIs are limited compared to native, and iOS support for some features (background work, push notifications, Bluetooth) is narrower or arrives later than on Android. Offline support must be built deliberately with a service worker and local storage. No store discovery.
- **Cost to run:** same as the web app: static files behind nginx or a CDN. HTTPS is required for installation and service workers.

### Flutter

- **Choose when:** the app goes to the App Store or Google Play, serves customers or a wider audience, or needs native features the browser does not give reliably.
- **Signals:** customer-facing app, push notifications, background tasks, Bluetooth, NFC, biometrics, camera-heavy flows, offline-first data, store presence required by the business.
- **Trade-offs:** a second codebase next to the web frontend (Dart instead of TypeScript); store review and release cycles; app updates reach users only after they install them, so the backend API must stay compatible with older versions (see [REST API design](../../api/rest/rest-api-design.md)).
- **Cost to run:** Apple and Google developer accounts, signing keys and certificates, a build pipeline for both platforms (macOS needed for iOS builds), and store listing maintenance.

### React Native (not default)

- **Choose when:** only if a team or client has already standardized on it and the project must fit that environment.
- **Trade-offs:** sharing TypeScript with the web is attractive, but without team experience the Expo and native build workflow becomes the main risk.

### Native (Swift / Kotlin) (not default)

- Not a default. Platform-specific code is written only as a Flutter plugin or platform channel when a package does not cover a required device feature.

## Example scenarios

These are example scenarios that illustrate the decisions, not real projects.

- **Scenario: warehouse counting tool for two staff.** Small, not published, phones on company Wi-Fi. **Choice:** PWA, the same React + Vite app installed on the home screen. **Why:** no store needed, nothing to release, updates arrive with each deploy.
- **Scenario: personal expense tracker for two people.** Small, two users. **Choice:** PWA with local storage and sync to the API. **Why:** the store would add cost and process for two people.
- **Scenario: customer loyalty app.** Medium, published, push notifications and QR scanning. **Choice:** Flutter. **Why:** store presence, reliable push and camera access on both platforms.
- **Scenario: field service app talking to Bluetooth devices.** Medium to large, used offline by many technicians. **Choice:** Flutter with local database and Bluetooth packages. **Why:** Bluetooth and offline-first work are unreliable in browsers, especially on iOS.

## When to move to the next tier

Move from a PWA to Flutter when any of these becomes true:

- The app must be listed in the App Store or Google Play, or users outside a small known group will install it.
- A required feature is missing or unreliable in the browser on the target phones (push on iOS, background sync, Bluetooth, NFC, file system, biometrics).
- Offline work becomes a core requirement rather than a convenience.
- The number of users grows beyond a group you can support by hand.

Migration path: keep the backend API unchanged and reuse it from Flutter. Build the Flutter app screen by screen, starting with the flows mobile users use most. The web app keeps serving desktop users; the PWA can stay available until the Flutter app replaces it on phones.

## Anti-patterns

- Publishing a store app for one or two internal users.
- Forcing a PWA to do what it cannot do reliably (Bluetooth, background tracking on iOS) instead of switching to Flutter.
- Starting a new app in React Native without a team or client standard.
- Shipping a mobile app against an API that breaks older app versions.
- Writing separate native iOS and Android apps for features a Flutter package already covers.
- Treating "installable" as a reason to skip responsive design: the PWA must be designed for the phone screen.
