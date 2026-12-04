# Mobil Güvenlik

[🇬🇧 English](mobile-security.md) | 🇹🇷 Türkçe

Bu doküman Flutter uygulamalarının en sık yayına çıktığı hataları anlatır: binary içindeki secret'lar, düz
storage'daki token'lar, log'a sızan veri, doğrulanmamış deep link'ler, cleartext trafik, kırılgan certificate
pinning, root/jailbreak tespitine güvenmek, korumasız hassas ekranlar, sadece istemcide yapılan iş kontrolleri ve
gevşek WebView'lar. Hepsinin arkasındaki kural aynıdır: **uygulama, saldırganın sahip olduğu bir cihazda çalışır.**
APK/IPA içindeki her şey okunabilir, Dart'taki her kontrol yamanabilir ya da atlanabilir ve her istek farklı
değerlerle tekrar gönderilebilir. Uygulama bir kolaylık katmanıdır; güvenlik sınırı backend'dir.

## Hızlı kontrol listesi

- [ ] Uygulamada özel API key, signing key veya DB bilgisi yok; `--dart-define` ve obfuscation bunları gizlemez.
- [ ] Token'lar ve diğer secret'lar `flutter_secure_storage`'a yazılır; asla `SharedPreferences`, Hive box veya dosyaya değil.
- [ ] Fiyat, rol, premium durumu ve limitlere sunucu karar verir ve sunucu uygular; satın almalar orada doğrulanır.
- [ ] Release build'ler token, request body veya kişisel veri loglamaz; crash raporları temizlenir.
- [ ] Deep link'ler doğrulanmış App Links / Universal Links kullanır; her link parametresi kullanıcı girdisi gibi doğrulanır.
- [ ] Cleartext HTTP kapalıdır; `true` dönen bir `badCertificateCallback` yoktur.
- [ ] Certificate pinning sadece gerekçesi olan yerde, yedek pin ve rotasyon planıyla yapılır.
- [ ] Root/jailbreak tespiti sunucu için bir sinyaldir, güvenlik kontrolü değildir.
- [ ] Hassas ekranlar ekran görüntüsünü, ekran kaydını ve uygulama değiştirici görüntüsünü engeller.
- [ ] WebView'lar sadece izinli origin'leri yükler ve güvenilmeyen sayfalara JavaScript köprüsü açmaz.

## Uygulamaya gömülen secret'lar

**Hata:** Uygulama üçüncü parti servisi doğrudan çağırabilsin diye özel bir API key (ödeme, yapay zekâ sağlayıcısı,
SMS, e-posta, dahili bir admin token'ı) sabit olarak ya da `--dart-define` ile uygulamaya derlenir.

**Neden tehlikeli:** Binary içindeki her şey herkese açıktır. Herkes APK/IPA'yı indirip string'leri çıkarabilir ve
key'i kendi script'lerinden kullanabilir: sizin faturanıza SMS gönderir, yapay zekâ kotasını bitirir ya da key'in
erişebildiği veriyi okur. `--obfuscate` sadece Dart sembollerinin adını değiştirir; string sabitleri okunur kalır.
Sızan key'i döndürmek de onu içeren bütün kurulu uygulamaları bozar.

```dart
// ❌ the key ends up in the binary; anyone can extract and reuse it
const openAiKey = String.fromEnvironment('OPENAI_API_KEY');

Future<String> summarize(String text) async {
  final res = await dio.post(
    'https://api.openai.com/v1/responses',
    options: Options(headers: {'Authorization': 'Bearer $openAiKey'}),
    data: {'model': 'some-model', 'input': text},
  );
  return res.data['output_text'] as String;
}
```

```dart
// ✅ the app calls your backend with the user's token; the backend holds the key,
// checks the user, applies per-user rate limits and then calls the provider
Future<String> summarize(String text) async {
  final res = await api.post('/ai/summaries', data: {'text': text});
  return res.data['summary'] as String;
}
```

Tasarım gereği açık olan key'ler (Google Maps, Firebase config, Sentry DSN, analytics id'leri) uygulamada olabilir;
ama sağlayıcının konsolunda kısıtlanır (paket adı + imzalama sertifikası, iOS bundle id, izinli API'ler) ve key'in
bilinmemesine değil, sunucu tarafı kurallara (örneğin Firebase Security Rules) güvenilir. `--dart-define`'ın ne için
olduğu [run-and-build](../mobile/flutter/run-and-build.tr.md)'de, backend secret yönetimi
[secrets-and-configuration](secrets-and-configuration.tr.md)'da anlatılır.

**Nasıl yakalanır:** Review'da `*_SECRET`, `*_KEY`, `*_TOKEN` adlı her `fromEnvironment` key'i veya sabit bir
sorudur. Repo'da ve `env/*.json` dosyalarında bir secret tarayıcı (gitleaks, trufflehog) çalıştırın; ilk mağaza
yüklemesinden önce release APK üzerinde `strings` çalıştırın.

## Token'ların secure storage yerine SharedPreferences'ta tutulması

**Hata:** Access ve refresh token'lar, PIN'ler veya şifreleme key'leri en kolay key-value storage'ı olduğu için
`SharedPreferences` (ya da şifresiz bir Hive box / düz dosya) ile saklanır.

**Neden tehlikeli:** `SharedPreferences` Android'de düz bir XML dosyası, iOS'ta bir plist'tir. Root'lu veya
jailbreak'li bir cihazda, cihaz yedeği üzerinden ya da kaybolan bir telefonda adli bir araçla dosya okunabilir ve
refresh token şifre olmadan uzun ömürlü bir session verir. Keychain ve Android Keystore destekli storage, key
materyalini uygulamanın düz dosyalarının dışında tutar.

```dart
// ❌ plain text on disk, included in backups, readable on a rooted device
final prefs = await SharedPreferences.getInstance();
await prefs.setString('refresh_token', tokens.refreshToken);
```

```dart
// ✅ Keychain on iOS, Keystore-backed encryption on Android
const storage = FlutterSecureStorage();
await storage.write(key: 'refresh_token', value: tokens.refreshToken);
```

`SharedPreferences` hassas olmayan ayarlar (tema, dil, onboarding görüldü) için kalır. Cihaz storage'ı hiçbir zaman
kusursuz olmadığından logout'ta token'ları silin ve backend'in refresh token'ları iptal edebilmesini sağlayın. Kurulum,
platform seçenekleri ve session controller kalıbı [secure-storage](../mobile/flutter/secure-storage.tr.md)'da; token
ömrü ve rotasyonu [authentication-and-sessions](authentication-and-sessions.tr.md)'da anlatılır.

**Nasıl yakalanır:** `token`, `password`, `pin`, `secret` kelimelerinin yanında `SharedPreferences` /
`Hive.openBox` arayın. Login sonrası emülatörde uygulamanın veri klasörünü inceleyin.

## Sadece istemcide yapılan kontroller (premium bayrakları, fiyatlar, roller)

**Hata:** Kullanıcının ne yapabileceğine uygulama karar verir: admin butonlarını role göre gizler, premium içeriği
yerel bir `isPremium` bayrağıyla açar ya da kendi hesapladığı fiyatı/indirimi backend'e gönderir ve backend buna
güvenir.

**Neden tehlikeli:** Saldırganın sizin arayüzünüze ihtiyacı yoktur. API'yi değiştirilmiş değerlerle doğrudan
çağırabilir, Dart'taki kontrolü yamayabilir ya da yerelde cache'lenen bayrağı düzenleyebilir. İstekteki fiyat alanı
"0.01 öde"ye, rol alanı "admin"e dönüşür; gizli bir buton hâlâ çalışan bir endpoint'tir.

```dart
// ❌ the client sends the price and the plan it thinks the user has
await api.post('/orders', data: {
  'productId': product.id,
  'quantity': qty,
  'unitPrice': product.price,   // attacker sends 0.01
  'isPremium': user.isPremium,  // attacker sends true
});
```

```ts
// ✅ Hono + zod: the server accepts only what the user chooses, and computes everything else
const createOrder = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100),
});

app.post('/orders', zValidator('json', createOrder), async (c) => {
  const { productId, quantity } = c.req.valid('json');
  const userId = c.get('jwtPayload').sub;
  const product = await products.findById(productId);
  if (!product) return c.json({ code: 'PRODUCT_NOT_FOUND' }, 404);
  if (product.premiumOnly && !(await entitlements.hasActive(userId, 'premium'))) {
    return c.json({ code: 'PREMIUM_REQUIRED' }, 403);
  }
  const total = product.unitPrice * quantity; // price comes from the database, never from the request
  const order = await orders.create({ userId, productId, quantity, total });
  return c.json(order, 201);
});
```

Uygulama içi satın almalar da aynı kurala uyar: mağaza makbuzunu / purchase token'ı backend'e gönderin, orada Apple
veya Google ile doğrulayın ve hakkı (entitlement) sunucuda saklayın. Arayüzü role göre gizlemek UX için uygundur;
yeter ki her endpoint yetkiyi tekrar kontrol etsin (bkz. [api-vulnerabilities](api-vulnerabilities.tr.md)).

**Nasıl yakalanır:** Her request body için "kullanıcı farklı bir değer gönderirse ne olur?" diye sorun. Mobil
istekteki `price`, `total`, `role`, `isPremium`, `userId`, `discount` gibi alanlar alarm işaretidir. API'yi
uygulamadan değil, curl/Postman ile test edin.

## Log'larda ve crash raporlarında hassas veri

**Hata:** Header ve body'leriyle request/response loglama release build'lerde açık kalır ya da `print` / `debugPrint`
çağrıları token, OTP ve kişisel veri yazar; crash raporları da aynı veriyi ekler.

**Neden tehlikeli:** Android'de logcat başka araçlarla (ADB, bağlı bir bilgisayar, log erişimi olan eski cihazlar)
okunabilir; iOS'ta konsolu cihazı ve bir Mac'i olan herkes görür. Crash raporlama servisleri veriyi aylarca saklar ve
birçok kişiye erişim verir. Loglanan tek bir `Authorization` header'ı çalışan bir session'dır.

```dart
// ❌ logs every header (Authorization included) and every body, in every build
dio.interceptors.add(LogInterceptor(requestHeader: true, requestBody: true, responseBody: true));
debugPrint('login ok, token=${tokens.accessToken}');
```

```dart
// ✅ network logging only in debug, without headers; never log secrets at all
if (kDebugMode) {
  dio.interceptors.add(LogInterceptor(requestHeader: false, requestBody: false, responseBody: false));
}
log.info('login ok', {'userId': user.id}); // ids, not tokens or personal data
```

`debugPrint` release build'lerde silinmez; yani "sadece debug" bir log değildir. Sentry kullanıyorsanız
`sendDefaultPii` kapalı kalır ve istek verisi `beforeSend` içinde temizlenir. Neyin loglanacağı ve nasıl maskeleneceği
[logging-and-monitoring](logging-and-monitoring.tr.md)'de anlatılır.

**Nasıl yakalanır:** Release build çalıştırın, giriş yapın ve `adb logcat` / Xcode konsolunu okuyun. `avoid_print`
lint kuralını açın; `token`, `password`, `otp` ile birlikte `LogInterceptor` ve `debugPrint(` arayın.

## Doğrulanmamış deep link ve app link'ler

**Hata:** Uygulama özel bir scheme (`myapp://`) ya da doğrulanmamış HTTPS link'ler kaydeder ve parametrelerle
doğrudan iş yapar: `?url=`'i WebView'da açar, `?redirect=`'i takip eder ya da onay almadan bir işlem
(`/transfer?to=...`) yapar.

**Neden tehlikeli:** Aynı özel scheme'i herhangi bir uygulama kaydedebilir; kötü niyetli bir uygulama sizin için
gelen link'leri (kod taşıyan OAuth redirect'leri dahil) yakalayabilir. Herhangi bir site veya mesaj bir link
üretebilir; yani parametreler saldırganın kontrolündeki girdidir: bir link güvenilen WebView'unuzda phishing sayfası
açabilir ya da kullanıcının hiç istemediği bir işlemi tetikleyebilir. `assetlinks.json` /
`apple-app-site-association` olmadan HTTPS link'ler doğrulanmaz ve Android seçici gösterir ya da tarayıcıyı açar.

```dart
// ❌ any link can make the app load any page and trigger actions
GoRoute(
  path: '/open',
  builder: (context, state) => WebViewPage(url: state.uri.queryParameters['url']!),
),
GoRoute(
  path: '/transfer',
  redirect: (context, state) {
    payments.send(to: state.uri.queryParameters['to']!, amount: state.uri.queryParameters['amount']!);
    return '/home';
  },
),
```

Düzeltilmiş sürümde link parametreleri kontrol edilir ve aksiyonlar yalnızca bir ekran açar:

```mermaid
flowchart TD
    L["Gelen deep link"] --> R{"Route"}
    R -- "/open" --> C{"url https ve<br/>host _allowedHosts içinde mi?"}
    C -- evet --> W["WebViewPage(url)"]
    C -- hayır --> H["/home"]
    R -- "/transfer" --> T["TransferPage(prefillTo)"]
    T --> U["Kullanıcı inceler ve onaylar"]
    U --> S["Sunucu her şeyi yeniden kontrol eder"]
```

```dart
// ✅ validate parameters, allowlist hosts, and turn actions into a confirmation screen
const _allowedHosts = {'example.com', 'help.example.com'};

GoRoute(
  path: '/open',
  redirect: (context, state) {
    final url = Uri.tryParse(state.uri.queryParameters['url'] ?? '');
    final ok = url != null && url.scheme == 'https' && _allowedHosts.contains(url.host);
    return ok ? null : '/home';
  },
  builder: (context, state) => WebViewPage(url: state.uri.queryParameters['url']!),
),
GoRoute(
  path: '/transfer',
  // only pre-fills the form; the user reviews and confirms, the server re-checks everything
  builder: (context, state) => TransferPage(prefillTo: state.uri.queryParameters['to']),
),
```

Doğrulanmış link kullanın: intent filter'da `android:autoVerify="true"` ve
`https://<domain>/.well-known/assetlinks.json`; iOS'ta Associated Domains entitlement'ı ve
`https://<domain>/.well-known/apple-app-site-association`. İki dosya da HTTPS üzerinden, redirect olmadan, JSON
olarak sunulur.

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "com.example.app",
    "sha256_cert_fingerprints": ["<release signing certificate SHA-256>"]
  }
}]
```

OAuth/SSO'da PKCE kullanın; böylece yakalanan bir authorization code işe yaramaz (bkz.
[authentication-and-sessions](authentication-and-sessions.tr.md)).

**Nasıl yakalanır:** Link ile ulaşılabilen her route'u ve okuduğu her parametreyi listeleyin. Beklenmedik değerlerle
`adb shell am start -a android.intent.action.VIEW -d "<url>"` ve `xcrun simctl openurl booted "<url>"` ile test edin.
Doğrulamayı `adb shell pm get-app-links <package>` ile kontrol edin.

## Cleartext trafik ve kapatılmış sertifika kontrolleri

**Hata:** Uygulama düz HTTP'ye izin verir (`usesCleartextTraffic="true"`, `NSAllowsArbitraryLoads`) ya da "test
sunucusu için" eklenen ve her sertifikayı kabul eden bir `badCertificateCallback` production'a çıkar.

**Neden tehlikeli:** Ortak Wi-Fi'da veya saldırganın kontrol ettiği herhangi bir ağda düz HTTP ve kontrol edilmeyen
TLS okunabilir ve değiştirilebilir: token'lar çalınır, cevaplar değiştirilir. Her sertifikayı kabul etmek HTTPS'i
HTTP'ye eşitler.

```dart
// ❌ disables TLS verification for the whole app
class DevHttpOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) =>
      super.createHttpClient(context)..badCertificateCallback = (cert, host, port) => true;
}
```

```xml
<!-- ✅ android/app/src/main/res/xml/network_security_config.xml
     referenced by android:networkSecurityConfig="@xml/network_security_config" -->
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <debug-overrides>
        <trust-anchors>
            <certificates src="user" /> <!-- lets a debugging proxy work in debug builds only -->
        </trust-anchors>
    </debug-overrides>
</network-security-config>
```

Cleartext Android 9+'da ve iOS App Transport Security'de zaten varsayılan olarak kapalıdır; hata onu tekrar
açmaktır. Geliştirme sunucusu HTTP gerektiriyorsa sadece o host'a, sadece debug config'inde izin verin; staging için
gerçek bir sertifika kullanın.

**Nasıl yakalanır:** `badCertificateCallback`, `usesCleartextTraffic`, `cleartextTrafficPermitted="true"`,
`NSAllowsArbitraryLoads` ve `http://` base URL'lerini arayın. Merge edilmiş release `AndroidManifest.xml` ve
`Info.plist` dosyalarını inceleyin.

## Yanlış yapılan certificate pinning

**Hata:** Pinning ya plansız şekilde her yere eklenir (yedeği olmayan tek bir leaf sertifika hash'i) ya da çözmediği
sorunlara çözüm sanılır.

**Neden tehlikeli:** Pinning yanlış verilmiş bir sertifikaya veya kullanıcının kandırılarak kurduğu bir CA'ya karşı
korur; uçtan uca kontrol ettiğiniz yüksek değerli uygulamalarda (bankacılık, sağlık) buna değer. Ama Let's Encrypt ve
çoğu CA leaf sertifikaları birkaç ayda bir yeniler. Uygulama sadece mevcut leaf'i pinlerse bir sonraki yenilemede
kurulu bütün uygulamalar, kullanıcılar güncelleyene kadar API'ye ulaşamaz. Pinning kendi cihazındaki saldırganı da
durdurmaz; onu kaldırabilir.

```dart
// ❌ pins one leaf certificate: the next renewal bricks every installed version
dio.httpClientAdapter = IOHttpClientAdapter(
  validateCertificate: (cert, host, port) =>
      cert != null && sha256.convert(cert.der).toString() == 'a1b2c3...current-leaf',
);
```

```dart
// ✅ trust only your chosen CAs (current + backup), not every root on the device,
// so leaf renewals keep working and a CA change can be prepared in advance
final pinnedCas = await rootBundle.load('assets/certs/pinned_cas.pem'); // primary + backup CA
dio.httpClientAdapter = IOHttpClientAdapter(
  createHttpClient: () {
    final context = SecurityContext(withTrustedRoots: false)
      ..setTrustedCertificatesBytes(pinnedCas.buffer.asUint8List());
    return HttpClient(context: context);
  },
);
```

Pinning'den önce karar verin: hangi sertifikalar pinlenecek (CA veya public key; asla sadece leaf değil), yedek pin
ne, CA değişmeden önce kime haber verilecek ve eski uygulama sürümleri nasıl güncellemeye zorlanacak (pinlenmiş
client'tan geçmeyen bir minimum sürüm kontrolü). Sadece kendi API'nizi pinleyin, üçüncü parti SDK host'larını değil.

**Nasıl yakalanır:** Her pinning değişikliğinin yazılı bir rotasyon planı olur. Sertifika bitiş tarihlerini izleyin
ve geçiş yapmadan önce release build'i bir sonraki sertifikayı kullanan staging sunucusuna karşı test edin.

## Root/jailbreak tespitine güvenmek

**Hata:** Uygulama root'lu veya jailbreak'li cihazları ya da emülatörleri engeller ve bu kontrolü ödeme, premium
içerik veya API kötüye kullanımı için koruma sayar.

**Neden tehlikeli:** Kontrol saldırganın cihazında çalışır. Hooking araçları ve yamalı build'ler onu "root'lu değil"
dönmeye zorlar; üstelik özel ROM kullanan dürüst kullanıcıları da engeller. Backend uygulamanın değiştirilmediğine
güveniyorsa tek bir atlatma her şeyi açar.

```dart
// ❌ the only protection is a boolean the attacker controls
if (!await deviceSecurity.isRooted()) {
  await api.post('/rewards/claim', data: {'amount': 100});
}
```

```dart
// ✅ send a platform attestation token; the server verifies it and still enforces its own limits
final attestation = await integrity.requestToken(nonce: await api.getNonce()); // Play Integrity / App Attest
await api.post('/rewards/claim', data: {'attestation': attestation});
// server: verify the token with Google/Apple, check the nonce, then apply per-user limits and fraud rules
```

Root/jailbreak kontrolü bir girdi olarak kabul edilebilir (uyarı göstermek, ek adım eklemek, sinyal raporlamak);
güvenliğin ona bağlı olduğu bir kapı olarak değil. Gerçek kontroller sunucudadır: authorization, rate limit, sunucuda
doğrulanan satın almalar ve backend'de doğrulanan attestation.

**Nasıl yakalanır:** Uygulamadaki her kontrol için "bu kontrol kaldırılırsa sunucuda ne olur?" diye sorun. Cevap
"saldırgan özelliği alır" ise kontrol yanlış yerdedir.

## Ekran görüntüsü koruması olmayan hassas ekranlar

**Hata:** Kart numarası, OTP, kurtarma kodu, kimlik veya özel mesaj gösteren ekranlar ekran görüntüsüyle ve ekran
kaydıyla alınabilir ve uygulama değiştiricideki görüntüde görünür.

**Neden tehlikeli:** Ekran görüntüleri bulut fotoğraf arşivlerine senkronize olur, ekran kayıtları destek için
paylaşılır ve ekran paylaşımı veya uzaktan kontrol uygulamaları (yaygın bir dolandırıcılık yöntemi) kullanıcının OTP
girişini izleyebilir. Uygulama değiştirici görüntüsü son ekranı telefonu eline alan herkese gösterir.

```dart
// ❌ the recovery code screen behaves like any other screen
class RecoveryCodesPage extends StatelessWidget { /* ... */ }
```

```dart
// ✅ protect while the screen is visible and turn it off when leaving
@override
void initState() {
  super.initState();
  if (Platform.isAndroid || Platform.isIOS) {
    ScreenProtector.preventScreenshotOn();
    if (Platform.isIOS) ScreenProtector.protectDataLeakageWithBlur();
  }
}

@override
void dispose() {
  if (Platform.isAndroid || Platform.isIOS) {
    if (Platform.isIOS) ScreenProtector.protectDataLeakageWithBlurOff();
    ScreenProtector.preventScreenshotOff();
  }
  super.dispose();
}
```

Bu çıtayı yükseltir ama DRM değildir; başka bir kamera yine çalışır. En hassas ekranlarda bunu yeniden
authentication ile birleştirin (bkz. [local-auth](../mobile/flutter/local-auth.tr.md)). Tam kurulum
[screen-protector](../mobile/flutter/screen-protector.tr.md)'da anlatılır.

**Nasıl yakalanır:** Tasarım review'unda hassas ekranların bir listesini tutun ve her birini iki platformda ekran
görüntüsü, ekran kaydı ve uygulama değiştirici ile test edin.

## Yanlış konfigüre edilmiş WebView

**Hata:** JavaScript'i açık bir WebView rastgele URL'leri (deep link'lerden, push payload'larından veya API
verisinden) yükler ve token okuyabilen ya da native işlem tetikleyebilen bir JavaScript kanalı açar.

**Neden tehlikeli:** WebView'a düşen her sayfa, bir redirect ile veya kendi içeriğinizdeki bir link ile ulaşılan
sayfa dahil, köprüyü çağırabilir. Köprü session token'ını dönüyor veya native özellik açıyorsa düşmanca bir sayfa
uygulamanızla aynı güce sahip olur. WebView sizin uygulamanız gibi göründüğü için phishing de inandırıcı olur.

```dart
// ❌ any page can call the bridge, and the bridge hands out the token
final controller = WebViewController();
controller
  ..setJavaScriptMode(JavaScriptMode.unrestricted)
  ..addJavaScriptChannel('App', onMessageReceived: (msg) async {
    if (msg.message == 'getToken') {
      final token = await storage.read(key: 'access_token');
      controller.runJavaScript('onToken("$token")');
    }
  })
  ..loadRequest(Uri.parse(urlFromPush));
```

```dart
// ✅ only allowlisted HTTPS origins, narrow bridge messages, no secrets over the bridge
const _allowedHosts = {'help.example.com'};
bool _isAllowed(Uri uri) => uri.scheme == 'https' && _allowedHosts.contains(uri.host);

final controller = WebViewController()
  ..setJavaScriptMode(JavaScriptMode.unrestricted)
  ..setNavigationDelegate(NavigationDelegate(
    onNavigationRequest: (request) => _isAllowed(Uri.parse(request.url))
        ? NavigationDecision.navigate
        : NavigationDecision.prevent, // open other links in the external browser if needed
  ))
  ..addJavaScriptChannel('App', onMessageReceived: (msg) {
    if (msg.message == 'close') Navigator.of(context).pop(); // fixed, harmless actions only
  })
  ..loadRequest(Uri.https('help.example.com', '/faq'));
```

JavaScript'i sadece sayfa ihtiyaç duyduğunda açın. Login için identity provider'ı WebView'a gömmeyin; PKCE ile
sistem tarayıcısını (Custom Tabs / ASWebAuthenticationSession) kullanın.

**Nasıl yakalanır:** Her `loadRequest`, `addJavaScriptChannel` ve `setNavigationDelegate` çağrısını inceleyin. URL'in
nereden geldiğini ve düşmanca bir sayfa gönderirse her köprü mesajının ne yapabileceğini sorun.

## Kaynaklar

- [OWASP Mobile Application Security (MASVS / MASTG)](https://mas.owasp.org/)
- [OWASP Mobile Top 10](https://owasp.org/www-project-mobile-top-10/)
- [OWASP Pinning Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Pinning_Cheat_Sheet.html)
- [Android: Network security configuration](https://developer.android.com/privacy-and-security/security-config)
- [Android App Links](https://developer.android.com/training/app-links)
- [Apple: Supporting associated domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains)
- [Flutter: Deep linking](https://docs.flutter.dev/ui/navigation/deep-linking)
- [Flutter: Obfuscating Dart code](https://docs.flutter.dev/deployment/obfuscate)
- [Play Integrity API](https://developer.android.com/google/play/integrity)
- [Apple DeviceCheck / App Attest](https://developer.apple.com/documentation/devicecheck)
