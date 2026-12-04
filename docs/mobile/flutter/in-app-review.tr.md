# in_app_review ile Mağaza Değerlendirmesi İsteme

[🇬🇧 English](in-app-review.md) | 🇹🇷 Türkçe

Uygulamalar native değerlendirme penceresini göstermek veya mağaza sayfasını açmak için
[`in_app_review`](https://pub.dev/packages/in_app_review) **2.0.x** kullanır.

| | `requestReview()` | `openStoreListing()` |
|---|:-:|:-:|
| Android | ✅ Play In-App Review | ✅ |
| iOS | ✅ `SKStoreReviewController` | ✅ `appStoreId` gerekir |
| macOS | ✅ | ✅ `appStoreId` gerekir |
| Windows | ❌ | ✅ `microsoftStoreId` gerekir |
| Linux / Web | ❌ | ❌ |

## Adımlar

### 1. Dependency ekleme

```bash
flutter pub add in_app_review
```

Platform ayarı gerekmez.

### 2. Değerlendirme isteme (doğru anda)

```dart
import 'package:in_app_review/in_app_review.dart';

final review = InAppReview.instance;

if (await review.isAvailable()) {
  await review.requestReview();
}
```

**Uygulamanın bilemediği ve kontrol edemediği şeyler:**

- Pencerenin gösterilip gösterilmediği, kullanıcının puan verip vermediği ve kaç puan verdiği: `requestReview()`
  hiçbir şey döndürmez.
- İşletim sisteminin bir **kotası** vardır (iOS: 365 günde en fazla 3 kez; Play: belgelenmemiş, "zamana bağlı").
  Daha sık çağırmak sessizce hiçbir şey yapmaz.

Bu yüzden **asla bir "Bizi değerlendirin" butonundan çağrılmaz** (kullanıcı dokunur ve hiçbir şey olmayabilir).
Butonlar için `openStoreListing()` kullanılır.

### 3. Mağaza sayfasını açma (butonlar için)

```dart
await review.openStoreListing(
  appStoreId: '1234567890',          // iOS/macOS: numeric id from App Store Connect
  microsoftStoreId: '9NXXXXXXXXXX',  // Windows
);                                    // Android uses the package name automatically
```

### 4. Ne zaman sorulacağına karar verme: `lib/review/review_prompt_policy.dart`

Kurallar test edilebilir olması için saf (pure) bir sınıfta tutulur:

```dart
const policy = ReviewPromptPolicy(
  minCompletedActions: 3,       // after the user succeeded a few times
  minDaysSinceFirstLaunch: 3,   // not on day one
  minDaysBetweenPrompts: 90,    // your own cool-down on top of the OS quota
);

if (policy.shouldAsk(completedActions: count, firstLaunch: first, lastPrompt: last, now: DateTime.now())) {
  await review.requestReview();
  // store lastPrompt = now (e.g. Hive)
}
```

`lastPrompt` local storage'da saklanır, örneğin [Hive CE ile Key-Value Storage](hive.tr.md). Policy unit test'lerle kapsanır, örneğin
`test/review_prompt_policy_test.dart`.

İyi anlar: başarılı bir işlemin hemen ardından (sipariş teslim edildi, seviye bitti). Kötü anlar: uygulama
açılışı, bir hatadan sonra, bir akışın ortası.

### 5. Örnek ekran

Bir değerlendirme demo ekranı (örneğin `lib/review/in_app_review_page.dart`, "Rate the app") şöyle çalışabilir:
"Complete an action" bir sayacı artırır ve 3. işlemde policy isteğe izin verir. Mağaza id'si tanımlı olmayan
platformlarda "Open store page" butonu pasiftir (örneğin `InAppReviewPage.appStoreId` / `microsoftStoreId`).

## Pencereyi test etme

| Platform | Nasıl |
|---|---|
| iOS | Simülatör/cihazda debug build: pencere her zaman görünür (gerçek gönderim olmaz). **TestFlight: hiç görünmez.** Release: kota geçerlidir. |
| Android | Sadece Play'den kurulan uygulamalarda çalışır: **internal testing track** veya internal app sharing kullanılır. Elle kurulan (sideload) debug APK hiçbir şey yapmaz. |
| macOS | iOS'a benzer. |

## Notlar

- Değerlendirmeye ödül bağlanmaz ("5 yıldız ver, coin kazan"): mağaza politikalarına aykırıdır.
- Önce "Uygulamayı beğendiniz mi?" diye sorup sadece memnun kullanıcıları pencereye yönlendirmek (review gating)
  yapılmaz: Apple ve Google buna izin vermez.
