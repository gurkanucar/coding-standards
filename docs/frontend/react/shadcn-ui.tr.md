# shadcn/ui Frontend Standartları

[🇬🇧 English](shadcn-ui.md) | 🇹🇷 Türkçe

Bu kurallar React + Tailwind kullanan bütün web projelerim için geçerli: admin panel, dashboard, SaaS arayüzü ve AI/chat ekranları. Doküman Aralık 2026'da https://ui.shadcn.com/docs/components adresindeki bileşen listesine göre derlendi. Bölümler iki türlü:

- **Standart:** her projede uygulanır (kurulum, bileşen seçimi, kompozisyon, form, tarih/saat, select, tablo, admin düzeni, tema).
- **Katalog:** yalnızca o özellik gerekiyorsa uygulanır (AI/chat arayüzü, akış/diagram editörü, çok adımlı anket, RTL, zengin metin editörü, harita).

shadcn dışında izin verilen üç kütüphane vardır, her biri yalnızca kendi işi için: **React Flow** (düğüm/akış), **Tiptap** (zengin metin), **Leaflet** (harita). Bunların araç çubuğu, menü, panel ve popup'ları yine shadcn bileşenleriyle yapılır.

**Ana kural:** shadcn'de karşılığı olan bir şeyi sıfırdan yazma. Bileşen elle yazılmadan önce §3'teki listeye ve `npx shadcn@latest search` sonucuna bakılır. Agent'lar (Claude, Codex) da bu kurala uyar. "Basit bir modal yazayım", "küçük bir dropdown yapayım" gibi durumlarda da shadcn bileşeni kullanılır.

Metinde `<app>` projenin kısa adıdır. Örnekler **Base UI** tabanlı projeye göre yazıldı (`render` prop'u). Radix tabanlı projede `render={<X />}` yerine `asChild` kullanılır; bkz. §2.3.

---

## 1. Yasaklar (kısa liste)

| Yapma | Bunun yerine |
| --- | --- |
| `<input type="date">`, `type="datetime-local"`, `type="month"` (tarayıcının ve macOS'un kendi tarih seçicisi açılır) | `Calendar` + `Popover` ile Date Picker (§8) |
| Tarayıcının saat seçicisini açan `<input type="time">` | Gösterge gizlenmiş `Input type="time"` ya da saat/dakika `Select` (§8.4) |
| `<select>`, `NativeSelect` | `Select` (≤ ~15 seçenek), `Combobox` (arama gereken liste) (§9) |
| `window.alert/confirm/prompt` | `AlertDialog` (onay), toast (bilgi) |
| Elle yazılmış modal, drawer, dropdown, tooltip, popover | `Dialog`, `Sheet`, `Drawer`, `DropdownMenu`, `Tooltip`, `Popover` |
| MUI, Ant Design, Chakra, Mantine, react-select, react-datepicker, react-toastify, react-modal | shadcn karşılıkları; ek UI kütüphanesi eklenmez |
| Elle yazılmış `animate-pulse` kutuları, boş durum div'leri, uyarı kutuları | `Skeleton`, `Empty`, `Alert` |
| `<hr>`, `border-t` çizgisi | `Separator` |
| Renkli `span` ile durum etiketi | `Badge` |
| Admin paneli için kendi sidebar/layout'unu yazmak | `sidebar-07` + `dashboard-01` birleşimi (§6) |
| Chat ekranında kendi scroll/auto-scroll mantığı | `MessageScroller` (§K1) |
| Akış/diagram için kendi SVG/canvas çizimi | React Flow + React Flow UI (§K2) |
| `contentEditable`, Quill, Draft.js, CKEditor, TinyMCE, Slate | Tiptap (§K5) |
| Google Maps embed, Mapbox, elle `<iframe>` harita | Leaflet + react-leaflet (§K6) |
| `bg-blue-500`, `text-emerald-600`, `dark:bg-zinc-900` gibi ham renkler | Semantik token: `bg-primary`, `text-muted-foreground`, `bg-background` (§12) |

## 2. Kurulum ve sürüm

### 2.1 Yeni proje

Her zaman `shadcn@latest`. Bu belge yazılırken öneri `base-nova` preset'i (Base UI primitive'leri + Nova stili):

```sh
# yeni proje (Next.js App Router)
npx shadcn@latest init --name <app> --preset base-nova --template next
# Vite SPA
npx shadcn@latest init --name <app> --preset base-nova --template vite
# mevcut projede
npx shadcn@latest init --preset base-nova
```

Şablonlar: `next`, `vite`, `start` (TanStack Start), `react-router`, `astro`, `laravel`. Monorepo için `--monorepo`. Tema, renk ve font seçmek için https://ui.shadcn.com/create adresinde preset oluşturulur ve çıkan kod `init --preset <kod>` ile verilir. Preset kodu elle çözülmez. Vite projesinin kurulumu için bkz. [React + Vite Projesi Oluşturma](project-setup.tr.md).

### 2.2 Bütün bileşenleri baştan ekle

Projeye başlarken **tüm bileşenler bir kerede eklenir**. Böylece "bu projede Dialog yok, kendim yazayım" bahanesi kalmaz ve agent'lar `components/ui/` altında ne olduğunu görür:

```sh
npx shadcn@latest add --all
npx shadcn@latest add dashboard-01      # admin paneli varsa; sıra ve birleştirme için §6
npx shadcn@latest add sidebar-07
```

Kullanılmayan bileşen paket boyutunu artırmaz (import edilmeyen dosya bundle'a girmez). Bileşen dosyaları projeye ait kaynak koddur. Değiştirilebilir, ama:

- Değişiklik **minimum** tutulur. Yeni görünüm gerekiyorsa önce `variant`/`size` eklenir; ayrı bir kopya bileşen yazılmaz.
- Güncelleme öncesi fark incelenir: `npx shadcn@latest add button --dry-run` ve `--diff button.tsx`. `--overwrite` yalnızca bilinçli olarak kullanılır; yerel değişikliği siler.
- Upstream dosyası GitHub'dan elle kopyalanmaz; her zaman CLI kullanılır.

### 2.3 Primitive seçimi: Base UI / Radix / React Aria

Her bileşenin dokümanında üç sekme vardır (`/docs/components/base/...`, `/radix/...`, `/aria/...`). Seçim `init` sırasında `--base base|radix|aria` ile yapılır ve `components.json`'a yazılır.

- **Yeni proje: `base` (Base UI).** Bu dokümandaki örnekler Base UI'a göre.
- Eski Radix projesi Radix'te kalabilir; karıştırma yapılmaz (aynı projede iki primitive seti olmaz).
- Farklar: Base'de özel tetikleyici `render={<Button />}`, Radix'te `asChild`. Base'de `render` ile buton olmayan bir eleman (`<a>`) verilirse `nativeButton={false}` eklenir. `Select`/`Combobox` Base'de `items` alır. Slider değeri Base'de skaler, Radix'te dizi.

```tsx
// Base UI
<DialogTrigger render={<Button variant="outline" />}>Düzenle</DialogTrigger>
<Button render={<a href="/docs" />} nativeButton={false}>Dokümanlar</Button>

// Radix
<DialogTrigger asChild><Button variant="outline">Düzenle</Button></DialogTrigger>
```

### 2.4 Proje bağlamını oku

Kod yazmadan önce (agent dahil):

```sh
npx shadcn@latest info --json      # base, style, iconLibrary, aliases, tailwindVersion, kurulu bileşenler
npx shadcn@latest docs select calendar   # bileşen dokümanı + örnek URL'leri
npx shadcn@latest search @shadcn -q "sidebar"
npx shadcn@latest view @shadcn/dashboard-01
```

- Import yolu `components.json`'daki alias'tan gelir (`@/components/ui/...`); sabit varsayılmaz.
- İkon kütüphanesi `iconLibrary` alanına göre (`lucide-react`, `@tabler/icons-react`...). Farklı kütüphaneden ikon import edilmez.
- Next.js'te (`isRSC: true`) state/event kullanan dosyanın başına `"use client"`.

## 3. Bileşen kataloğu

Bütün liste (Aralık 2026). Ad sütunu `npx shadcn@latest add <ad>` ile kullanılır.

### 3.1 Form ve girdi

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Field | `field` | **Her form alanının iskeleti**: `FieldGroup`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend` |
| Input | `input` | Tek satır metin, e-posta, sayı, şifre |
| Input Group | `input-group` | İkon, ön ek/son ek, içinde buton olan girdi (arama kutusu, prompt alanı) |
| Input OTP | `input-otp` | Doğrulama kodu (6 hane) |
| Textarea | `textarea` | Çok satırlı metin |
| Checkbox | `checkbox` | Bağımsız evet/hayır, çoklu seçim listesi |
| Radio Group | `radio-group` | 2–7 seçenekten biri, açıklamalı seçenekler (plan seçimi) |
| Switch | `switch` | Anında uygulanan aç/kapa ayarı |
| Select | `select` | Arama gerektirmeyen kısa liste |
| Combobox | `combobox` | Aranabilir liste, çoklu seçim (chip'li), uzak veriden arama |
| Native Select | `native-select` | **Kullanılmaz** (§9) |
| Slider | `slider` | Aralık/değer seçimi (fiyat aralığı, ses) |
| Toggle / Toggle Group | `toggle`, `toggle-group` | Görünüm değiştirme (liste/grid), 2–7 seçenekli segment |
| Calendar | `calendar` | Satır içi takvim, Date Picker'ın parçası |
| Date Picker | (`popover` + `calendar`) | Tarih, tarih aralığı, tarih+saat (§8) |
| Label | `label` | Field dışındaki tekil etiket (çoğunlukla `FieldLabel` yeter) |
| Button / Button Group | `button`, `button-group` | Aksiyon; bitişik buton grubu (bölünmüş buton, pagination) |
| Questionnaire | `questionnaire` | Çok adımlı soru-cevap (onboarding anketi, agent'ın kullanıcıya soru sorması) (§K3) |

### 3.2 Veri gösterimi

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Card | `card` | Gruplanmış içerik, KPI kartı, ayar bölümü |
| Table | `table` | Basit statik tablo |
| Data Table | (`table` + TanStack Table) | Sıralama, filtre, pagination, satır seçimi olan liste (§11.1) |
| Badge | `badge` | Durum, etiket, sayı |
| Avatar | `avatar` | Kullanıcı resmi (her zaman `AvatarFallback` ile) |
| Item | `item` | Liste satırı: ikon/medya + başlık + açıklama + aksiyon (ayar listesi, entegrasyon listesi, onay kutusu) |
| Chart | `chart` | Recharts sarmalayıcısı; tema uyumlu grafikler (§11.2) |
| Carousel | `carousel` | Görsel/kart kaydırma |
| Aspect Ratio | `aspect-ratio` | Sabit oranlı medya |
| Kbd | `kbd` | Klavye kısayolu gösterimi (`⌘K`) |
| Code Block | `code-block` | Kod, terminal çıktısı, log, diff; satır numarası ve kopyalama |
| Typography | `typography` | Başlık/paragraf stilleri (içerik sayfaları) |
| Empty | `empty` | Boş liste/arama sonucu/ilk kullanım durumu |
| Accordion / Collapsible | `accordion`, `collapsible` | Açılır-kapanır bölümler (SSS, gelişmiş ayarlar) |

### 3.3 Navigasyon ve düzen

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Sidebar | `sidebar` | Uygulama yan menüsü (admin için hazır blok §6) |
| Breadcrumb | `breadcrumb` | Sayfa konumu (admin header'ında zorunlu) |
| Tabs | `tabs` | Aynı sayfada bölüm değiştirme |
| Navigation Menu | `navigation-menu` | Pazarlama sitesi üst menüsü |
| Menubar | `menubar` | Masaüstü uygulama tarzı menü (editörler) |
| Pagination | `pagination` | Sayfa numaraları |
| Separator | `separator` | Ayırıcı çizgi |
| Scroll Area | `scroll-area` | Stilli kaydırma alanı |
| Resizable | `resizable` | Boyutlandırılabilir paneller (liste + detay, editör + önizleme) |
| Direction | `direction` | RTL dil desteği (§K4) |

### 3.4 Overlay'ler ve menüler

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Dialog | `dialog` | Odaklı görev: oluştur/düzenle formu |
| Alert Dialog | `alert-dialog` | Geri alınamaz işlem onayı (sil, iptal et) |
| Sheet | `sheet` | Yandan açılan panel: detay görünümü, filtre paneli |
| Drawer | `drawer` | Mobilde alttan açılan panel |
| Popover | `popover` | Tetikleyiciye bağlı küçük içerik (date picker, hızlı filtre) |
| Hover Card | `hover-card` | Üzerine gelince önizleme (kullanıcı kartı, kaynak/alıntı) |
| Tooltip | `tooltip` | Kısa açıklama (ikon butonlarında zorunlu) |
| Dropdown Menu | `dropdown-menu` | Aksiyon menüsü (satır `⋯` menüsü, kullanıcı menüsü) |
| Context Menu | `context-menu` | Sağ tık menüsü |
| Command | `command` | Komut paleti (`⌘K`), aranabilir liste |

### 3.5 Geri bildirim

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Toast | `toast` | Geçici bildirim ("Kaydedildi") (§7.3) |
| Alert | `alert` | Sayfa içi kalıcı uyarı/bilgi kutusu |
| Progress | `progress` | Belirli ilerleme (yükleme %) |
| Spinner | `spinner` | Belirsiz bekleme, buton içi yükleniyor |
| Skeleton | `skeleton` | İçerik yüklenirken yer tutucu |

### 3.6 Konuşma / AI yapı taşları

| Bileşen | Ad | Ne zaman |
| --- | --- | --- |
| Message | `message` | Bir mesaj satırı: avatar, hizalama, header, footer |
| Bubble | `bubble` | Mesaj balonu yüzeyi (metin, tepki, alıntı) |
| Message Scroller | `message-scroller` | Chat kaydırma kabı: otomatik takip, geçmiş yükleme, en alta in butonu |
| Attachment | `attachment` | Dosya/görsel eki; yükleniyor/hata durumu |
| Marker | `marker` | Konuşma içi durum satırı, sistem notu, etiketli ayırıcı |
| Trace | `trace` | Düşünme, tool çağrısı, kaynak gibi adım satırları |

AI Elements kalıpları (Reasoning, Tool, Sources, Plan, ...) bu yapı taşlarından kurulur; bkz. §K1.

## 4. İhtiyaç → bileşen eşlemesi

| İhtiyaç | Kullan |
| --- | --- |
| "Silmek istediğine emin misin?" | `AlertDialog` |
| Kayıt oluştur/düzenle formu | Masaüstünde `Dialog` (kısa form) veya `Sheet` (uzun form); mobilde `Drawer` (§7.2) |
| Tablo satırındaki aksiyonlar | `DropdownMenu` (`⋯` ikon butonu + `Tooltip`) |
| Global arama / hızlı geçiş | `CommandDialog` + `⌘K` kısayolu |
| Liste filtreleri | Toolbar'da `Input` (arama) + `Combobox`/`DropdownMenu` checkbox'ları; çok filtre varsa `Sheet` |
| Ayarlar sayfası | `Tabs` veya alt rota + `Card` + `FieldGroup`; aç/kapa için `Switch` içeren `Item` |
| Plan/paket seçimi | `RadioGroup` + kart görünümlü `FieldLabel` |
| Liste/grid görünüm değiştirme | `ToggleGroup` |
| KPI kartları | `Card` + `Badge` (değişim %) — dashboard-01'deki `SectionCards` |
| Boş liste | `Empty` (ikon + başlık + açıklama + birincil aksiyon) |
| Dosya yükleme listesi | `Attachment` + `AttachmentGroup` |
| Etiket (tag) girişi | `Combobox` `multiple` + `ComboboxChips` |
| Kullanıcı seçici (uzak arama) | `Combobox` + debounce'lu sorgu |
| Kopyalanabilir API anahtarı | `InputGroup` + `InputGroupInput readOnly` + kopyala `InputGroupButton` |
| Log/JSON gösterimi | `CodeBlock` |
| Klavye kısayolu ipucu | `Kbd` |
| Adım adım sihirbaz | `Questionnaire` (soru-cevap) veya `Tabs`/state + `Progress` (form adımları) |

## 5. Kompozisyon ve stil kuralları

Bu kurallar shadcn'in kendi agent kurallarıyla aynı; ihlal eden kod review'da düzeltilir.

**Yapı**

- Alt öğeler grubunun içinde: `SelectItem` → `SelectGroup`, `DropdownMenuItem` → `DropdownMenuGroup`, `CommandItem` → `CommandGroup`, `TabsTrigger` → `TabsList`.
- `Dialog`, `Sheet`, `Drawer`, `AlertDialog` her zaman başlık içerir (`DialogTitle`...). Görünmesi istenmiyorsa `className="sr-only"`.
- `Card` tam kompozisyonla: `CardHeader` / `CardTitle` / `CardDescription` / `CardContent` / `CardFooter`. Hepsini `CardContent`'e doldurma.
- `Avatar` her zaman `AvatarFallback` içerir.
- Tetikleyiciyi fazladan `div` ile sarma; `render` (Base) veya `asChild` (Radix) kullan.
- `Button`'da `isLoading` prop'u yok; `Spinner` + `disabled` ile kurulur.

**Stil**

- `className` yerleşim içindir (genişlik, margin, grid). Bileşenin rengini/tipografisini `className` ile ezme; `variant`/`size` kullan, yoksa bileşene variant ekle.
- `space-x-*` / `space-y-*` yok; `flex flex-col gap-*` kullan.
- Eşit en/boy için `size-*` (`size-8`), `w-8 h-8` değil.
- `truncate`, uzun yazım değil.
- Koşullu sınıflar `cn()` ile.
- Overlay bileşenlerine `z-index` verme; kendi katmanlarını yönetirler.
- `dark:` ile elle renk verme; semantik token zaten iki temada çalışır.

**İkonlar**

- Buton içindeki ikon `data-icon="inline-start"` / `"inline-end"` alır; `size-4` gibi boyut sınıfı verilmez (bileşen boyutlar).
- İkon bileşen olarak geçilir (`icon={InboxIcon}`), string anahtarla aranmaz.
- Yalnızca ikondan oluşan butonda `aria-label` ve `Tooltip` zorunlu.

```tsx
// Yanlış
<div className="space-y-4">
  <button className="bg-blue-500 text-white px-3 py-2 rounded">{loading ? "..." : "Kaydet"}</button>
</div>

// Doğru
<div className="flex flex-col gap-4">
  <Button disabled={isPending}>
    {isPending ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
    Kaydet
  </Button>
</div>
```

## 6. Admin panel: varsayılan düzen (`sidebar-07` + `dashboard-01`)

Her admin panel bu iki bloğun birleşimiyle başlar. Kendi layout'u yazılmaz.

| Blok | Bize verdiği |
| --- | --- |
| **sidebar-07** | İkonlara daralan sidebar (`collapsible="icon"`), üstte `TeamSwitcher` (kiracı/şirket seçici), `NavMain` içinde `Collapsible` ile **alt menüler**, `NavProjects` (sağ tık/⋯ menülü kısa liste), altta `NavUser` (hesap menüsü) |
| **dashboard-01** | `inset` görünümlü sidebar, `SiteHeader` (trigger + başlık), `SectionCards` (KPI kartları), `ChartAreaInteractive` (zaman aralığı seçilebilir alan grafiği), `DataTable` (sürükle-bırak sıralama, sekme, kolon gizleme, pagination, satır seçimi), `NavDocuments`, `NavSecondary` |

Sonuç: **iskelet ve navigasyon sidebar-07'den, içerik sayfası dashboard-01'den.**

### 6.1 Kurulum sırası

İki blok aynı dosya adlarını yazar (`app-sidebar.tsx`, `nav-main.tsx`, `nav-user.tsx`, `app/dashboard/page.tsx`). Çakışmayı yönetmek için:

```sh
# 1) önce dashboard-01: kartlar, grafik, data table, site header, data.json gelir
npx shadcn@latest add dashboard-01

# 2) sidebar-07'yi yazmadan önce ne değişeceğine bak
npx shadcn@latest add sidebar-07 --dry-run
npx shadcn@latest add sidebar-07 --view components/nav-main.tsx

# 3) sidebar-07'yi ekle; çakışan dosyalarda sidebar-07 sürümünü seç
#    (app-sidebar, nav-main, nav-user). dashboard-01'in page.tsx'ini KORU.
npx shadcn@latest add sidebar-07
```

Birleştirmeden sonra dosyalar:

```
components/
  app-sidebar.tsx            # sidebar-07 tabanlı; dashboard-01'in NavSecondary'si eklenir
  team-switcher.tsx          # sidebar-07
  nav-main.tsx               # sidebar-07: collapsible alt menüler
  nav-projects.tsx           # sidebar-07 (gerekmiyorsa sil)
  nav-secondary.tsx          # dashboard-01: altta Ayarlar / Yardım / Ara
  nav-user.tsx               # sidebar-07
  site-header.tsx            # dashboard-01 + Breadcrumb eklenir
  section-cards.tsx          # dashboard-01
  chart-area-interactive.tsx # dashboard-01
  data-table.tsx             # dashboard-01 (liste sayfaları için şablon)
  nav-documents.tsx          # dashboard-01 (gerekmiyorsa sil)
app/(admin)/
  layout.tsx                 # SidebarProvider + AppSidebar + SidebarInset + SiteHeader
  dashboard/page.tsx         # SectionCards + Chart + DataTable
```

### 6.2 Layout

Sidebar ve header **layout'ta**, sayfada değil; böylece her admin sayfası aynı iskeleti kullanır.

```mermaid
flowchart TD
    L["app/(admin)/layout.tsx<br/>SidebarProvider"] --> S["AppSidebar<br/>(sidebar-07)"]
    L --> I["SidebarInset"]
    S --> T["TeamSwitcher"]
    S --> NM["NavMain"]
    S --> NS["NavSecondary"]
    S --> NU["NavUser"]
    I --> H["SiteHeader<br/>SidebarTrigger + Breadcrumb + ModeToggle"]
    I --> P["children<br/>dashboard/page.tsx"]
    P --> SC["SectionCards"]
    P --> CH["ChartAreaInteractive"]
    P --> DT["DataTable"]
```

```tsx
// app/(admin)/layout.tsx
import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" collapsible="icon" />
      <SidebarInset>
        <SiteHeader />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">{children}</div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
```

### 6.3 App sidebar (birleştirilmiş)

```tsx
// components/app-sidebar.tsx
"use client"

import * as React from "react"
import {
  LayoutDashboardIcon, UsersIcon, ShoppingCartIcon, Settings2Icon,
  LifeBuoyIcon, SearchIcon, BuildingIcon, StoreIcon,
} from "lucide-react"

import { NavMain } from "@/components/nav-main"
import { NavSecondary } from "@/components/nav-secondary"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail } from "@/components/ui/sidebar"

// Menü tek yerde tanımlanır; rol bazlı gizleme burada filtrelenir.
const data = {
  user: { name: "Gürkan", email: "admin@example.com", avatar: "/avatars/me.png" },
  teams: [
    { name: "Ana Şirket", logo: BuildingIcon, plan: "Enterprise" },
    { name: "Mağaza", logo: StoreIcon, plan: "Pro" },
  ],
  navMain: [
    { title: "Dashboard", url: "/dashboard", icon: LayoutDashboardIcon, isActive: true },
    {
      title: "Siparişler",
      url: "/orders",
      icon: ShoppingCartIcon,
      items: [
        { title: "Tüm siparişler", url: "/orders" },
        { title: "İadeler", url: "/orders/returns" },
        { title: "Kargo", url: "/orders/shipments" },
      ],
    },
    {
      title: "Kullanıcılar",
      url: "/users",
      icon: UsersIcon,
      items: [
        { title: "Liste", url: "/users" },
        { title: "Roller", url: "/users/roles" },
        { title: "Davetler", url: "/users/invites" },
      ],
    },
    {
      title: "Ayarlar",
      url: "/settings",
      icon: Settings2Icon,
      items: [
        { title: "Genel", url: "/settings" },
        { title: "Faturalama", url: "/settings/billing" },
        { title: "Entegrasyonlar", url: "/settings/integrations" },
      ],
    },
  ],
  navSecondary: [
    { title: "Yardım", url: "/help", icon: LifeBuoyIcon },
    { title: "Ara", url: "#search", icon: SearchIcon },
  ],
}

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <TeamSwitcher teams={data.teams} />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={data.navMain} />
        <NavSecondary items={data.navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={data.user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
```

Kurallar:

- Tek kiracılı uygulamada `TeamSwitcher` yerine logo + uygulama adı olan `SidebarMenuButton` kullanılır.
- Aktif menü elle `isActive: true` yazılmaz; `usePathname()` (Next) / `useLocation()` (React Router) ile hesaplanır, alt menüsü aktif olan grup `defaultOpen` olur. Route ağacı ve layout route'ları için bkz. [Routing](routing.tr.md).
- Daraltılmış (ikon) modda alt menülü öğeler tooltip gösterir; her `SidebarMenuButton`'a `tooltip={item.title}` verilir.
- Sidebar state'i (açık/kapalı) `SidebarProvider` tarafından cookie'de tutulur; kendi state'ini yazma. Kısayol `⌘B` / `Ctrl+B` hazır gelir.

### 6.4 Site header (breadcrumb'lı)

dashboard-01'in `SiteHeader`'ı sabit başlık gösterir; sidebar-07'nin breadcrumb'ı buraya taşınır:

```tsx
// components/site-header.tsx
"use client"

import * as React from "react"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { ModeToggle } from "@/components/mode-toggle"

export function SiteHeader({ trail }: { trail?: { title: string; href?: string }[] }) {
  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
        <Breadcrumb>
          <BreadcrumbList>
            {trail?.map((crumb, i) => {
              const last = i === trail.length - 1
              return (
                <React.Fragment key={crumb.title}>
                  <BreadcrumbItem className={last ? undefined : "hidden md:block"}>
                    {last ? (
                      <BreadcrumbPage>{crumb.title}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink href={crumb.href}>{crumb.title}</BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {!last && <BreadcrumbSeparator className="hidden md:block" />}
                </React.Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
        <div className="ml-auto flex items-center gap-2">
          <ModeToggle />
        </div>
      </div>
    </header>
  )
}
```

(Breadcrumb dizisi rota tanımından üretilir; her sayfada elle yazılmaz.)

### 6.5 Dashboard sayfası

```tsx
// app/(admin)/dashboard/page.tsx
import { ChartAreaInteractive } from "@/components/chart-area-interactive"
import { DataTable } from "@/components/data-table"
import { SectionCards } from "@/components/section-cards"
import { getRecentOrders } from "@/lib/api/orders"

export default async function DashboardPage() {
  const orders = await getRecentOrders()
  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <SectionCards />
      <div className="px-4 lg:px-6">
        <ChartAreaInteractive />
      </div>
      <DataTable data={orders} />
    </div>
  )
}
```

- `data.json` yalnızca demo verisi; ilk gerçek API bağlandığında silinir.
- `SectionCards` 4 KPI kartıdır; her kart `CardDescription` (etiket) + `CardTitle` (değer) + `CardAction` içinde `Badge` (değişim) + `CardFooter` (açıklama) yapısını korur.
- Liste sayfaları (`/orders`, `/users`) `data-table.tsx`'i şablon alır; bkz. §11.1.

## 7. Overlay, menü ve geri bildirim örnekleri

### 7.1 Silme onayı

```tsx
<AlertDialog>
  <AlertDialogTrigger render={<Button variant="destructive" />}>
    <Trash2Icon data-icon="inline-start" />
    Sil
  </AlertDialogTrigger>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>Sipariş silinsin mi?</AlertDialogTitle>
      <AlertDialogDescription>
        #1042 numaralı sipariş kalıcı olarak silinecek. Bu işlem geri alınamaz.
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel>Vazgeç</AlertDialogCancel>
      <AlertDialogAction variant="destructive" onClick={onDelete}>Sil</AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
```

### 7.2 Responsive form paneli (masaüstü Dialog, mobil Drawer)

Hangi panelin açılacağı:

```mermaid
flowchart TD
    A["Kayıt oluştur/düzenle"] --> B{"Masaüstü mü?<br/>(min-width: 768px)"}
    B -->|"Hayır"| DR["Drawer"]
    B -->|"Evet"| C{"Form türü"}
    C -->|"Kısa form"| DI["Dialog"]
    C -->|"Uzun form (10+ alan) veya detay görünümü"| SH["Sheet side=right"]
    C -->|"Tam sayfa düzenleme"| RT["Ayrı rota"]
```

```tsx
"use client"
import { useMediaQuery } from "@/hooks/use-media-query"

export function EditCustomer({ customer }: { customer: Customer }) {
  const [open, setOpen] = React.useState(false)
  const isDesktop = useMediaQuery("(min-width: 768px)")

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button variant="outline" />}>Düzenle</DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Müşteriyi düzenle</DialogTitle>
            <DialogDescription>Değişiklikler kaydettiğinde uygulanır.</DialogDescription>
          </DialogHeader>
          <CustomerForm customer={customer} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger render={<Button variant="outline" />}>Düzenle</DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="text-left">
          <DrawerTitle>Müşteriyi düzenle</DrawerTitle>
          <DrawerDescription>Değişiklikler kaydettiğinde uygulanır.</DrawerDescription>
        </DrawerHeader>
        <CustomerForm customer={customer} className="px-4" onDone={() => setOpen(false)} />
      </DrawerContent>
    </Drawer>
  )
}
```

Uzun formlar (10+ alan) ve detay görünümleri `Sheet side="right"` içinde açılır; tam sayfa düzenleme ayrı rotadır.

### 7.3 Toast

Base UI projelerinde shadcn'in `toast` bileşeni kullanılır (`toast.add`). Radix tabanlı eski projelerde `sonner` (`toast()`) kalır. Bir projede tek toast sistemi olur; `Toaster` kök layout'a bir kez konur.

```tsx
// app/layout.tsx
import { Toaster } from "@/components/ui/toast"
// <body>{children}<Toaster /></body>

// kullanım
import { toast } from "@/components/ui/toast"

toast.add({ title: "Sipariş kaydedildi", type: "success" })
toast.add({
  title: "Kayıt silindi",
  description: "#1042",
  actionProps: { children: "Geri al", onClick: undo },
})
toast.promise(saveOrder(values), {
  loading: { title: "Kaydediliyor..." },
  success: { title: "Kaydedildi" },
  error: { title: "Kaydedilemedi" },
})
```

Kural: toast yalnızca geçici bilgidir. Kullanıcının düzeltmesi gereken hata alanın yanında (`FieldError`) veya sayfada (`Alert variant="destructive"`) gösterilir; toast'ta kaybolmaz.

### 7.4 Satır aksiyon menüsü

```tsx
<DropdownMenu>
  <Tooltip>
    <TooltipTrigger render={<DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Aksiyonlar" />} />}>
      <MoreHorizontalIcon />
    </TooltipTrigger>
    <TooltipContent>Aksiyonlar</TooltipContent>
  </Tooltip>
  <DropdownMenuContent align="end">
    <DropdownMenuGroup>
      <DropdownMenuItem onClick={onView}>Görüntüle</DropdownMenuItem>
      <DropdownMenuItem onClick={onEdit}>Düzenle</DropdownMenuItem>
      <DropdownMenuItem onClick={onCopyId}>
        ID'yi kopyala
        <DropdownMenuShortcut>⌘C</DropdownMenuShortcut>
      </DropdownMenuItem>
    </DropdownMenuGroup>
    <DropdownMenuSeparator />
    <DropdownMenuGroup>
      <DropdownMenuItem variant="destructive" onClick={onAskDelete}>Sil</DropdownMenuItem>
    </DropdownMenuGroup>
  </DropdownMenuContent>
</DropdownMenu>
```

Menüden açılan `AlertDialog` menünün içine yazılmaz; state ile menü dışında açılır (aksi halde menü kapanınca dialog da kapanır).

### 7.5 Komut paleti (`⌘K`)

```tsx
"use client"
export function CommandMenu() {
  const [open, setOpen] = React.useState(false)
  const router = useRouter()

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const go = (href: string) => { setOpen(false); router.push(href) }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Sayfa veya komut ara..." />
      <CommandList>
        <CommandEmpty>Sonuç yok.</CommandEmpty>
        <CommandGroup heading="Sayfalar">
          <CommandItem onSelect={() => go("/dashboard")}><LayoutDashboardIcon />Dashboard</CommandItem>
          <CommandItem onSelect={() => go("/orders")}><ShoppingCartIcon />Siparişler</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Aksiyonlar">
          <CommandItem onSelect={() => go("/orders/new")}>
            <PlusIcon />Yeni sipariş<CommandShortcut>⌘N</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
```

Header'da tetikleyici: `Button variant="outline"` + "Ara..." + `<Kbd>⌘K</Kbd>`.

### 7.6 Boş, yükleniyor, hata durumları

Her liste/sayfa üç durumu ayrı ele alır:

```tsx
if (isLoading) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  )
}

if (error) {
  return (
    <Alert variant="destructive">
      <AlertCircleIcon />
      <AlertTitle>Siparişler yüklenemedi</AlertTitle>
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  )
}

if (orders.length === 0) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon"><InboxIcon /></EmptyMedia>
        <EmptyTitle>Henüz sipariş yok</EmptyTitle>
        <EmptyDescription>İlk sipariş geldiğinde burada görünecek.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button render={<a href="/orders/new" />} nativeButton={false}>Sipariş oluştur</Button>
      </EmptyContent>
    </Empty>
  )
}
```

`isLoading` ve `error` veri katmanından gelir; bkz. [TanStack Query, API Erişimi ve Cache Key'leri](server-state-tanstack-query.tr.md). Render hataları ve uygulama seviyesindeki hata yakalama için bkz. [Hata Yönetimi](error-handling.tr.md).

## 8. Tarih ve saat

**Tarih/saat girişi her zaman shadcn Calendar ile yapılır.** Tarayıcının veya işletim sisteminin (macOS, iOS, Android) kendi seçicisi kullanılmaz: her platformda farklı görünür, temaya uymaz, Türkçe formatı tarayıcıya bağlıdır.

Ortak kurallar:

- Biçimlendirme `date-fns`; Türkçe için `import { tr } from "date-fns/locale"`, `Calendar`'a `locale={tr}` ve `weekStartsOn={1}` (Pazartesi).
- Gösterim formatı: `format(date, "d MMMM yyyy", { locale: tr })` → "4 Aralık 2026"; kısa: `"dd.MM.yyyy"`; tarih+saat: `"dd.MM.yyyy HH:mm"`.
- API'ye **ISO 8601 UTC** gönderilir (`date.toISOString()`); yalnızca tarih olan alanlarda (doğum günü) `format(date, "yyyy-MM-dd")` — saat dilimi kayması olmasın diye `Date` → UTC dönüşümü yapılmaz.
- Saat dilimi gösterimi kullanıcınınkidir; sunucu render'ında hydration farkı olmasın diye `timeZone` istemcide (`useEffect`) belirlenir.
- Geçmiş/gelecek kısıtı `disabled` ile: `disabled={{ before: new Date() }}`.
- Doğum tarihi gibi uzak yıllar için `captionLayout="dropdown"` (ay/yıl seçici) + `startMonth` / `endMonth`.

### 8.1 Tek tarih

```tsx
"use client"
import { format } from "date-fns"
import { tr } from "date-fns/locale"
import { CalendarIcon } from "lucide-react"

export function DatePicker({ value, onChange }: { value?: Date; onChange: (d?: Date) => void }) {
  const [open, setOpen] = React.useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" className={cn("w-60 justify-start font-normal", !value && "text-muted-foreground")} />
        }
      >
        <CalendarIcon data-icon="inline-start" />
        {value ? format(value, "d MMMM yyyy", { locale: tr }) : "Tarih seç"}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value}
          onSelect={(d) => { onChange(d); setOpen(false) }}
          locale={tr}
          weekStartsOn={1}
        />
      </PopoverContent>
    </Popover>
  )
}
```

### 8.2 Tarih aralığı (rapor filtresi)

```tsx
import type { DateRange } from "react-day-picker"

export function DateRangePicker({ value, onChange }: { value?: DateRange; onChange: (r?: DateRange) => void }) {
  const label = value?.from
    ? value.to
      ? `${format(value.from, "dd.MM.yyyy")} – ${format(value.to, "dd.MM.yyyy")}`
      : format(value.from, "dd.MM.yyyy")
    : "Tarih aralığı seç"

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="w-72 justify-start font-normal" />}>
        <CalendarIcon data-icon="inline-start" />
        {label}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="range"
          defaultMonth={value?.from}
          selected={value}
          onSelect={onChange}
          numberOfMonths={2}
          locale={tr}
          weekStartsOn={1}
        />
      </PopoverContent>
    </Popover>
  )
}
```

Raporlarda hazır aralıklar ("Son 7 gün", "Bu ay", "Geçen ay") Popover içinde takvimin yanına `Button variant="ghost"` listesi olarak eklenir; dashboard grafiğinde ise `ToggleGroup` (masaüstü) + `Select` (mobil) kullanılır (dashboard-01'deki `ChartAreaInteractive` örneği).

### 8.3 Tarih + saat

```tsx
export function DateTimePicker({ value, onChange }: { value?: Date; onChange: (d?: Date) => void }) {
  const time = value ? format(value, "HH:mm") : "09:00"

  const setDate = (d?: Date) => {
    if (!d) return onChange(undefined)
    const [h, m] = time.split(":").map(Number)
    d.setHours(h, m, 0, 0)
    onChange(d)
  }
  const setTime = (t: string) => {
    if (!value) return
    const [h, m] = t.split(":").map(Number)
    const next = new Date(value)
    next.setHours(h, m, 0, 0)
    onChange(next)
  }

  return (
    <FieldGroup className="flex-row">
      <Field>
        <FieldLabel htmlFor="date">Tarih</FieldLabel>
        <Popover>
          <PopoverTrigger render={<Button id="date" variant="outline" className="w-44 justify-between font-normal" />}>
            {value ? format(value, "dd.MM.yyyy") : "Tarih seç"}
            <ChevronDownIcon data-icon="inline-end" />
          </PopoverTrigger>
          <PopoverContent className="w-auto overflow-hidden p-0" align="start">
            <Calendar mode="single" selected={value} captionLayout="dropdown" onSelect={setDate} locale={tr} weekStartsOn={1} />
          </PopoverContent>
        </Popover>
      </Field>
      <Field className="w-28">
        <FieldLabel htmlFor="time">Saat</FieldLabel>
        <Input
          id="time"
          type="time"
          step="60"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="appearance-none bg-background [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
        />
      </Field>
    </FieldGroup>
  )
}
```

`type="time"` yalnızca klavyeyle saat yazmak için kalır; tarayıcının saat açılır seçicisi CSS ile gizlenir (shadcn'in kendi "Date and Time Picker" örneği budur).

### 8.4 Randevu / slot saati

Saatler belirli aralıklarla seçiliyorsa (15 dk, 30 dk) serbest giriş yerine seçim yapılır:

```tsx
const slots = Array.from({ length: 20 }, (_, i) => {
  const h = 9 + Math.floor(i / 2)
  const m = i % 2 ? "30" : "00"
  return { label: `${String(h).padStart(2, "0")}:${m}`, value: `${String(h).padStart(2, "0")}:${m}` }
})

<Select items={slots} value={slot} onValueChange={setSlot}>
  <SelectTrigger className="w-32"><SelectValue placeholder="Saat" /></SelectTrigger>
  <SelectContent>
    <SelectGroup>
      {slots.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
    </SelectGroup>
  </SelectContent>
</Select>
```

Takvim + yanında dolu/boş slot listesi gerekiyorsa: `Calendar` (satır içi) + `ScrollArea` içinde `ToggleGroup` slot butonları.

## 9. Select, Combobox ve çoklu seçim

| Durum | Bileşen |
| --- | --- |
| 2–7 seçenek, hepsi görünsün | `RadioGroup` veya `ToggleGroup` |
| Arama gerekmeyen kısa liste (≤ ~15) | `Select` |
| Uzun liste, aranabilir (ülke, şehir, kategori) | `Combobox` |
| Sunucudan arama (kullanıcı, müşteri, ürün) | `Combobox` + debounce'lu fetch |
| Çoklu seçim, etiket | `Combobox multiple` + `ComboboxChips` |
| Filtre menüsündeki çoklu seçenek | `DropdownMenuCheckboxItem` veya `Combobox multiple` |
| Durum değiştirme (satırdaki "Aktif ▾") | `DropdownMenuRadioGroup` |

`NativeSelect` ve `<select>` kullanılmaz: tarayıcının (macOS'ta sistem menüsünün) açılır listesini gösterir, temaya uymaz. (Tek istisna: performans nedeniyle çok uzun ve sade bir mobil form ve bu belgeye yazılı gerekçe.)

### 9.1 Select

```tsx
const statuses = [
  { label: "Beklemede", value: "pending" },
  { label: "Hazırlanıyor", value: "processing" },
  { label: "Kargoda", value: "in_transit" },
  { label: "Teslim edildi", value: "delivered" },
]

<Select items={statuses} value={status} onValueChange={setStatus}>
  <SelectTrigger className="w-48"><SelectValue placeholder="Durum seç" /></SelectTrigger>
  <SelectContent>
    <SelectGroup>
      <SelectLabel>Sipariş durumu</SelectLabel>
      {statuses.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
    </SelectGroup>
  </SelectContent>
</Select>
```

### 9.2 Combobox (aranabilir)

```tsx
const cities = ["İstanbul", "Ankara", "İzmir", "Bursa", "Antalya" /* ... */]

<Combobox items={cities} value={city} onValueChange={setCity}>
  <ComboboxInput placeholder="Şehir ara..." />
  <ComboboxContent>
    <ComboboxEmpty>Şehir bulunamadı.</ComboboxEmpty>
    <ComboboxList>
      {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
    </ComboboxList>
  </ComboboxContent>
</Combobox>
```

Nesne listesinde `itemToStringValue={(c) => c.name}` verilir; form'a `id` yazılır, ekranda ad gösterilir.

### 9.3 Çoklu seçim (etiketler)

```tsx
<Combobox items={tags} multiple value={selected} onValueChange={setSelected}>
  <ComboboxChips>
    <ComboboxValue>
      {(values: string[]) => values.map((v) => <ComboboxChip key={v}>{v}</ComboboxChip>)}
    </ComboboxValue>
    <ComboboxChipsInput placeholder="Etiket ekle..." />
  </ComboboxChips>
  <ComboboxContent>
    <ComboboxEmpty>Etiket yok.</ComboboxEmpty>
    <ComboboxList>
      {(item) => <ComboboxItem key={item} value={item}>{item}</ComboboxItem>}
    </ComboboxList>
  </ComboboxContent>
</Combobox>
```

## 10. Formlar

- Düzen **her zaman** `FieldGroup` + `Field`. `div` + `Label` + `space-y` yazılmaz.
- İlişkili checkbox/radio grubu `FieldSet` + `FieldLegend`.
- Validation: `Field`'a `data-invalid`, kontrole `aria-invalid`, mesaj `FieldError`. Devre dışı: `Field`'a `data-disabled`, kontrole `disabled`.
- Form kütüphanesi: **React Hook Form + Zod** (varsayılan). TanStack Form kullanan projede shadcn'in TanStack Form rehberi izlenir; ikisi aynı projede karışmaz.
- Şema istemci ve sunucuda ortaktır (`lib/schemas/<kaynak>.ts`); sunucunun döndürdüğü alan hataları (`422`, bkz. [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)) `form.setError(field, { message })` ile ilgili alana yazılır. Validation'ın hangi katmana ait olduğu için bkz. [Feature Paket Mimarisi](feature-architecture.tr.md).
- Gönderim sırasında submit butonu `disabled` + `Spinner`.

```tsx
"use client"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import * as z from "zod"

const schema = z.object({
  name: z.string().min(2, "En az 2 karakter."),
  email: z.email("Geçerli bir e-posta gir."),
  role: z.enum(["admin", "editor", "viewer"], { message: "Rol seç." }),
  startsAt: z.date({ message: "Başlangıç tarihi seç." }),
  notifications: z.boolean(),
})
type Values = z.infer<typeof schema>

const roles = [
  { label: "Yönetici", value: "admin" },
  { label: "Editör", value: "editor" },
  { label: "Görüntüleyici", value: "viewer" },
]

export function InviteForm() {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", notifications: true },
  })

  async function onSubmit(values: Values) {
    const res = await api.invite(values)
    if (!res.ok) {
      for (const err of res.errors ?? []) form.setError(err.field as keyof Values, { message: err.message })
      return
    }
    toast.add({ title: "Davet gönderildi", type: "success" })
    form.reset()
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <FieldGroup>
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="name">Ad soyad</FieldLabel>
              <Input {...field} id="name" aria-invalid={fieldState.invalid} />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="email">E-posta</FieldLabel>
              <Input {...field} id="email" type="email" aria-invalid={fieldState.invalid} />
              <FieldDescription>Davet bağlantısı bu adrese gider.</FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="role"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Rol</FieldLabel>
              <Select items={roles} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger aria-invalid={fieldState.invalid}><SelectValue placeholder="Rol seç" /></SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {roles.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="startsAt"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Başlangıç</FieldLabel>
              <DatePicker value={field.value} onChange={field.onChange} />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="notifications"
          control={form.control}
          render={({ field }) => (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="notifications">E-posta bildirimleri</FieldLabel>
                <FieldDescription>Yeni siparişlerde e-posta al.</FieldDescription>
              </FieldContent>
              <Switch id="notifications" checked={field.value} onCheckedChange={field.onChange} />
            </Field>
          )}
        />
        <Field orientation="horizontal">
          <Button type="button" variant="outline" onClick={() => form.reset()}>Temizle</Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Spinner data-icon="inline-start" />}
            Davet gönder
          </Button>
        </Field>
      </FieldGroup>
    </form>
  )
}
```

**Girdi içinde buton/ikon:** `InputGroup` + `InputGroupInput` (içeride düz `Input` kullanılmaz).

```tsx
<InputGroup>
  <InputGroupAddon><SearchIcon /></InputGroupAddon>
  <InputGroupInput placeholder="Sipariş ara..." />
  <InputGroupAddon align="inline-end"><Kbd>⌘K</Kbd></InputGroupAddon>
</InputGroup>

<InputGroup>
  <InputGroupInput readOnly value={apiKey} />
  <InputGroupAddon align="inline-end">
    <InputGroupButton size="icon-xs" aria-label="Kopyala" onClick={() => copy(apiKey)}><CopyIcon /></InputGroupButton>
  </InputGroupAddon>
</InputGroup>
```

**Seçenek seti (2–7):** `ToggleGroup`; butonları döngüyle üretip elle "aktif" state tutma.

## 11. Tablolar ve grafikler

### 11.1 Data Table

- Basit, etkileşimsiz tablo: `Table`.
- Sıralama/filtre/pagination/seçim gereken her liste: **TanStack Table + `Table`**. Başlangıç şablonu dashboard-01'in `data-table.tsx`'idir; yeni liste sayfası onu kopyalayıp kolonları değiştirerek yazılır.
- shadcn'in Data Table rehberi TanStack Table'ın kurulu sürümüne göre izlenir (v9 API'si v8'den farklı: `useTable` + `tableFeatures`). Kodu kopyalamadan önce `npm ls @tanstack/react-table` ile sürüme bak.
- Dosya düzeni: `columns.tsx` (kolon tanımı, `"use client"`), `data-table.tsx` (genel tablo), `page.tsx` (veriyi çeker).
- Sunucu tarafı pagination/sıralama/filtre: tablo state'i URL query'sine yazılır (`?page=2&sort=-createdAt&status=pending`); API sözleşmesi [REST API Tasarım Rehberi](../../api/rest/rest-api-design.tr.md)'ndeki pagination kurallarına uyar. 1000+ satırı istemciye çekip istemcide sayfalamak yasak. URL'deki liste state'i için bkz. [Liste State'i için URL Search Parametreleri](url-search-params.tr.md).
- Hazır parçalar: kolon başlığında sıralama `DropdownMenu`, kolon gizleme `DropdownMenuCheckboxItem`, sayfa boyutu `Select`, sayfa geçişi `Button` grubu, satır seçimi `Checkbox`, satır aksiyonu §7.4. Satır aksiyonu ve filtre kuralları için bkz. [Tablo Aksiyonları ve Filtreler](table-actions-and-filters.tr.md).
- Toplu aksiyon: seçili satır varsa tablo üstünde "3 seçili · Sil · Dışa aktar" çubuğu (`ButtonGroup`).
- Yükleniyor: satır sayısı kadar `Skeleton` satırı; boş: tablo gövdesinde `Empty`.

### 11.2 Grafikler

`Chart` (Recharts sarmalayıcısı) kullanılır; renkler `ChartConfig` ile tema değişkenlerinden gelir, hex yazılmaz.

```tsx
"use client"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"

const chartConfig = {
  online: { label: "Online", color: "var(--chart-1)" },
  store: { label: "Mağaza", color: "var(--chart-2)" },
} satisfies ChartConfig

export function SalesChart({ data }: { data: { month: string; online: number; store: number }[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Aylık satış</CardTitle>
        <CardDescription>Ocak – Haziran 2026</CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="min-h-64 w-full">
          <BarChart accessibilityLayer data={data}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="online" fill="var(--color-online)" radius={4} />
            <Bar dataKey="store" fill="var(--color-store)" radius={4} />
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}
```

- `ChartContainer`'a her zaman yükseklik (`min-h-*` / `h-*`) verilir.
- Tooltip/legend için Recharts'ın kendi bileşeni değil `ChartTooltipContent` / `ChartLegendContent`.
- Sayılar `Intl.NumberFormat("tr-TR")` ile; para birimi `{ style: "currency", currency: "TRY" }`.

## 12. Tema, dark mode, erişilebilirlik

- Renkler yalnızca CSS değişkenleri/semantik sınıflar: `background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `chart-1..5`, `sidebar-*`. Marka rengi gerekirse `tailwindCssFile`'daki (`globals.css`) değişkenler değiştirilir; yeni CSS dosyası açılmaz.
- Başarı/uyarı gibi yeni anlamsal renk gerekiyorsa `--success` / `--warning` değişkeni tanımlanır ve `@theme inline` ile sınıfa bağlanır; bileşende ham renk yazılmaz.
- Dark mode: Next.js'te `next-themes` (`ThemeProvider attribute="class"`), Vite'ta shadcn dokümanındaki `ThemeProvider`. Header'da `ModeToggle` (`DropdownMenu`: Açık/Koyu/Sistem).
- Erişilebilirlik: ikon butonlarında `aria-label`; overlay başlıkları; form alanlarında `FieldLabel htmlFor`; klavyeyle gezilebilirlik bozulmaz (shadcn primitive'leri sağlar, sarmalayan `div`'ler bozmasın).
- Dil: arayüz metinleri Türkçe ise `<html lang="tr">`. Büyük/küçük harf dönüşümünde `toLocaleUpperCase("tr-TR")` (I/İ sorunu). Çok dilli arayüz için bkz. [Uluslararasılaştırma (i18n)](internationalization.tr.md).

## 13. Agent ve review kontrol listesi

Agent'a verilen her UI görevinde ve her PR'da:

- [ ] `npx shadcn@latest info` okundu; base (`render`/`asChild`), ikon kütüphanesi ve alias'lar doğru.
- [ ] Yeni yazılan her bileşen için önce §3 ve `npx shadcn@latest search` kontrol edildi; shadcn'de karşılığı olan bir şey elle yazılmadı.
- [ ] Native `date`/`time`/`select` girdisi, `alert/confirm`, ek UI kütüphanesi yok.
- [ ] Formlar `FieldGroup` + `Field`; validation `data-invalid` + `aria-invalid` + `FieldError`.
- [ ] Overlay'lerde başlık var; ikon butonlarında `aria-label` + `Tooltip`.
- [ ] Ham renk, `space-y-*`, `w-N h-N`, `dark:` renk, ikonlara boyut sınıfı yok.
- [ ] Liste ekranlarında yükleniyor (`Skeleton`), hata (`Alert`) ve boş (`Empty`) durumları var.
- [ ] Admin paneli sidebar-07 + dashboard-01 iskeletini kullanıyor; menü tek bir veri dizisinden geliyor.
- [ ] Değiştirilen `components/ui/*` dosyası varsa nedeni PR açıklamasında yazılı.

---

## Katalog: ihtiyaç halinde uygulanacak tasarımlar

### K1. AI / chat arayüzü

shadcn'in AI Elements'i ayrı bir paket değildir; temel bileşenlerden (`message`, `bubble`, `message-scroller`, `trace`, `code-block`, `attachment`, `marker`, `input-group`) kurulan kalıplardır. Kod projeye kopyalanır. Her kalıbın sayfası https://ui.shadcn.com/docs/ai-elements altında, `.md` sürümü agent'a verilebilir ("Add the Reasoning pattern from https://ui.shadcn.com/docs/ai-elements/base/reasoning.md to my chat").

#### K1.1 Kurulum

```sh
npx shadcn@latest add message bubble message-scroller input-group attachment \
  trace code-block marker item hover-card progress dropdown-menu badge tooltip
npm install ai @ai-sdk/react            # AI SDK (useChat, streamText)
npm install streamdown                  # akan markdown cevabı render etmek için
npm install -D @shadcn/helpers          # model olmadan sahte konuşma (demo/test)
```

Referans uygulama: https://github.com/shadcn-ui/chatbot-template. Yeni chat ekranı buradan başlatılabilir.

#### K1.2 Kalıp → bileşen

| İhtiyaç | AI Elements kalıbı | Yapı taşları |
| --- | --- | --- |
| Konuşma akışı, otomatik kaydırma | Chat | `MessageScrollerProvider` / `MessageScroller` / `MessageScrollerItem` / `MessageScrollerButton` |
| Kullanıcı/asistan mesajı, kopyala/yeniden üret | Message | `Message` (`align="end"` kullanıcı) + `Bubble` + `MessageFooter` içinde ikon butonları |
| Mesaj yazma alanı, ek, gönder | Prompt Input | `InputGroup` + `InputGroupTextarea` + `InputGroupAddon align="block-end"` + `Attachment` |
| Model / efor seçimi | Model Selector | `DropdownMenu` + `DropdownMenuRadioGroup` (prompt alanının alt çubuğunda) |
| Hazır öneriler | Suggestion | Yatay kayan `Button variant="outline" size="sm"` satırı |
| Düşünme ("Thinking…" / "Thought") | Reasoning | `TraceCollapsible` + `TraceLine status="running"` |
| Tool çağrısı ve çıktısı | Tool | `Trace` + `CodeBlock` |
| Tool onayı (human-in-the-loop) | Confirmation | `Item variant="outline"` + Onayla/Reddet `Button` |
| Kaynaklar ("12 kaynak kullanıldı") | Sources | `TraceCollapsible` içinde link `TraceLine`'lar |
| Cümle içi alıntı | Inline Citation | `HoverCard` + `Badge`/küçük `Button` |
| Plan, yapılacaklar, adımlar | Plan / Queue / Task / Chain of Thought | `Trace` + `TraceDescription` ("2/5 tamamlandı") |
| Alt agent çalışması | Subagent | `Trace` + `Badge` + `CodeBlock` |
| Geri dönüş noktası | Checkpoint | `Marker variant="separator"` + "Geri yükle" `Button` |
| Bağlam penceresi doluluğu | Context | `HoverCard` + `Progress` |
| Sistem notu / durum satırı | — | `Marker` (`role="status"`) |
| Agent'ın kullanıcıya çok adımlı soru sorması | — | `Questionnaire` (§K3) |
| Dosya ağacı, terminal, test sonuçları, stack trace | File Tree / Terminal / Test Results / Stack Trace | `Collapsible`, `CodeBlock`, `Trace` |

#### K1.3 Örnek chat sayfası

```tsx
"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"
import { ArrowUpIcon, CircleCheckIcon, CopyIcon, GlobeIcon, LoaderCircleIcon, RefreshCwIcon, SquareIcon, TerminalIcon } from "lucide-react"
import { Streamdown } from "streamdown"

import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { Message, MessageContent, MessageFooter } from "@/components/ui/message"
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent,
  MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Trace, TraceCollapsible, TraceCollapsibleContent, TraceCollapsibleTrigger, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"

const suggestions = ["Bu haftanın satışlarını özetle", "İade oranı neden arttı?", "En çok satan 5 ürün"]

function ReasoningLine({ text, running }: { text: string; running: boolean }) {
  const [open, setOpen] = React.useState<boolean>()
  const line = (
    <TraceLine status={running ? "running" : undefined}>
      <TraceIcon>{running ? <LoaderCircleIcon className="animate-spin" /> : <CircleCheckIcon />}</TraceIcon>
      <TraceTitle>{running ? "Düşünüyor" : "Düşündü"}</TraceTitle>
    </TraceLine>
  )
  if (!text) return line
  return (
    <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="whitespace-pre-wrap">{text}</TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function ToolLine({ part, streaming }: { part: { state: string; input?: { command?: string }; output?: { stdout: string }; errorText?: string }; streaming: boolean }) {
  const command = part.input?.command
  if (part.state === "output-available" || part.state === "output-error") {
    const failed = part.state === "output-error"
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status={failed ? "error" : undefined}>
            <TraceIcon><TerminalIcon /></TraceIcon>
            <TraceTitle>{failed ? "Çalıştırılamadı" : "Çalıştırıldı"}: {command}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm">
            <CodeBlockContent wrap className="max-h-64">{failed ? part.errorText : part.output?.stdout}</CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }
  return (
    <TraceLine status={streaming ? "running" : "error"}>
      <TraceIcon><TerminalIcon /></TraceIcon>
      <TraceTitle>{streaming ? "Çalışıyor" : "Yarıda kaldı"}: {command}</TraceTitle>
    </TraceLine>
  )
}

function SourcesList({ parts }: { parts: { type: string; url?: string; title?: string }[] }) {
  const sources = parts
    .filter((p) => p.type === "source-url" && p.url)
    .filter((p, i, all) => all.findIndex((o) => o.url === p.url) === i)
  if (sources.length === 0) return null
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon><GlobeIcon /></TraceIcon>
            <TraceTitle>{sources.length} kaynak kullanıldı</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {sources.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                <TraceLine>
                  <TraceIcon><GlobeIcon /></TraceIcon>
                  <TraceTitle>
                    {s.title ?? new URL(s.url!).hostname}
                    <span className="sr-only"> (yeni sekmede açılır)</span>
                  </TraceTitle>
                </TraceLine>
              </a>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

export default function ChatPage() {
  const { messages, sendMessage, status, stop, regenerate } = useChat()
  const [text, setText] = React.useState("")
  const formRef = React.useRef<HTMLFormElement>(null)
  const streaming = status === "streaming"
  const busy = status === "submitted" || streaming

  const send = (value: string) => {
    if (!value.trim() || busy) return
    sendMessage({ text: value })
    setText("")
  }

  return (
    <div className="flex h-svh flex-col">
      <MessageScrollerProvider autoScroll defaultScrollPosition="last-anchor">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-3xl px-4">
              {messages.map((message, index) => {
                if (message.role === "user") {
                  return (
                    <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          {message.parts.map((part, i) =>
                            part.type === "text" ? (
                              <Bubble key={i} align="end" variant="muted">
                                <BubbleContent>{part.text}</BubbleContent>
                              </Bubble>
                            ) : null,
                          )}
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  )
                }
                const isLast = index === messages.length - 1
                const plain = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("")
                return (
                  <MessageScrollerItem key={message.id} messageId={message.id}>
                    <Message>
                      <MessageContent className="gap-2">
                        {message.parts.map((part, i) => {
                          if (part.type === "reasoning")
                            return <ReasoningLine key={i} text={part.text} running={streaming && isLast && part.state === "streaming"} />
                          if (part.type === "text")
                            return <Streamdown key={i}>{part.text}</Streamdown>
                          if (part.type === "tool-runCommand")
                            return <ToolLine key={part.toolCallId} part={part} streaming={streaming && isLast} />
                          return null
                        })}
                        <SourcesList parts={message.parts} />
                      </MessageContent>
                      {!(streaming && isLast) && (
                        <MessageFooter>
                          <Button variant="ghost" size="icon-xs" aria-label="Kopyala" onClick={() => navigator.clipboard.writeText(plain)}>
                            <CopyIcon />
                          </Button>
                          <Button variant="ghost" size="icon-xs" aria-label="Yeniden üret" onClick={() => regenerate({ messageId: message.id })}>
                            <RefreshCwIcon />
                          </Button>
                        </MessageFooter>
                      )}
                    </Message>
                  </MessageScrollerItem>
                )
              })}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pb-4">
        {messages.length === 0 && (
          <div className="flex gap-2 overflow-x-auto">
            {suggestions.map((s) => (
              <Button key={s} variant="outline" size="sm" className="shrink-0" onClick={() => send(s)}>{s}</Button>
            ))}
          </div>
        )}
        <form ref={formRef} onSubmit={(e) => { e.preventDefault(); send(text) }}>
          <InputGroup>
            <InputGroupTextarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  formRef.current?.requestSubmit()
                }
              }}
              placeholder="Bir şey sor..."
              aria-label="Mesaj"
              className="p-3"
            />
            <InputGroupAddon align="block-end">
              {busy ? (
                <InputGroupButton type="button" size="icon-sm" variant="default" className="ml-auto rounded-full" aria-label="Durdur" onClick={stop}>
                  <SquareIcon />
                </InputGroupButton>
              ) : (
                <InputGroupButton type="submit" size="icon-sm" variant="default" className="ml-auto rounded-full" aria-label="Gönder" disabled={!text.trim()}>
                  <ArrowUpIcon />
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
        </form>
      </div>
    </div>
  )
}
```

Sunucu tarafı (Next.js route):

```ts
// app/api/chat/route.ts
import { convertToModelMessages, streamText, type UIMessage } from "ai"
import { anthropic } from "@ai-sdk/anthropic"

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json()
  const result = streamText({
    model: anthropic("claude-sonnet-5-5"),
    messages: await convertToModelMessages(messages),
  })
  return result.toUIMessageStreamResponse({ sendReasoning: true, sendSources: true })
}
```

#### K1.4 Chat kuralları

- Kaydırma, "en alta in" ve geçmiş yükleme `MessageScroller`'a bırakılır; `scrollIntoView` / `useEffect` ile elle scroll yazılmaz. Kullanıcı mesajı `scrollAnchor` olur (yeni tur ekranın üstüne hizalanır).
- Asistan cevabı markdown ise `Streamdown` ile render edilir; `dangerouslySetInnerHTML` yok.
- State `useChat`'in `status` alanından: `submitted`/`streaming` iken gönder butonu "Durdur" olur, hata durumunda `Alert` + "Tekrar dene".
- Tool onayı gereken işlemlerde (`needsApproval`) `Confirmation` kalıbı; `addToolApprovalResponse({ id, approved })` ile cevaplanır. Para/silme/dış gönderim yapan tool'lar onaysız çalışmaz.
- Ek yükleme: `Attachment state="uploading" | "error" | "done"`; dosyalar `sendMessage({ text, files })` ile gider; boyut/tür sınırı istemcide ve sunucuda.
- Mesaj içi uzun çıktı (`CodeBlock`) `max-h-*` ile sınırlanır.
- Demo, Storybook ve UI testleri gerçek modele bağlanmaz: `@shadcn/helpers/ai-sdk`'daki `createChat().user(...).assistant(...)` ile senaryolu konuşma + `chat.transport()` kullanılır.

### K2. Akış / diagram editörü (React Flow)

İş akışı editörü, otomasyon zinciri, DB şeması, org şeması, durum makinesi görselleştirme gibi düğüm-kenar arayüzlerinde **React Flow** (`@xyflow/react`, v13) + **React Flow UI** (shadcn registry'si olarak dağıtılan bileşenler) kullanılır. Kendi SVG/canvas çizimi, başka diagram kütüphanesi yazılmaz.

#### K2.1 Kurulum

```sh
npm install @xyflow/react
npx shadcn@latest add https://ui.reactflow.dev/base-node
npx shadcn@latest add https://ui.reactflow.dev/labeled-handle
npx shadcn@latest add https://ui.reactflow.dev/button-edge
npx shadcn@latest add https://ui.reactflow.dev/zoom-slider
npx shadcn@latest add https://ui.reactflow.dev/node-status-indicator
# gerektiğinde: database-schema-node, labeled-group-node, placeholder-node, node-tooltip,
# node-appendix, base-handle, button-handle, data-edge, animated-svg-edge, node-search, zoom-select, devtools
```

Stil (Tailwind 4) — `globals.css`'te, Tailwind katmanlarının arasına:

```css
@layer theme, base, xyflow, components, utilities;
@import "tailwindcss";
@import "tw-animate-css";
@import "@xyflow/react/style.css";
```

| React Flow UI bileşeni | Kullanım |
| --- | --- |
| `base-node` | Her özel düğümün iskeleti: `BaseNode`, `BaseNodeHeader`, `BaseNodeHeaderTitle`, `BaseNodeContent`, `BaseNodeFooter` |
| `node-status-indicator` | Düğümün çalışıyor/başarılı/hata durumu (workflow çalıştırma) |
| `labeled-handle` | Etiketli giriş/çıkış portu |
| `button-handle` | Port üzerinde "+" ile yeni düğüm ekleme |
| `database-schema-node` | Tablo + kolon satırları (ER diyagramı) |
| `labeled-group-node` | Düğüm grubu / alt akış |
| `placeholder-node` | "Adım ekle" yer tutucusu |
| `button-edge`, `data-edge`, `animated-svg-edge` | Ortasında buton olan / veri gösteren / animasyonlu kenar |
| `zoom-slider`, `zoom-select`, `node-search` | Kontroller |
| `devtools` | Geliştirmede düğüm/değişiklik inceleme (prod'da kapalı) |

#### K2.2 Örnek

```tsx
"use client"
import { useCallback } from "react"
import {
  ReactFlow, Background, Controls, MiniMap, Position, addEdge,
  useEdgesState, useNodesState, type Connection, type Node, type NodeProps,
} from "@xyflow/react"
import { BaseNode, BaseNodeContent, BaseNodeHeader, BaseNodeHeaderTitle } from "@/components/base-node"
import { LabeledHandle } from "@/components/labeled-handle"
import { ZoomSlider } from "@/components/zoom-slider"
import { Badge } from "@/components/ui/badge"

type StepData = { label: string; kind: "trigger" | "action" }
type StepNode = Node<StepData, "step">

function StepNodeView({ data }: NodeProps<StepNode>) {
  return (
    <BaseNode className="w-60">
      <BaseNodeHeader className="border-b">
        <BaseNodeHeaderTitle>{data.label}</BaseNodeHeaderTitle>
        <Badge variant="secondary">{data.kind === "trigger" ? "Tetikleyici" : "Aksiyon"}</Badge>
      </BaseNodeHeader>
      <BaseNodeContent>
        {data.kind !== "trigger" && <LabeledHandle id="in" title="Giriş" type="target" position={Position.Left} />}
        <LabeledHandle id="out" title="Çıkış" type="source" position={Position.Right} />
      </BaseNodeContent>
    </BaseNode>
  )
}

// Bileşen dışında: her render'da yeni obje olursa React Flow uyarır ve düğümler yeniden mount olur.
const nodeTypes = { step: StepNodeView }

const initialNodes: StepNode[] = [
  { id: "1", type: "step", position: { x: 0, y: 0 }, data: { label: "Yeni sipariş", kind: "trigger" } },
  { id: "2", type: "step", position: { x: 340, y: 0 }, data: { label: "E-posta gönder", kind: "action" } },
]
const initialEdges = [{ id: "e1-2", source: "1", sourceHandle: "out", target: "2", targetHandle: "in" }]

export function WorkflowEditor() {
  const [nodes, , onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
  const onConnect = useCallback((c: Connection) => setEdges((eds) => addEdge(c, eds)), [setEdges])

  return (
    <div className="h-[calc(100svh-var(--header-height))] w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        fitView
      >
        <Background />
        <Controls />
        <MiniMap />
        <ZoomSlider position="bottom-left" />
      </ReactFlow>
    </div>
  )
}
```

#### K2.3 Akış kuralları

- `<ReactFlow>`'un kabının yüksekliği tanımlı olmalı (yoksa hiçbir şey görünmez).
- `nodeTypes` / `edgeTypes` bileşen dışında tanımlanır.
- Düğüm içindeki buton, input, select gibi etkileşimli elemanlara `nodrag` (kaydırma alanlarına `nowheel`) sınıfı verilir.
- Düğüm içi formlar da shadcn bileşenleriyle yazılır (`Select`, `Input`, `Switch`); düğüm ayarlarının detayı sağdan açılan `Sheet`'te düzenlenir.
- Küçük editörde `useNodesState`/`useEdgesState`; düğüm ekleme, geri al/yinele, çalıştırma durumu olan editörde **Zustand** store. Otomatik yerleşim gerekiyorsa ELK (`elkjs`) veya dagre.
- Kaydedilen format `{ nodes, edges, viewport }` JSON'u (`toObject()`); sunucu kendi şemasıyla doğrular, istemcinin gönderdiği düğüm tiplerine körü körüne güvenmez.
- Düğüm paleti (sürükle-bırak listesi) sidebar'da `SidebarGroup` + `Item` ile yapılır.

### K3. Çok adımlı soru-cevap (`Questionnaire`)

Onboarding anketi, agent'ın netleştirme soruları, kısa sınav gibi "bir soru, sonra diğeri" akışlarında. Sıra, aktif soru, cevap durumu, doğrulama, ilerleme ve ileri/geri `Questionnaire` tarafından yönetilir; elle adım state'i yazılmaz.

```tsx
const items = [
  {
    name: "teamSize",
    required: true,
    prompt: "Ekibiniz kaç kişi?",
    description: "Plan önerisi için kullanılır.",
    choices: [
      { label: "1–5", value: "xs" },
      { label: "6–20", value: "sm" },
      { label: "21+", value: "md" },
    ],
  },
  {
    name: "goal",
    required: false,
    prompt: "En çok neyi hızlandırmak istiyorsunuz?",
    description: "İsterseniz atlayabilirsiniz.",
    choices: [
      { label: "Sipariş yönetimi", value: "orders" },
      { label: "Raporlama", value: "reports" },
    ],
  },
]

function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
  const answers = Object.fromEntries(new FormData(e.currentTarget))
  saveOnboarding(answers)
}

<Questionnaire items={items} onSubmit={handleSubmit}>
  <QuestionnaireProgress />
  {items.map((q) => (
    <QuestionnaireItem key={q.name} name={q.name} required={q.required}>
      <QuestionnaireTitle>{q.prompt}</QuestionnaireTitle>
      <QuestionnaireDescription>{q.description}</QuestionnaireDescription>
      <QuestionnaireChoices>
        {q.choices.map((c) => <QuestionnaireChoice key={c.value} value={c.value}>{c.label}</QuestionnaireChoice>)}
      </QuestionnaireChoices>
      <QuestionnaireError />
    </QuestionnaireItem>
  ))}
  <QuestionnaireActions>
    <QuestionnairePrevious />
    <QuestionnaireSkip />
    <QuestionnaireNext />
    <QuestionnaireSubmit />
  </QuestionnaireActions>
</Questionnaire>
```

Serbest metin cevabında `QuestionnaireInput` her zaman `aria-label` alır (placeholder etiket değildir). Uzun, alan alan doğrulanan formlar için Questionnaire değil §10'daki form yapısı kullanılır.

### K4. RTL dil desteği

Arapça/İbranice arayüz gerekiyorsa proje `init --rtl` ile kurulur (mevcut projede `npx shadcn@latest migrate rtl`), kök `<html dir="rtl">` + `DirectionProvider direction="rtl"`. Bileşenlerde `ml-*`/`mr-*`/`left-*` yerine mantıksal sınıflar (`ms-*`, `me-*`, `start-*`, `end-*`) kullanılır.

### K5. Zengin metin editörü (Tiptap)

Blog yazısı, ürün açıklaması, e-posta şablonu, yardım makalesi, not gibi biçimli içerik gerekiyorsa **Tiptap** (v3, ProseMirror tabanlı, headless) kullanılır. Düz metin yeterliyse `Textarea`; kod düzenleme gerekiyorsa editör değil Monaco/CodeMirror ayrı karar konusudur.

#### K5.1 Kurulum

```sh
npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extensions
# gerektiğinde: @tiptap/extension-image @tiptap/extension-table @tiptap/extension-text-align @tiptap/extension-mention
```

Tiptap headless'tır; araç çubuğu shadcn bileşenleriyle yazılır: biçim butonları `Toggle`/`ToggleGroup`, başlık seviyesi `Select` veya `DropdownMenu`, link `Popover` + `InputGroup`, görsel ekleme `Dialog`, slash komutu `Command`. Tiptap'ın hazır UI şablonlarından (`simple-editor`) alınan kod da bu bileşenlere dönüştürülür; ikinci bir buton/menü stili projeye girmez.

#### K5.2 Örnek

```tsx
"use client"
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { Placeholder } from "@tiptap/extensions"
import { BoldIcon, ItalicIcon, ListIcon, ListOrderedIcon, QuoteIcon, StrikethroughIcon } from "lucide-react"
import { Toggle } from "@/components/ui/toggle"
import { Separator } from "@/components/ui/separator"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const blocks = [
  { label: "Paragraf", value: "p" },
  { label: "Başlık 1", value: "h1" },
  { label: "Başlık 2", value: "h2" },
  { label: "Başlık 3", value: "h3" },
]

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      strike: editor.isActive("strike"),
      bullet: editor.isActive("bulletList"),
      ordered: editor.isActive("orderedList"),
      quote: editor.isActive("blockquote"),
      block: [1, 2, 3].find((l) => editor.isActive("heading", { level: l })),
    }),
  })

  const setBlock = (v: string) => {
    const chain = editor.chain().focus()
    if (v === "p") chain.setParagraph().run()
    else chain.toggleHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run()
  }

  return (
    <div className="flex flex-wrap items-center gap-1 border-b p-1">
      <Select items={blocks} value={state.block ? `h${state.block}` : "p"} onValueChange={setBlock}>
        <SelectTrigger size="sm" className="w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {blocks.map((b) => <SelectItem key={b.value} value={b.value}>{b.label}</SelectItem>)}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />
      <Toggle size="sm" aria-label="Kalın" pressed={state.bold} onPressedChange={() => editor.chain().focus().toggleBold().run()}><BoldIcon /></Toggle>
      <Toggle size="sm" aria-label="İtalik" pressed={state.italic} onPressedChange={() => editor.chain().focus().toggleItalic().run()}><ItalicIcon /></Toggle>
      <Toggle size="sm" aria-label="Üstü çizili" pressed={state.strike} onPressedChange={() => editor.chain().focus().toggleStrike().run()}><StrikethroughIcon /></Toggle>
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />
      <Toggle size="sm" aria-label="Madde listesi" pressed={state.bullet} onPressedChange={() => editor.chain().focus().toggleBulletList().run()}><ListIcon /></Toggle>
      <Toggle size="sm" aria-label="Numaralı liste" pressed={state.ordered} onPressedChange={() => editor.chain().focus().toggleOrderedList().run()}><ListOrderedIcon /></Toggle>
      <Toggle size="sm" aria-label="Alıntı" pressed={state.quote} onPressedChange={() => editor.chain().focus().toggleBlockquote().run()}><QuoteIcon /></Toggle>
    </div>
  )
}

export function RichTextEditor({ value, onChange }: { value?: object; onChange: (json: object) => void }) {
  const editor = useEditor({
    extensions: [StarterKit, Placeholder.configure({ placeholder: "Yazmaya başla..." })],
    content: value,
    immediatelyRender: false, // Next.js SSR hydration hatasını önler
    editorProps: {
      attributes: { class: "prose prose-sm dark:prose-invert max-w-none min-h-48 p-3 focus:outline-none" },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  })
  if (!editor) return null

  return (
    <div className="rounded-md border bg-background focus-within:ring-[3px] focus-within:ring-ring/50">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  )
}
```

Form içinde `Controller` ile `Field`'a bağlanır (§10); hata durumunda kabın `aria-invalid`/`data-invalid` stili `Input` ile aynı görünmelidir.

#### K5.3 Editör kuralları

- **Saklama formatı JSON** (`editor.getJSON()`). HTML yalnızca çıktı/e-posta için üretilir. Ekranda gösterirken aynı uzantılarla read-only `EditorContent` (`editable: false`) veya sunucuda `generateHTML` + **sanitize** (DOMPurify / sunucuda `sanitize-html`); kullanıcının girdiği HTML hiçbir zaman ham `dangerouslySetInnerHTML` ile basılmaz.
- Yalnızca ihtiyaç duyulan uzantılar eklenir; şema (izinli düğüm/işaret) sunucuda da doğrulanır.
- Görseller editöre base64 gömülmez; önce depoya yüklenir (`Attachment` ile ilerleme), editöre URL girer.
- Yazı tipografisi için `@tailwindcss/typography` (`prose`) kullanılır; renkler yine tema token'larından gelir.
- Mention, slash komutu gibi açılır listeler `Command`/`Popover` ile yapılır.
- Gerçek zamanlı ortak düzenleme gerekirse Tiptap Collaboration (Y.js) ayrı bir karar olarak yazılır.

### K6. Harita (Leaflet)

Konum gösterme, mağaza/şube haritası, adres seçme, saha ekibi takibi gibi ihtiyaçlarda **Leaflet** + **react-leaflet** kullanılır. Google Maps / Mapbox SDK'sı yalnızca Leaflet'in karşılayamadığı bir gereksinim (vektör 3D, Street View) yazılı olarak varsa seçilir.

#### K6.1 Kurulum

```sh
npm install leaflet react-leaflet
npm install -D @types/leaflet
```

- `leaflet/dist/leaflet.css` global CSS'e bir kez import edilir.
- Leaflet `window`'a erişir; Next.js'te harita bileşeni `dynamic(() => import("./map"), { ssr: false })` ile yüklenir, yerine `Skeleton` gösterilir.
- Varsayılan marker ikonu bundler'da kırılır; ikon açıkça tanımlanır (aşağıda) ya da `L.divIcon` ile shadcn stilinde marker yapılır.
- Leaflet panelleri yüksek `z-index` (400–1000) kullanır ve shadcn `Dialog`/`Sheet`/`Popover` üstüne çıkabilir. Harita kabına **`isolate`** sınıfı verilir; böylece z-index harita içinde kalır.

#### K6.2 Örnek

```tsx
// components/store-map.tsx  ("use client"; Next.js'te dynamic + ssr:false ile import edilir)
"use client"
import L from "leaflet"
import { MapContainer, Marker, Popup, TileLayer, useMapEvents } from "react-leaflet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

const icon = L.icon({
  iconUrl: "/leaflet/marker-icon.png",
  iconRetinaUrl: "/leaflet/marker-icon-2x.png",
  shadowUrl: "/leaflet/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
})

type Store = { id: string; name: string; lat: number; lng: number; open: boolean }

function PickLocation({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

export function StoreMap({ stores, onPick }: { stores: Store[]; onPick?: (lat: number, lng: number) => void }) {
  return (
    <div className="isolate h-96 w-full overflow-hidden rounded-xl border">
      <MapContainer center={[41.0082, 28.9784]} zoom={11} scrollWheelZoom={false} className="size-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> katkıcıları'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {stores.map((s) => (
          <Marker key={s.id} position={[s.lat, s.lng]} icon={icon}>
            <Popup>
              <div className="flex flex-col gap-2">
                <span className="font-medium">{s.name}</span>
                <Badge variant={s.open ? "secondary" : "outline"}>{s.open ? "Açık" : "Kapalı"}</Badge>
                <Button size="sm" render={<a href={`/stores/${s.id}`} />} nativeButton={false}>Detay</Button>
              </div>
            </Popup>
          </Marker>
        ))}
        {onPick && <PickLocation onPick={onPick} />}
      </MapContainer>
    </div>
  )
}
```

```tsx
// sayfada (Next.js)
import dynamic from "next/dynamic"
import { Skeleton } from "@/components/ui/skeleton"

const StoreMap = dynamic(() => import("@/components/store-map").then((m) => m.StoreMap), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full rounded-xl" />,
})
```

#### K6.3 Harita kuralları

- **Tile sağlayıcı:** `tile.openstreetmap.org` yalnızca geliştirme ve düşük trafik içindir (OSM tile kullanım politikası). Canlıda trafik varsa anahtarlı bir sağlayıcı (MapTiler, Stadia, Thunderforest) veya kendi tile sunucusu; anahtar env'den gelir. Attribution her zaman görünür kalır.
- Dark mode'da koyu tile seti kullanılır (sağlayıcının dark stili); harita CSS filtresiyle ters çevrilmez.
- Harita üstündeki kontroller (filtre, katman seçimi, "konumuma git") Leaflet kontrolü değil, haritanın üstüne konumlanmış shadcn `Button`/`ToggleGroup`/`Select`'tir.
- Çok marker (yüzlerce+) varsa kümeleme (`react-leaflet-cluster`) ve görünür alana göre sunucudan sorgu (bbox) kullanılır; tüm noktalar bir kerede çekilmez.
- Adres arama (geocoding) `Combobox` + debounce'lu sunucu proxy'si ile yapılır; Nominatim gibi servisler doğrudan istemciden ve sınırsız çağrılmaz (kullanım politikası, anahtar gizliliği).
- Koordinatlar `[lat, lng]` sırasıyla tutulur; GeoJSON'a dönüştürürken `[lng, lat]` olduğuna dikkat.

---

## Kaynaklar

| Ne | Adres |
| --- | --- |
| Bileşen listesi | https://ui.shadcn.com/docs/components |
| Bloklar (sidebar-07, dashboard-01) | https://ui.shadcn.com/blocks |
| Preset oluşturucu | https://ui.shadcn.com/create |
| CLI | https://ui.shadcn.com/docs/cli |
| AI Elements | https://ui.shadcn.com/docs/ai-elements |
| AI SDK yardımcıları | https://ui.shadcn.com/docs/helpers/ai-sdk |
| Formlar (React Hook Form) | https://ui.shadcn.com/docs/forms/react-hook-form |
| Topluluk registry'leri | https://ui.shadcn.com/docs/directory |
| LLM için tek dosya | https://ui.shadcn.com/llms.txt |
| React Flow UI | https://reactflow.dev/ui |
| Chatbot şablonu | https://github.com/shadcn-ui/chatbot-template |
| Tiptap | https://tiptap.dev/docs/editor/getting-started/install/react |
| react-leaflet | https://react-leaflet.js.org |
| OSM tile kullanım politikası | https://operations.osmfoundation.org/policies/tiles/ |

## İlgili dokümanlar

- [React + Vite Projesi Oluşturma](project-setup.tr.md)
- [Routing](routing.tr.md)
- [TanStack Query, API Erişimi ve Cache Key'leri](server-state-tanstack-query.tr.md)
- [Hata Yönetimi](error-handling.tr.md)
- [Feature Paket Mimarisi](feature-architecture.tr.md)
- [Liste State'i için URL Search Parametreleri](url-search-params.tr.md)
- [Tablo Aksiyonları ve Filtreler](table-actions-and-filters.tr.md)
- [Uluslararasılaştırma (i18n)](internationalization.tr.md)
