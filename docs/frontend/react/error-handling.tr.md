# Hata Yönetimi

[🇬🇧 English](error-handling.md) | 🇹🇷 Türkçe

Projeler bir kök React Error Boundary'si, odaklı bir fallback ekranı ve tek bir normalizasyon ve raporlama modülü kullanır.

## Hata yönetimi katmanları

```mermaid
flowchart TD
  A["Bilinmeyen fırlatılmış değer"] --> B["normalizeError()"]
  B --> C["reportError()"]
  C --> D["console fallback / konfigüre edilmiş monitoring adapter'ı"]
  B --> E[ErrorBoundary]
  E --> F["erişilebilir ErrorFallback UI"]
```

## Kök elementin doğrulanması

Tarayıcı giriş noktası, React root'unu oluşturmadan önce kök elementi doğrular:

```ts
const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Application root element was not found')
}
```

Eksik bir DOM sözleşmesi non-null assertion'ın arkasına saklanmaz.

## React root callback'leri

React 19 root callback'leri; yakalanan, yakalanmayan ve kurtarılabilir render hatalarını aynı reporter'a gönderir:

- `onCaughtError`
- `onUncaughtError`
- `onRecoverableError`

Reporter; hatayı, hata türünü, component stack'ini, URL'i, zaman damgasını, build versiyonunu ve environment'ı içeren tek bir normalize edilmiş payload oluşturur. Development'ta bu payload console'a yazılır. Production da bir adapter kurulana kadar console'u kullanır; böylece eksik bir monitoring entegrasyonu hataları asla sessizleştirmez.

## Production reporter'ının sorumluluğu

`configureErrorReporter`, küçük ve vendor'dan bağımsız bir adapter alır. Sentry, Datadog, Rollbar veya OpenTelemetry entegrasyonu:

- normalize edilmiş `Error`'ı göndermeli ve stack'ini korumalı;
- `kind`, release, environment, route ve React component stack'ini context olarak eklemeli;
- tekrar eden hataları gruplamalı ve gürültülü kurtarılabilir event'lerden örneklem almalı;
- token'ları, form değerlerini, kişisel bilgileri ve request body'lerini temizlemeli;
- authenticate olmuş kullanıcının id'sini sadece onaydan sonra eklemeli, kullanıcı nesnesinin tamamını asla eklememeli;
- render'ı bloklamadan, sağlayıcının SDK'sı içinde asenkron olarak flush etmeli.

Render'dan önce bir kez konfigüre edilir:

```ts
configureErrorReporter(({ error, context, release, environment, url }) => {
  monitoring.captureException(error, {
    tags: { kind: context.kind, release, environment },
    extra: { componentStack: context.componentStack, url },
  })
})
```

Feature kodu `reportError`'ı çağırır; monitoring vendor'ını asla doğrudan import etmez. Adapter'ın kendisi hata fırlatırsa bu hata yakalanır ve bir hata raporlama döngüsüne girmemek için console'a yazılır.

## Error Boundary

`ErrorBoundary`, alt elemanlar render edilirken fırlatılan hataları yakalar ve hatalı ağacı `ErrorFallback` ile değiştirir.

Boundary şunları destekler:

- Varsayılan, tüm uygulamayı kapsayan bir fallback.
- Feature seviyesindeki boundary'ler için özel bir fallback render fonksiyonu.
- Boundary'ye özel raporlama için bir `onError` callback'i.
- Retry edilebilir feature boundary'leri için bir reset fonksiyonu.

Boundary'ler her bir component'i tek tek sarmak yerine anlamlı kurtarma alanlarının etrafına yerleştirilir.

## Erişilebilir fallback

Varsayılan fallback:

- `role="alert"` kullanır.
- Odağı hata başlığına taşır.
- Kullanıcıya somut bir yeniden yükleme aksiyonu sunar.
- Teknik hata detaylarını sadece development sırasında gösterir.
- Açık, koyu, masaüstü ve mobil layout'ları destekler.

Fallback, genel bir hata kartı yerine uygulamanın mevcut görsel diline uyan, net bir teşhis paneli olarak tasarlanır.

## Error Boundary'lerin yakalamadıkları

React Error Boundary'leri; normal event handler'lardan, rastgele asenkron callback'lerden, server-side rendering'den veya boundary'nin kendisinden gelen hataları yakalamaz.

Beklenen asenkron ve event hataları oluştukları yerde ele alınır:

```ts
try {
  await saveChanges()
} catch (error) {
  reportError(error, { kind: 'caught' })
}
```

Beklenen hatalar normalde UI state'i olarak ifade edilir. Error Boundary'ler beklenmeyen render hataları için ayrılır.

## Testler

Test paketi şunları doğrular:

- Bilinmeyen fırlatılmış değerler normalize edilir.
- Hatalar console fallback'ine ulaşır ve konfigüre edilmiş bir adapter release bilgisi içeren context alır.
- Sağlıklı alt elemanlar normal şekilde render edilir.
- Bir render hatası fallback gösterir.
- Özel bir boundary, reset callback'i ile kurtarılabilir.
- Varsayılan fallback odak alır ve aksiyonu çalışır.

## Referans

- [React: Catching rendering errors with an Error Boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)
