# Uygulama Versiyonu Component'i

[🇬🇧 English](app-version.md) | 🇹🇷 Türkçe

Projeler uygulama versiyonunu bir `AppVersion` component'i ile gösterir. Component, `package.json` içinde tanımlı versiyonu, paket manifest'inin tamamını tarayıcıya göndermeden gösterir.

## Nasıl çalışır

`vite.config.ts`, Vite başlarken `package.json` dosyasını okur ve sadece `version` alanını compile-time sabiti olarak açar:

```ts
define: {
  __APP_VERSION__: JSON.stringify(packageJson.version),
}
```

Uygulama kodundan `package.json` import edilmez: bu, bağımlılık listeleri ve script'ler dahil manifest'in tamamını client bundle'ına ekler. Sadece arayüzün ihtiyaç duyduğu alan açılır.

Sabitin tipi `src/vite-env.d.ts` içinde tanımlanır:

```ts
declare const __APP_VERSION__: string
```

Component bu değeri güvenle render edebilir:

```tsx
import { AppVersion } from './components/AppVersion/AppVersion'

;<AppVersion />
```

## Kaynak dosyalar

```text
src/components/AppVersion/
├── AppVersion.css
└── AppVersion.tsx
```

Değer hem development hem de production build'lerinde yerine konur. `package.json` içindeki versiyon değiştikten sonra geliştirme sunucusu yeniden başlatılır.

## Versiyonu güncelleme

`package.json` içindeki `version` alanı güncellenir, örneğin:

```json
{
  "version": "0.1.0"
}
```

Component, geliştirme sunucusu bir sonraki başlatıldığında veya bir sonraki production build'inde `v0.1.0` gösterir.

## Kaynak

- [Vite: Shared Options — define](https://vite.dev/config/shared-options.html#define)
