# Proje Yapısı ve Path Alias'ları

[🇬🇧 English](project-structure-and-path-aliases.md) | 🇹🇷 Türkçe

Projeler, `src` klasöründen başlayan import'lar için `@/` alias'ını kullanır.

## Neden alias kullanılır?

Dosyalar projede derinleştikçe relative import'ları okumak ve bakımını yapmak zorlaşır:

```ts
import { env } from '../../../config/env'
```

Kaynak alias'ı, aynı import'u onu yapan dosyanın derinliğinden bağımsız tutar:

```ts
import { env } from '@/config/env'
```

Birbirine sıkı bağlı dosyalar için (bir component ve stylesheet'i gibi) relative import kullanılır. Başka bir kaynak modülden veya klasörden import ederken `@/` kullanılır.

## TypeScript konfigürasyonu

Alias, `tsconfig.app.json` içinde tanımlanır:

```json
{
  "compilerOptions": {
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

Bu tanım, alias'lı import'lar için TypeScript tip kontrolü ve editör otomatik tamamlaması sağlar.

## Vite konfigürasyonu

Vite 8, `paths` eşlemesini ilgili TypeScript konfigürasyonundan doğrudan çözebilir:

```ts
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
})
```

Eşleme sadece TypeScript'te tutulur. Böylece editör ve bundler için ayrı alias tanımlarının bakımını yapmak gerekmez.

## Kaynak yapısı

```text
src/
├── app/          # Application providers and composition
├── assets/       # Images, locale files, and imported static assets
├── components/   # Reusable cross-feature UI components
├── config/       # Validated application configuration
├── features/     # Domain packages with their own API, model, queries, and UI
├── lib/          # Framework and transport infrastructure shared by features
├── pages/        # Route pages not owned by one domain feature
├── router/       # Lazy route definitions and Suspense boundaries
├── store/        # Client-owned Zustand state
├── theme/        # UI library providers and theme presets
├── App.tsx       # Application shell
├── index.css     # Global layout styles
├── main.tsx      # Browser entry point
└── vite-env.d.ts # Vite and application global types
```

Klasör, sadece uygulamada ona ait kod olduğunda eklenir. Boş mimari klasörleri yapıyı iyileştirmez, sadece tören ekler. `src/features` altındaki bir paket kendi server state'inin sahibidir; bkz. [TanStack Query ile Server State](server-state-tanstack-query.tr.md) ve [Feature Mimarisi](feature-architecture.tr.md).

## Referans

- [Vite: `resolve.tsconfigPaths`](https://vite.dev/config/shared-options.html#resolve-tsconfigpaths)
