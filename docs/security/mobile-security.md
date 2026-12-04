# Mobile Security

🇬🇧 English | [🇹🇷 Türkçe](mobile-security.tr.md)

This doc covers the mistakes Flutter apps most often ship with: secrets in the binary, tokens in plain storage,
data leaking into logs, unverified deep links, cleartext traffic, fragile certificate pinning, trust in
root/jailbreak detection, unprotected sensitive screens, client-only business checks and loose WebViews. The rule
behind all of them is the same: **the app runs on a device the attacker owns.** Anything in the APK/IPA can be read,
any check in Dart can be patched or skipped, and any request can be replayed with different values. The app is a
convenience layer; the backend is the security boundary.

## Quick checklist

- [ ] No private API keys, signing keys or DB credentials in the app; `--dart-define` and obfuscation do not hide them.
- [ ] Tokens and other secrets go into `flutter_secure_storage`, never `SharedPreferences`, Hive boxes or files.
- [ ] Prices, roles, premium status and limits are decided and enforced by the server; purchases are verified there.
- [ ] Release builds do not log tokens, request bodies or personal data; crash reports are scrubbed.
- [ ] Deep links use verified App Links / Universal Links; every link parameter is validated like user input.
- [ ] Cleartext HTTP is disabled; no `badCertificateCallback` that returns `true`.
- [ ] Certificate pinning only where it is justified, with backup pins and a rotation plan.
- [ ] Root/jailbreak detection is a signal for the server, not a security control.
- [ ] Sensitive screens block screenshots, screen recording and the app switcher snapshot.
- [ ] WebViews load only allowlisted origins and expose no JavaScript bridge to untrusted pages.

## Secrets shipped in the app

**Mistake:** A private API key (payment, AI provider, SMS, email, an internal admin token) is compiled into the
app, either as a constant or through `--dart-define`, so the app can call the third-party service directly.

**Why it is dangerous:** Everything in the binary is public. Anyone can download the APK/IPA, extract the strings and
use the key from their own scripts: sending SMS on your bill, draining the AI quota, or reading data the key can
access. `--obfuscate` only renames Dart symbols; string constants stay readable. Rotating a leaked key also breaks
every installed app that still contains it.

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

Keys that are public by design (Google Maps, Firebase config, Sentry DSN, analytics ids) may ship in the app, but
restrict them in the provider's console (package name + signing certificate, iOS bundle id, allowed APIs) and rely on
server-side rules (for example, Firebase Security Rules), not on the key being unknown. See
[run-and-build](../mobile/flutter/run-and-build.md) for what `--dart-define` is for and
[secrets-and-configuration](secrets-and-configuration.md) for backend secret handling.

**How to catch it:** In review, any `fromEnvironment` key or constant named `*_SECRET`, `*_KEY`, `*_TOKEN` is a
question. Run a secret scanner (gitleaks, trufflehog) on the repo and on `env/*.json`, and run `strings` on a release
APK before the first store upload.

## Tokens in SharedPreferences instead of secure storage

**Mistake:** Access and refresh tokens, PINs or encryption keys are stored with `SharedPreferences` (or an
unencrypted Hive box / plain file) because it is the easiest key-value store.

**Why it is dangerous:** `SharedPreferences` is a plain XML file on Android and a plist on iOS. On a rooted or
jailbroken device, through a device backup, or via a forensic tool on a lost phone, the file is readable and the
refresh token gives a long-lived session without the password. The Keychain and Android Keystore-backed storage
keep the key material out of the app's plain files.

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

Keep `SharedPreferences` for non-sensitive settings (theme, language, onboarding seen). Delete tokens on logout and
make the backend able to revoke refresh tokens, since device storage is never perfect. Setup, platform options and
the session controller pattern are in [secure-storage](../mobile/flutter/secure-storage.md); token lifetime and
rotation are in [authentication-and-sessions](authentication-and-sessions.md).

**How to catch it:** Grep for `SharedPreferences` / `Hive.openBox` next to the words `token`, `password`, `pin`,
`secret`. Inspect the app's data directory on an emulator after login.

## Client-only checks (premium flags, prices, roles)

**Mistake:** The app decides what the user may do: it hides admin buttons by role, unlocks premium content with a
local `isPremium` flag, or sends the price/discount it calculated to the backend, and the backend trusts it.

**Why it is dangerous:** The attacker does not need your UI. They can call the API directly with modified values,
patch the Dart check, or edit the locally cached flag. A price field in the request becomes "pay 0.01"; a role field
becomes "admin"; a hidden button is still a working endpoint.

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

In-app purchases follow the same rule: send the store receipt / purchase token to the backend, verify it with Apple
or Google there, and store the entitlement server-side. Hiding UI by role is fine for UX, as long as every endpoint
checks authorization again (see [api-vulnerabilities](api-vulnerabilities.md)).

**How to catch it:** For every request body, ask "what if the user sends a different value?". Fields like `price`,
`total`, `role`, `isPremium`, `userId`, `discount` in a mobile request are red flags. Test the API with curl/Postman,
not through the app.

## Sensitive data in logs and crash reports

**Mistake:** Request/response logging with headers and bodies stays enabled in release builds, or `print` /
`debugPrint` calls write tokens, OTPs and personal data; crash reports attach the same data.

**Why it is dangerous:** On Android, other tools (ADB, a connected computer, older devices with log access) can read
logcat; on iOS the console is visible to anyone with the device and a Mac. Crash reporting services store the data
for months and give access to many people. One logged `Authorization` header is a working session.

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

`debugPrint` is not removed in release builds, so it is not a "debug only" log. With Sentry, keep `sendDefaultPii`
off and scrub request data in `beforeSend`. What to log and how to redact is covered in
[logging-and-monitoring](logging-and-monitoring.md).

**How to catch it:** Run a release build, log in, and read `adb logcat` / the Xcode console. Lint with
`avoid_print`, and grep for `LogInterceptor` and `debugPrint(` with `token`, `password`, `otp`.

## Unvalidated deep links and app links

**Mistake:** The app registers a custom scheme (`myapp://`) or unverified HTTPS links and acts on the parameters
directly: opens `?url=` in a WebView, follows `?redirect=`, or performs an action (`/transfer?to=...`) without
confirmation.

**Why it is dangerous:** Any app can register the same custom scheme, so a malicious app can intercept links meant
for yours (including OAuth redirects carrying codes). Any website or message can craft a link, so parameters are
attacker-controlled input: a link can open a phishing page inside your trusted WebView or trigger an action the user
never intended. Without `assetlinks.json` / `apple-app-site-association`, HTTPS links are not verified and Android
shows a chooser or opens the browser.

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

In the fixed version, link parameters are checked and actions only open a screen:

```mermaid
flowchart TD
    L["Incoming deep link"] --> R{"Route"}
    R -- "/open" --> C{"url is https and<br/>host in _allowedHosts?"}
    C -- yes --> W["WebViewPage(url)"]
    C -- no --> H["/home"]
    R -- "/transfer" --> T["TransferPage(prefillTo)"]
    T --> U["User reviews and confirms"]
    U --> S["Server re-checks everything"]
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

Use verified links: `android:autoVerify="true"` on the intent filter plus `https://<domain>/.well-known/assetlinks.json`,
and the Associated Domains entitlement plus `https://<domain>/.well-known/apple-app-site-association`. Both files are
served over HTTPS as JSON, without redirects.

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

For OAuth/SSO, use PKCE so an intercepted authorization code is useless (see
[authentication-and-sessions](authentication-and-sessions.md)).

**How to catch it:** List every route reachable from a link and every parameter it reads. Test with
`adb shell am start -a android.intent.action.VIEW -d "<url>"` and `xcrun simctl openurl booted "<url>"` using
unexpected values. Check verification with `adb shell pm get-app-links <package>`.

## Cleartext traffic and disabled certificate checks

**Mistake:** The app allows plain HTTP (`usesCleartextTraffic="true"`, `NSAllowsArbitraryLoads`), or a
`badCertificateCallback` that accepts every certificate, added "for the test server", reaches production.

**Why it is dangerous:** On public Wi-Fi or any network the attacker controls, plain HTTP and unchecked TLS can be
read and modified: tokens are stolen, responses are changed. Accepting every certificate makes HTTPS equivalent to
HTTP.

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

Cleartext is already blocked by default on Android 9+ and by iOS App Transport Security; the mistake is turning it
back on. If a dev server needs HTTP, allow only that host in a debug-only config, and use a real certificate for
staging.

**How to catch it:** Grep for `badCertificateCallback`, `usesCleartextTraffic`, `cleartextTrafficPermitted="true"`,
`NSAllowsArbitraryLoads` and `http://` base URLs. Review the merged release `AndroidManifest.xml` and `Info.plist`.

## Certificate pinning done wrong

**Mistake:** Pinning is either added everywhere without a plan (a single leaf certificate hash with no backup), or
treated as a fix for problems it does not solve.

**Why it is dangerous:** Pinning protects against a mis-issued certificate or a CA the user was tricked into
installing; it is worth it for high-value apps (banking, health) that you control end to end. But Let's Encrypt and
most CAs rotate leaf certificates every few months. If the app pins only the current leaf, the next renewal makes
every installed app unable to reach the API until users update. Pinning also does not stop an attacker on their own
device; they can remove it.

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

Before pinning, decide: which certificates are pinned (CA or public key, never only the leaf), what the backup pin is,
who is told before a CA change, and how old app versions are forced to update (a minimum-version check that does not
go through the pinned client). Pin only your own API, not third-party SDK hosts.

**How to catch it:** Every pinning change has a written rotation plan. Monitor certificate expiry and test the
release build against a staging server with the next certificate before switching.

## Relying on root/jailbreak detection

**Mistake:** The app blocks rooted or jailbroken devices, or emulators, and treats that check as the protection for
payments, premium content or API abuse.

**Why it is dangerous:** The check runs on the attacker's device. Hooking tools and patched builds make it return
"not rooted", and it also blocks honest users with custom ROMs. If the backend trusts that the app is unmodified,
one bypass opens everything.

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

Root/jailbreak checks are acceptable as one input (show a warning, add friction, report a signal), not as a gate the
security depends on. Real controls are server-side: authorization, rate limits, server-verified purchases and
attestation verified on the backend.

**How to catch it:** For every check in the app, ask "what happens on the server if this check is removed?". If the
answer is "the attacker gets the feature", the control is in the wrong place.

## Sensitive screens without screenshot protection

**Mistake:** Screens that show card numbers, OTPs, recovery codes, IDs or private messages can be captured by
screenshots and screen recording and appear in the app switcher snapshot.

**Why it is dangerous:** Screenshots sync to cloud photo libraries, screen recordings are shared for support, and
screen-sharing or remote-control apps (a common fraud pattern) can watch the user enter an OTP. The app switcher
snapshot shows the last screen to anyone holding the phone.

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

This raises the bar but is not DRM; another camera still works. Combine it with re-authentication for the most
sensitive screens (see [local-auth](../mobile/flutter/local-auth.md)). Full setup is in
[screen-protector](../mobile/flutter/screen-protector.md).

**How to catch it:** Keep a list of sensitive screens in the design review and test each with a screenshot, a screen
recording and the app switcher on both platforms.

## WebView misconfiguration

**Mistake:** A WebView with JavaScript enabled loads arbitrary URLs (from deep links, push payloads or API data) and
exposes a JavaScript channel that can read tokens or trigger native actions.

**Why it is dangerous:** Any page that ends up in the WebView, including one reached by a redirect or a link inside
your own content, can call the bridge. If the bridge returns the session token or opens native features, a hostile
page gets the same power as your app. The WebView also looks like your app, which makes phishing convincing.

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

Enable JavaScript only when the page needs it. For login, do not embed the identity provider in a WebView; use the
system browser (Custom Tabs / ASWebAuthenticationSession) with PKCE.

**How to catch it:** Review every `loadRequest`, `addJavaScriptChannel` and `setNavigationDelegate`. Ask where the URL
comes from and what each bridge message can do if a hostile page sends it.

## References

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
