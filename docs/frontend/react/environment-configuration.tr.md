# Environment Konfigürasyonu

[🇬🇧 English](environment-configuration.md) | 🇹🇷 Türkçe

Projeler Vite mode'larını ve küçük, tipli bir konfigürasyon katmanını kullanır. Böylece uygulama kodu environment değerlerini her zaman tek ve tutarlı bir yerden okur.

## Dosya yapısı

```text
.
├── .env
├── .env.development
├── .env.example
├── .env.production
├── .env.test
└── src/
    ├── config/
    │   └── env.ts
    └── vite-env.d.ts
```

## Environment dosyaları

Vite dosyaları şu sırayla yükler:

1. `.env`: her mode'da ortak olan değerler.
2. `.env.local`: her mode için lokal override'lar.
3. `.env.[mode]`: mode'a özel değerler.
4. `.env.[mode].local`: belirli bir mode için lokal override'lar.

Mode'a özel değerler ortak değerlerden önceliklidir. Shell'de zaten tanımlı olan değişkenler en yüksek önceliğe sahiptir.

Commit'lenen dosyalar:

- `.env`: ortak ve hassas olmayan uygulama değerleri.
- `.env.development`: development varsayılanları.
- `.env.production`: production varsayılanları.
- `.env.test`: otomatik testlerin varsayılanları.
- `.env.example`: geliştiriciler ve deploy konfigürasyonu için referans.

`.local` ile biten dosyalar asla commit'lenmez. Vite şablonunun oluşturduğu `.gitignore` içindeki `*.local` kuralı bu dosyaları zaten dışarıda bırakır; bu kural korunur.

## Public değişkenler ve secret'lar

Tarayıcı kodunda sadece `VITE_` önekli değişkenler kullanılabilir. Bu değerler client bundle'ına gömülür ve herkese açıktır.

Parola, private API key, signing secret veya veritabanı bilgileri asla bir `VITE_*` değişkeninde tutulmaz. Hassas değerler güvenilir bir backend'de kalır.

## Tipli erişim

Özel environment variable'ların tipleri `src/vite-env.d.ts` dosyasında tanımlanır:

```ts
interface ImportMetaEnv {
  readonly VITE_APP_NAME: string
  readonly VITE_API_BASE_URL: string
  readonly VITE_FEATURE_ASSISTANT: string
  readonly VITE_FEATURE_MOCK_API: string
}
```

Uygulama kodu, `import.meta.env`'i kod tabanının her yerinde okumak yerine normalize edilmiş konfigürasyon nesnesini import eder:

```mermaid
flowchart LR
    E[".env ve .env.[mode] dosyaları"] --> M["import.meta.env<br/>yalnızca VITE_*"]
    S["Shell veya CI değişkenleri"] --> M
    M --> C["src/config/env.ts<br/>doğrular ve normalize eder"]
    C --> V["env"]
    V --> A["Ortak API client'ı"]
    V --> CO["Component'ler"]
```

```ts
import { env } from './config/env'

console.log(env.appName)
console.log(env.apiBaseUrl)
console.log(env.mockApi)
console.log(env.mode)
```

API feature'ları normalize edilmiş değerleri (`apiBaseUrl` gibi) base URL'i kendileri okumak yerine ortak bir API client üzerinden kullanır. Böylece başka bir backend'e geçmek için endpoint component'lerini değil, sadece environment konfigürasyonunu değiştirmek yeterlidir.

`src/config/env.ts` zorunlu değerleri hemen doğrular. Eksik bir değer, ilgisiz bir feature'da sonradan hata vermek yerine uygulama başlarken açık bir hata üretir.

## Yeni bir environment variable ekleme

Uygulamanın yeni bir environment değerine ihtiyacı olduğunda aşağıdaki akış izlenir. Örnek, `VITE_SUPPORT_EMAIL` adında zorunlu ve public bir destek adresi ekler.

### 1. Değerin public olup olamayacağına karar verin

`VITE_` öneki, değerin üretilen tarayıcı dosyalarında okunabilir olacağı anlamına gelir. Destek e-postası, public API adresi, analytics ölçüm ID'si veya feature flag uygun olabilir. Private API key, veritabanı parolası veya signing secret uygun değildir.

Değere tarayıcıda ihtiyaç yoksa frontend environment yapısına eklenmez. Backend'de veya deploy platformunda tutulur.

### 2. Değeri doğru `.env` dosyalarına ekleyin

Değer her environment'ta aynıysa `.env` dosyasına eklenir:

```dotenv
VITE_SUPPORT_EMAIL=support@example.com
```

Environment'a göre değişiyorsa her mode dosyasına eklenir:

```dotenv
# .env.development
VITE_SUPPORT_EMAIL=dev-support@example.com

# .env.production
VITE_SUPPORT_EMAIL=support@example.com

# .env.test
VITE_SUPPORT_EMAIL=test-support@example.com
```

`.env.example` dosyasına da güvenli bir örnek değer eklenir; böylece yeni bir geliştirici ve deploy konfigürasyonu değişkenin varlığından haberdar olur:

```dotenv
VITE_SUPPORT_EMAIL=support@example.com
```

Ortak bir değer her mode dosyasında tekrarlanmaz. `.env` ortak varsayılan olarak kullanılır ve sadece gereken yerde override edilir.

### 3. Tarayıcı tarafındaki TypeScript tipini tanımlayın

Ham değişken `src/vite-env.d.ts` dosyasına eklenir:

```ts
interface ImportMetaEnv {
  readonly VITE_APP_NAME: string
  readonly VITE_API_BASE_URL: string
  readonly VITE_SUPPORT_EMAIL: string
}
```

Bu tanım, yanlış yazılmış environment key'lerini geliştirme sırasında yakalar. Çalışma anında değerin var olduğunu doğrulamaz; bu yüzden merkezi config katmanı yine gereklidir.

### 4. Zorunlu key listesine ekleyin

`src/config/env.ts` içindeki `RequiredEnvKey` genişletilir:

```ts
type RequiredEnvKey = 'VITE_APP_NAME' | 'VITE_API_BASE_URL' | 'VITE_SUPPORT_EMAIL'
```

`EnvironmentSource` bu union'dan türetilir. Bu yüzden TypeScript artık `createEnvironment` çağrılırken yeni ham değeri de zorunlu tutar.

### 5. Normalize edilmiş bir uygulama alanı açın

Büyük harfli ham key, `createEnvironment` içinde uygulamaya uygun bir alana eşlenir:

```ts
export function createEnvironment(source: EnvironmentSource) {
  return Object.freeze({
    appName: getRequiredEnv(source, 'VITE_APP_NAME'),
    apiBaseUrl: getRequiredEnv(source, 'VITE_API_BASE_URL'),
    supportEmail: getRequiredEnv(source, 'VITE_SUPPORT_EMAIL'),
    mode: source.MODE,
    isDevelopment: source.DEV,
    isProduction: source.PROD,
  })
}
```

Trim, parse, fallback davranışı ve doğrulama burada yapılır. Component'ler bu kuralları tekrarlamaz.

### 6. Environment testlerini güncelleyin

Yeni zorunlu ham değer `src/config/env.test.ts` içindeki `validSource` nesnesine eklenir:

```ts
const validSource: EnvironmentSource = {
  VITE_APP_NAME: 'My App',
  VITE_API_BASE_URL: 'https://api.example.com',
  VITE_SUPPORT_EMAIL: 'support@example.com',
  MODE: 'test',
  DEV: true,
  PROD: false,
}
```

Beklenen normalize nesneye `supportEmail` eklenir. Değişkenin özel parse veya doğrulama kuralları varsa bu kurallar için odaklı başarılı ve başarısız test senaryoları da eklenir.

### 7. Normalize edilmiş değeri kullanın

Uygulama kodu merkezi `env` nesnesini kaynak alias'ı üzerinden import eder:

```tsx
import { env } from '@/config/env'

export function SupportLink() {
  return <a href={`mailto:${env.supportEmail}`}>Contact support</a>
}
```

Component'ler içinde `import.meta.env.VITE_SUPPORT_EMAIL` doğrudan okunmaz. Ham environment erişimini `src/config/env.ts` içinde tutmak doğrulamayı tutarlı kılar ve component'leri test etmeyi kolaylaştırır.

### 8. Yeniden başlatın ve ilgili her mode'u doğrulayın

Vite environment dosyalarını process başlarken okur. Bir değer eklendikten veya değiştirildikten sonra geliştirme sunucusu yeniden başlatılır:

```bash
pnpm dev
```

Ardından kalite ve build kontrolleri çalıştırılır:

```bash
pnpm check
pnpm build:development
pnpm build:production
```

Deploy edilen bir uygulamada aynı değişken hosting veya CI environment'ında da tanımlanır. Shell ve platformun sağladığı değerler commit'lenmiş `.env` dosyalarından önceliklidir.

### Değişiklik kontrol listesi

| Konum                     | Sorumluluk                                                   |
| ------------------------- | ------------------------------------------------------------ |
| `.env` veya `.env.[mode]` | Her environment için gerçek değeri sağlar                    |
| `.env.example`            | Key'i güvenli bir örnekle belgeler                           |
| `src/vite-env.d.ts`       | Ham `import.meta.env` tipini tanımlar                        |
| `src/config/env.ts`       | Değeri doğrular, parse eder ve normalize edilmiş halini açar |
| `src/config/env.test.ts`  | Zorunlu değerleri ve dönüşüm kurallarını test eder           |
| Feature/component dosyası | Sadece normalize edilmiş `env` alanını okur                  |
| CI veya hosting ayarları  | Commit'lenmeyen değeri deploy environment'ında sağlar        |

## Feature flag environment değerleri

`VITE_FEATURE_ASSISTANT` ve `VITE_FEATURE_MOCK_API` gibi build-time feature flag'ler `true` veya `false` string'i olmak zorundadır. Environment katmanı her flag'i boolean'a çevirir ve `yes` gibi belirsiz değerleri reddeder.

Bir yetenek flag'i, o yeteneğin mock API flag'inden ayrı tutulur: biri ürün route'unun var olup olmadığına, diğeri ona hangi transport'un cevap vereceğine karar verir. Development'ta mock API'ler açılabilir (örneğin MSW ile); production'da tarayıcı mock'lama kapalıdır. Vite `VITE_*` değerlerini build sırasında gömdüğü için bir flag'i değiştirmek geliştirme sunucusunu yeniden başlatmayı veya yeni bir deploy imajı üretmeyi gerektirir. Build-time flag bir kullanıcı tercihi değil, konfigürasyondur; bu yüzden client state store'unda veya local storage'da tutulmaz.

Merkezi `env` kuralının tek bilinçli istisnası HTML metadata'sıdır. Vite, `index.html` içinde doğrudan `%VITE_VARIABLE_NAME%` değişimini destekler; örneğin sayfa başlığı için `%VITE_APP_NAME%`. JavaScript ve TypeScript uygulama kodu merkezi `env` nesnesini kullanmaya devam eder.

## Lokal override'lar

Bir geliştiricinin makinesine özel bir değere ihtiyacı varsa Git'e eklenmeyen bir `.env.local` dosyası oluşturulur:

```dotenv
VITE_API_BASE_URL=http://localhost:4000/api
```

Bir environment dosyası değiştikten sonra Vite geliştirme sunucusu yeniden başlatılır.

## Geliştirme sunucusu

Geliştirme sunucusu development mode'unu kullanır:

```bash
pnpm dev
```

## Environment'a özel build'ler

`.env.development` değerleriyle build almak için:

```bash
pnpm build:development
```

`.env.production` değerleriyle build almak için:

```bash
pnpm build:production
```

Varsayılan build komutu production build'inin kısayoludur:

```bash
pnpm build
```

Her build, Vite çıktıyı `dist/` içine üretmeden önce TypeScript proje kontrollerini çalıştırır.

Vite mode'u ile `NODE_ENV` ayrı kavramlardır. `vite build --mode development`, development mode environment değerlerini yükleyerek optimize edilmiş bir build üretir.

## Yeni bir mode ekleme

Özel bir mode açıkça seçilebilir:

```bash
pnpm vite build --mode staging
```

Bu komut eşleşen bir `.env.staging` dosyasını kullanabilir.

## Kaynak

- [Vite: Env Variables and Modes](https://vite.dev/guide/env-and-mode)
