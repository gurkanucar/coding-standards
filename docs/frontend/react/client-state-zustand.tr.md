# Zustand ile Client State

[🇬🇧 English](client-state-zustand.md) | 🇹🇷 Türkçe

Projeler, kullanıcı tercihleri gibi küçük ve paylaşılan client state için Zustand kullanır. Dil, renk modu, görsel tema ve yoğunluk (density) tek bir tipli store'da tutulur. Bir slider'ın konumu veya açık/kapalı bir toggle gibi geçici component değerleri local React state olarak kalır. Sunucu verisi Zustand'a konmaz; onun sahibi [TanStack Query](server-state-tanstack-query.tr.md)'dir.

## Kurulum

```bash
pnpm add zustand@latest
```

## Store tasarımı

`src/store/preferences-store.ts` gibi bir store modülü, state'i ve açık action'ları `create<PreferencesStore>()` ile birleştirir. Component'ler dar selector'larla subscribe olur:

```ts
const language = usePreferencesStore((state) => state.language)
const setLanguage = usePreferencesStore((state) => state.setLanguage)
```

Böylece component, store'daki ilgisiz alanlar değiştiğinde yeniden render olmaz. Bir component içinde store'un tamamı (`usePreferencesStore()`) seçilmez. Consumer'lar aynı tek kaynaktan okur: bir tema provider'ı (örneğin `AppThemeProvider`) görünüm selector'larını kullanıp UI kütüphanesinin token'larına çevirir; dil seçici ve `useMessages` hook'u ise dil alanını kullanır.

## Persistence

Resmi `persist` middleware'i, seçilen alanları proje önekli bir key ile (örneğin `<app>-preferences`) `localStorage`'a yazar. Action'lar `partialize` ile dışarıda bırakılır. Versiyon numarası ileride yapılacak migration'ları destekler; özel bir merge fonksiyonu da saklanan değerleri hydration'dan önce doğrular.

Tarayıcı store'una asla secret, access token veya sadece sunucuya ait konfigürasyon konmaz. Saklanan JSON kullanıcı tarafından görülebilir ve düzenlenebilir.

## Persist edilen bir tercih ekleme

1. Tipini ve alanını `PreferencesState`'e ekle.
2. Varsayılan değerini `initialPreferences`'a ekle.
3. `PreferencesActions`'a ve store başlatıcısına bir action ekle.
4. Alanı `partialize` içine dahil et.
5. `mergePersistedPreferences` içinde doğrula veya migrate et.
6. Kullanan component'te sadece o alanı seç.
7. Güncelleme, persistence, sıfırlama ve geçersiz saklanmış veri durumlarını testlerle kapsa.

## Zustand ne zaman kullanılır

Zustand, birbirinden uzak component'ler veya route'lar arasında paylaşılan state için kullanılır. Sahipliği daha doğru ifade ettiklerinde props, [URL search parametreleri](url-search-params.tr.md), form state veya local `useState` tercih edilir.

## Kaynak

- [Zustand: Persisting store data](https://zustand.docs.pmnd.rs/integrations/persisting-store-data)
