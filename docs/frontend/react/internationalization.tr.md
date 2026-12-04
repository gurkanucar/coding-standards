# Uluslararasılaştırma (i18n)

[🇬🇧 English](internationalization.md) | 🇹🇷 Türkçe

Birden fazla dilde yayınlanan uygulamalar çevirileri `src/assets/locales/` altında, her dil için bir dosya olacak şekilde düz JSON dosyalarında tutar; `src/i18n/messages.ts` içindeki küçük bir hook aktif sözlüğü döndürür. Statik metinler için üçüncü parti bir i18n kütüphanesine gerek yoktur. Örneklerde İngilizce ve Türkçe kullanılır.

## Klasör yapısı

```text
src/
├── assets/
│   └── locales/
│       ├── en.json   # reference locale
│       └── tr.json
└── i18n/
    ├── messages.ts
    └── messages.test.ts
```

Çevirileri TypeScript nesneleri yerine JSON'da tutmanın üç faydası vardır:

- Çevirmenler ve içerik editörleri uygulama koduna dokunmadan metinleri güncelleyebilir.
- Dosyalar build adımı olmadan çeviri araçlarına aktarılabilir veya oradan alınabilir.
- Vite JSON'u birinci sınıf modül olarak ele alır; dosyalar diğer import'lar gibi bundle'a eklenir, tree-shake edilir ve cache'lenir.

## JSON dosyalarını yükleme

Vite JSON'u doğrudan import eder. TypeScript'in dosya yapısını çıkarabilmesi için `resolveJsonModule` gerekir; bu ayar `tsconfig.app.json` içinde açılır:

```json
{
  "compilerOptions": {
    "resolveJsonModule": true
  }
}
```

`src/i18n/messages.ts` her locale'i import eder ve Zustand tercih store'unda saklanan dile karşılık gelen sözlüğü dışarı verir:

```ts
import en from '@/assets/locales/en.json'
import tr from '@/assets/locales/tr.json'
import { usePreferencesStore, type Language } from '@/store/preferences-store'

export type Messages = typeof en

export const messages = {
  en,
  tr: tr satisfies Messages,
} as const satisfies Record<Language, Messages>

export function useMessages(): Messages {
  const language = usePreferencesStore((state) => state.language)

  return messages[language]
}
```

Referans locale İngilizcedir. `Messages` tipi `en.json`'dan türetilir ve diğer her locale `satisfies` ile buna karşı kontrol edilir. `tr.json`'da eksik veya yanlış yazılmış bir anahtar, tarayıcıya ulaşmadan tip kontrolünde (`pnpm check`) hata verir. Dıştaki `satisfies Record<Language, Messages>` ifadesi, `Language` union'ındaki her değerin bir sözlüğü olmasını garanti eder.

## Component'lerde mesaj kullanımı

Hook her component'te bir kez çağrılır ve iç içe anahtarlar doğrudan okunur:

```tsx
const messages = useMessages()

<Typography.Title>{messages.dashboard.title}</Typography.Title>
```

Sözlük düz bir nesne olduğu için anahtarlar otomatik tamamlanır ve tip kontrolünden geçer. Anahtarlar component'e göre değil feature'a göre (`navigation`, `dashboard`, `settings`) gruplanır; böylece metinler UI refactor'larından etkilenmez. Kullanıcıya görünen metinler component içine sabit yazılmaz.

## Dil değiştirme

Bir dil seçici (örneğin `LanguageSelect`) seçilen dili tercih store'una yazar. `useMessages` bu store'a abone olduğu için her component yeni sözlükle anında yeniden render olur ve seçim tarayıcı oturumları arasında korunur. Bkz. [Zustand ile Client State](client-state-zustand.tr.md).

Dil seçeneklerinde bayrak gösterilecekse `country-flag-icons` gibi yerel olarak bundle'a eklenen SVG bayraklar kullanılır. Paketin runtime bağımlılığı yoktur, TypeScript tanımlarını içerir ve doğrudan import'a izin verir; böylece sadece kullanılan bayraklar (burada `GB` ve `TR`) uygulama bundle'ına girer:

```tsx
import GB from 'country-flag-icons/react/3x2/GB'
import TR from 'country-flag-icons/react/3x2/TR'
```

Bayraklar sadece görseldir; erişilebilir seçenek etiketi çevrilmiş dil adı olarak kalır. Bayrak dosyaları runtime'da bir CDN'den yüklenmez.

## Yeni anahtar ekleme

1. Anahtarı `src/assets/locales/en.json`'a ekle.
2. Aynı anahtarı diğer tüm locale dosyalarına ekle.
3. `messages.<group>.<key>` üzerinden kullan.

Bir locale'de anahtar eksikse TypeScript hatayı `messages.ts` içindeki `satisfies` kontrolünde bildirir.

## Yeni dil ekleme

1. `en.json`'u kopyalayıp her değeri çevirerek `src/assets/locales/<code>.json` dosyasını oluştur.
2. `src/store/preferences-store.ts` içindeki `Language` union'ını ve `isLanguage` guard'ını genişlet.
3. Dosyayı `messages.ts` içinde import et ve `messages` map'ine ekle.
4. Dil seçiciye bir seçenek, `common` altına da bir görünen ad ekle.

## Testler

`src/i18n/messages.test.ts` JSON dosyalarını ve hook'u korur:

- Her locale, `en.json` ile birebir aynı anahtar yapısına sahiptir.
- Hiçbir çeviri boş string değildir.
- `useMessages` aktif dilin sözlüğünü döndürür ve dil değiştiğinde güncellenir.

## Ne zaman bir kütüphaneye geçilir

Bu yaklaşım statik metinleri karşılar. Ürün çoğul ekli interpolation, locale'e göre tarih ve sayı biçimlendirme, lazy loading ile yüklenen locale bundle'ları veya çeviri yönetim aracı entegrasyonu gerektirdiğinde `react-i18next` veya FormatJS'e geçilir.

## Kaynaklar

- [country-flag-icons](https://www.npmjs.com/package/country-flag-icons)
- [Vite: JSON imports](https://vite.dev/guide/features.html#json)
- [TypeScript: resolveJsonModule](https://www.typescriptlang.org/tsconfig/#resolveJsonModule)
