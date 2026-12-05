# shadcn/ui Frontend Standards

🇬🇧 English | [🇹🇷 Türkçe](shadcn-ui.tr.md)

These rules apply to all of my web projects that use React + Tailwind: admin panels, dashboards, SaaS interfaces, and AI/chat screens. The document was compiled in December 2026 from the component list at https://ui.shadcn.com/docs/components. Sections come in two kinds:

- **Standard:** applies to every project (setup, component choice, composition, forms, date/time, select, tables, admin layout, theme).
- **Catalog:** applies only when that feature is needed (AI/chat interface, flow/diagram editor, multi-step questionnaire, RTL, rich text editor, map).

Three libraries besides shadcn are allowed, each only for its own job: **React Flow** (nodes/flows), **Tiptap** (rich text), **Leaflet** (maps). Their toolbars, menus, panels, and popups are still built with shadcn components.

**Main rule:** do not write from scratch anything that has a shadcn equivalent. Before a component is written by hand, check the list in §3 and the result of `npx shadcn@latest search`. Agents (Claude, Codex) follow this rule too. Use a shadcn component even in cases like "let me write a simple modal" or "let me make a small dropdown".

In the text, `<app>` is the project's short name. The examples are written for a **Base UI** based project (the `render` prop). In a Radix-based project, use `asChild` instead of `render={<X />}`; see §2.3.

---

## 1. Prohibitions (short list)

| Don't | Instead |
| --- | --- |
| `<input type="date">`, `type="datetime-local"`, `type="month"` (opens the browser's and macOS's own date picker) | Date Picker with `Calendar` + `Popover` (§8) |
| `<input type="time">` that opens the browser's time picker | `Input type="time"` with the indicator hidden, or hour/minute `Select` (§8.4) |
| `<select>`, `NativeSelect` | `Select` (≤ ~15 options), `Combobox` (list that needs search) (§9) |
| `window.alert/confirm/prompt` | `AlertDialog` (confirmation), toast (information) |
| Hand-written modal, drawer, dropdown, tooltip, popover | `Dialog`, `Sheet`, `Drawer`, `DropdownMenu`, `Tooltip`, `Popover` |
| MUI, Ant Design, Chakra, Mantine, react-select, react-datepicker, react-toastify, react-modal | shadcn equivalents; no additional UI library is added |
| Hand-written `animate-pulse` boxes, empty-state divs, alert boxes | `Skeleton`, `Empty`, `Alert` |
| `<hr>`, `border-t` line | `Separator` |
| Status label made with a colored `span` | `Badge` |
| Writing your own sidebar/layout for an admin panel | `sidebar-07` + `dashboard-01` combination (§6) |
| Your own scroll/auto-scroll logic on a chat screen | `MessageScroller` (§K1) |
| Your own SVG/canvas drawing for flows/diagrams | React Flow + React Flow UI (§K2) |
| `contentEditable`, Quill, Draft.js, CKEditor, TinyMCE, Slate | Tiptap (§K5) |
| Google Maps embed, Mapbox, hand-written `<iframe>` map | Leaflet + react-leaflet (§K6) |
| Raw colors such as `bg-blue-500`, `text-emerald-600`, `dark:bg-zinc-900` | Semantic tokens: `bg-primary`, `text-muted-foreground`, `bg-background` (§12) |

## 2. Setup and version

### 2.1 New project

Always `shadcn@latest`. At the time of writing, the recommendation is the `base-nova` preset (Base UI primitives + Nova style):

```sh
# new project (Next.js App Router)
npx shadcn@latest init --name <app> --preset base-nova --template next
# Vite SPA
npx shadcn@latest init --name <app> --preset base-nova --template vite
# in an existing project
npx shadcn@latest init --preset base-nova
```

Templates: `next`, `vite`, `start` (TanStack Start), `react-router`, `astro`, `laravel`. For a monorepo, `--monorepo`. To choose theme, colors, and fonts, create a preset at https://ui.shadcn.com/create and pass the resulting code with `init --preset <code>`. Do not decode the preset code by hand. For setting up the Vite project, see [Creating a React + Vite Project](project-setup.md).

### 2.2 Add all components up front

When the project starts, **all components are added at once**. This removes the "this project has no Dialog, I'll write my own" excuse, and agents can see what is under `components/ui/`:

```sh
npx shadcn@latest add --all
npx shadcn@latest add dashboard-01      # if there is an admin panel; see §6 for order and merging
npx shadcn@latest add sidebar-07
```

Unused components do not increase bundle size (a file that is not imported does not enter the bundle). Component files are source code owned by the project. They may be changed, but:

- Keep changes **minimal**. If a new look is needed, first add a `variant`/`size`; do not write a separate copy of the component.
- Review the diff before updating: `npx shadcn@latest add button --dry-run` and `--diff button.tsx`. Use `--overwrite` only deliberately; it deletes local changes.
- Do not copy upstream files from GitHub by hand; always use the CLI.

### 2.3 Choosing primitives: Base UI / Radix / React Aria

Each component's documentation has three tabs (`/docs/components/base/...`, `/radix/...`, `/aria/...`). The choice is made during `init` with `--base base|radix|aria` and is written to `components.json`.

- **New project: `base` (Base UI).** The examples in this document follow Base UI.
- An existing Radix project may stay on Radix; do not mix (no two primitive sets in the same project).
- Differences: in Base a custom trigger is `render={<Button />}`, in Radix `asChild`. In Base, when `render` receives a non-button element (`<a>`), add `nativeButton={false}`. In Base, `Select`/`Combobox` take `items`. The Slider value is a scalar in Base and an array in Radix.

```tsx
// Base UI
<DialogTrigger render={<Button variant="outline" />}>Düzenle</DialogTrigger>
<Button render={<a href="/docs" />} nativeButton={false}>Dokümanlar</Button>

// Radix
<DialogTrigger asChild><Button variant="outline">Düzenle</Button></DialogTrigger>
```

### 2.4 Read the project context

Before writing code (agents included):

```sh
npx shadcn@latest info --json      # base, style, iconLibrary, aliases, tailwindVersion, installed components
npx shadcn@latest docs select calendar   # component docs + example URLs
npx shadcn@latest search @shadcn -q "sidebar"
npx shadcn@latest view @shadcn/dashboard-01
```

- The import path comes from the alias in `components.json` (`@/components/ui/...`); do not assume a fixed path.
- The icon library follows the `iconLibrary` field (`lucide-react`, `@tabler/icons-react`...). Do not import icons from a different library.
- In Next.js (`isRSC: true`), a file that uses state/events starts with `"use client"`.

## 3. Component catalog

The full list (December 2026). The Name column is used with `npx shadcn@latest add <name>`.

### 3.1 Forms and inputs

| Component | Name | When |
| --- | --- | --- |
| Field | `field` | **Skeleton of every form field**: `FieldGroup`, `Field`, `FieldLabel`, `FieldDescription`, `FieldError`, `FieldSet`, `FieldLegend` |
| Input | `input` | Single-line text, email, number, password |
| Input Group | `input-group` | Input with an icon, prefix/suffix, or a button inside (search box, prompt field) |
| Input OTP | `input-otp` | Verification code (6 digits) |
| Textarea | `textarea` | Multi-line text |
| Checkbox | `checkbox` | Standalone yes/no, multiple-choice list |
| Radio Group | `radio-group` | One of 2–7 options, options with descriptions (plan choice) |
| Switch | `switch` | On/off setting applied immediately |
| Select | `select` | Short list that needs no search |
| Combobox | `combobox` | Searchable list, multiple selection (with chips), search over remote data |
| Native Select | `native-select` | **Not used** (§9) |
| Slider | `slider` | Range/value selection (price range, volume) |
| Toggle / Toggle Group | `toggle`, `toggle-group` | Switching views (list/grid), segment with 2–7 options |
| Calendar | `calendar` | Inline calendar, part of the Date Picker |
| Date Picker | (`popover` + `calendar`) | Date, date range, date+time (§8) |
| Label | `label` | Standalone label outside a Field (`FieldLabel` is usually enough) |
| Button / Button Group | `button`, `button-group` | Action; attached button group (split button, pagination) |
| Questionnaire | `questionnaire` | Multi-step question and answer (onboarding survey, an agent asking the user questions) (§K3) |

### 3.2 Data display

| Component | Name | When |
| --- | --- | --- |
| Card | `card` | Grouped content, KPI card, settings section |
| Table | `table` | Simple static table |
| Data Table | (`table` + TanStack Table) | List with sorting, filtering, pagination, row selection (§11.1) |
| Badge | `badge` | Status, label, count |
| Avatar | `avatar` | User picture (always with `AvatarFallback`) |
| Item | `item` | List row: icon/media + title + description + action (settings list, integrations list, checkbox) |
| Chart | `chart` | Recharts wrapper; theme-aware charts (§11.2) |
| Carousel | `carousel` | Image/card scrolling |
| Aspect Ratio | `aspect-ratio` | Fixed-ratio media |
| Kbd | `kbd` | Keyboard shortcut display (`⌘K`) |
| Code Block | `code-block` | Code, terminal output, logs, diffs; line numbers and copy |
| Typography | `typography` | Heading/paragraph styles (content pages) |
| Empty | `empty` | Empty list / search result / first-use state |
| Accordion / Collapsible | `accordion`, `collapsible` | Expandable sections (FAQ, advanced settings) |

### 3.3 Navigation and layout

| Component | Name | When |
| --- | --- | --- |
| Sidebar | `sidebar` | Application side menu (ready-made admin block in §6) |
| Breadcrumb | `breadcrumb` | Page location (required in the admin header) |
| Tabs | `tabs` | Switching sections on the same page |
| Navigation Menu | `navigation-menu` | Top menu of a marketing site |
| Menubar | `menubar` | Desktop-application-style menu (editors) |
| Pagination | `pagination` | Page numbers |
| Separator | `separator` | Divider line |
| Scroll Area | `scroll-area` | Styled scroll area |
| Resizable | `resizable` | Resizable panels (list + detail, editor + preview) |
| Direction | `direction` | RTL language support (§K4) |

### 3.4 Overlays and menus

| Component | Name | When |
| --- | --- | --- |
| Dialog | `dialog` | Focused task: create/edit form |
| Alert Dialog | `alert-dialog` | Confirmation of an irreversible action (delete, cancel) |
| Sheet | `sheet` | Panel that slides in from the side: detail view, filter panel |
| Drawer | `drawer` | Panel that slides up from the bottom on mobile |
| Popover | `popover` | Small content anchored to a trigger (date picker, quick filter) |
| Hover Card | `hover-card` | Preview on hover (user card, source/citation) |
| Tooltip | `tooltip` | Short explanation (required on icon buttons) |
| Dropdown Menu | `dropdown-menu` | Action menu (row `⋯` menu, user menu) |
| Context Menu | `context-menu` | Right-click menu |
| Command | `command` | Command palette (`⌘K`), searchable list |

### 3.5 Feedback

| Component | Name | When |
| --- | --- | --- |
| Toast | `toast` | Temporary notification ("Saved") (§7.3) |
| Alert | `alert` | Persistent in-page warning/information box |
| Progress | `progress` | Determinate progress (upload %) |
| Spinner | `spinner` | Indeterminate waiting, loading inside a button |
| Skeleton | `skeleton` | Placeholder while content loads |

### 3.6 Conversation / AI building blocks

| Component | Name | When |
| --- | --- | --- |
| Message | `message` | One message row: avatar, alignment, header, footer |
| Bubble | `bubble` | Message bubble surface (text, reaction, quote) |
| Message Scroller | `message-scroller` | Chat scroll container: auto-follow, history loading, scroll-to-bottom button |
| Attachment | `attachment` | File/image attachment; uploading/error state |
| Marker | `marker` | In-conversation status row, system note, labeled divider |
| Trace | `trace` | Step rows such as thinking, tool calls, sources |

AI Elements patterns (Reasoning, Tool, Sources, Plan, ...) are built from these building blocks; see §K1.

## 4. Need → component mapping

| Need | Use |
| --- | --- |
| "Are you sure you want to delete?" | `AlertDialog` |
| Create/edit record form | On desktop `Dialog` (short form) or `Sheet` (long form); on mobile `Drawer` (§7.2) |
| Actions on a table row | `DropdownMenu` (`⋯` icon button + `Tooltip`) |
| Global search / quick switch | `CommandDialog` + `⌘K` shortcut |
| List filters | `Input` (search) + `Combobox`/`DropdownMenu` checkboxes in the toolbar; `Sheet` if there are many filters |
| Settings page | `Tabs` or sub-route + `Card` + `FieldGroup`; `Item` containing a `Switch` for on/off |
| Plan/package selection | `RadioGroup` + card-style `FieldLabel` |
| Switching list/grid view | `ToggleGroup` |
| KPI cards | `Card` + `Badge` (change %) — `SectionCards` from dashboard-01 |
| Empty list | `Empty` (icon + title + description + primary action) |
| File upload list | `Attachment` + `AttachmentGroup` |
| Tag input | `Combobox` `multiple` + `ComboboxChips` |
| User picker (remote search) | `Combobox` + debounced query |
| Copyable API key | `InputGroup` + `InputGroupInput readOnly` + copy `InputGroupButton` |
| Log/JSON display | `CodeBlock` |
| Keyboard shortcut hint | `Kbd` |
| Step-by-step wizard | `Questionnaire` (question and answer) or `Tabs`/state + `Progress` (form steps) |

## 5. Composition and style rules

These rules are the same as shadcn's own agent rules; code that violates them is fixed in review.

**Structure**

- Child items go inside their group: `SelectItem` → `SelectGroup`, `DropdownMenuItem` → `DropdownMenuGroup`, `CommandItem` → `CommandGroup`, `TabsTrigger` → `TabsList`.
- `Dialog`, `Sheet`, `Drawer`, `AlertDialog` always contain a title (`DialogTitle`...). If it should not be visible, use `className="sr-only"`.
- `Card` with its full composition: `CardHeader` / `CardTitle` / `CardDescription` / `CardContent` / `CardFooter`. Do not stuff everything into `CardContent`.
- `Avatar` always contains `AvatarFallback`.
- Do not wrap a trigger in an extra `div`; use `render` (Base) or `asChild` (Radix).
- `Button` has no `isLoading` prop; build it with `Spinner` + `disabled`.

**Style**

- `className` is for layout (width, margin, grid). Do not override a component's color/typography with `className`; use `variant`/`size`, and if none fits, add a variant to the component.
- No `space-x-*` / `space-y-*`; use `flex flex-col gap-*`.
- Use `size-*` (`size-8`) for equal width/height, not `w-8 h-8`.
- `truncate`, not the long form.
- Conditional classes with `cn()`.
- Do not give overlay components a `z-index`; they manage their own layers.
- Do not set colors manually with `dark:`; semantic tokens already work in both themes.

**Icons**

- An icon inside a button gets `data-icon="inline-start"` / `"inline-end"`; it gets no size class such as `size-4` (the component sizes it).
- Icons are passed as components (`icon={InboxIcon}`), not looked up by a string key.
- A button made of only an icon requires `aria-label` and a `Tooltip`.

```tsx
// Wrong
<div className="space-y-4">
  <button className="bg-blue-500 text-white px-3 py-2 rounded">{loading ? "..." : "Kaydet"}</button>
</div>

// Right
<div className="flex flex-col gap-4">
  <Button disabled={isPending}>
    {isPending ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
    Kaydet
  </Button>
</div>
```

## 6. Admin panel: default layout (`sidebar-07` + `dashboard-01`)

Every admin panel starts from the combination of these two blocks. Do not write your own layout.

| Block | What it gives us |
| --- | --- |
| **sidebar-07** | Sidebar that collapses to icons (`collapsible="icon"`), `TeamSwitcher` at the top (tenant/company switcher), **submenus** with `Collapsible` inside `NavMain`, `NavProjects` (short list with right-click/⋯ menu), `NavUser` at the bottom (account menu) |
| **dashboard-01** | Sidebar with the `inset` variant, `SiteHeader` (trigger + title), `SectionCards` (KPI cards), `ChartAreaInteractive` (area chart with a selectable time range), `DataTable` (drag-and-drop ordering, tabs, column hiding, pagination, row selection), `NavDocuments`, `NavSecondary` |

Result: **the skeleton and navigation come from sidebar-07, the content page from dashboard-01.**

### 6.1 Installation order

Both blocks write the same file names (`app-sidebar.tsx`, `nav-main.tsx`, `nav-user.tsx`, `app/dashboard/page.tsx`). To manage the conflict:

```sh
# 1) dashboard-01 first: brings cards, chart, data table, site header, data.json
npx shadcn@latest add dashboard-01

# 2) before writing sidebar-07, check what will change
npx shadcn@latest add sidebar-07 --dry-run
npx shadcn@latest add sidebar-07 --view components/nav-main.tsx

# 3) add sidebar-07; for conflicting files choose the sidebar-07 version
#    (app-sidebar, nav-main, nav-user). KEEP dashboard-01's page.tsx.
npx shadcn@latest add sidebar-07
```

Files after the merge:

```
components/
  app-sidebar.tsx            # based on sidebar-07; dashboard-01's NavSecondary is added
  team-switcher.tsx          # sidebar-07
  nav-main.tsx               # sidebar-07: collapsible submenus
  nav-projects.tsx           # sidebar-07 (delete if not needed)
  nav-secondary.tsx          # dashboard-01: Settings / Help / Search at the bottom
  nav-user.tsx               # sidebar-07
  site-header.tsx            # dashboard-01 + Breadcrumb added
  section-cards.tsx          # dashboard-01
  chart-area-interactive.tsx # dashboard-01
  data-table.tsx             # dashboard-01 (template for list pages)
  nav-documents.tsx          # dashboard-01 (delete if not needed)
app/(admin)/
  layout.tsx                 # SidebarProvider + AppSidebar + SidebarInset + SiteHeader
  dashboard/page.tsx         # SectionCards + Chart + DataTable
```

### 6.2 Layout

The sidebar and header live **in the layout**, not in the page; this way every admin page uses the same skeleton.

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

### 6.3 App sidebar (merged)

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

// The menu is defined in one place; role-based hiding is filtered here.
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

Rules:

- In a single-tenant application, use a `SidebarMenuButton` with a logo + application name instead of `TeamSwitcher`.
- Do not hard-code the active menu with `isActive: true`; compute it with `usePathname()` (Next) / `useLocation()` (React Router), and the group whose submenu is active becomes `defaultOpen`. For the route tree and layout routes, see [Routing](routing.md).
- In collapsed (icon) mode, items with submenus show a tooltip; give every `SidebarMenuButton` `tooltip={item.title}`.
- The sidebar state (open/closed) is kept in a cookie by `SidebarProvider`; do not write your own state. The `⌘B` / `Ctrl+B` shortcut comes built in.

### 6.4 Site header (with breadcrumb)

dashboard-01's `SiteHeader` shows a fixed title; sidebar-07's breadcrumb is moved here:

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

(The breadcrumb array is generated from the route definition; it is not written by hand on every page.)

### 6.5 Dashboard page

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

- `data.json` is demo data only; delete it when the first real API is connected.
- `SectionCards` is 4 KPI cards; each card keeps the structure `CardDescription` (label) + `CardTitle` (value) + `Badge` (change) inside `CardAction` + `CardFooter` (description).
- List pages (`/orders`, `/users`) use `data-table.tsx` as their template; see §11.1.

## 7. Overlay, menu, and feedback examples

### 7.1 Delete confirmation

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

### 7.2 Responsive form panel (Dialog on desktop, Drawer on mobile)

Which panel opens:

```mermaid
flowchart TD
    A["Create/edit record"] --> B{"Desktop?<br/>(min-width: 768px)"}
    B -->|"No"| DR["Drawer"]
    B -->|"Yes"| C{"Kind of form"}
    C -->|"Short form"| DI["Dialog"]
    C -->|"Long form (10+ fields) or detail view"| SH["Sheet side=right"]
    C -->|"Full-page editing"| RT["Separate route"]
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

Long forms (10+ fields) and detail views open in a `Sheet side="right"`; full-page editing is a separate route.

### 7.3 Toast

In Base UI projects, use shadcn's `toast` component (`toast.add`). Older Radix-based projects keep `sonner` (`toast()`). A project has a single toast system; `Toaster` is placed once in the root layout.

```tsx
// app/layout.tsx
import { Toaster } from "@/components/ui/toast"
// <body>{children}<Toaster /></body>

// usage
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

Rule: a toast is only for temporary information. An error the user must fix is shown next to the field (`FieldError`) or on the page (`Alert variant="destructive"`); it must not disappear in a toast.

### 7.4 Row action menu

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

An `AlertDialog` opened from a menu is not written inside the menu; it is opened outside the menu through state (otherwise the dialog closes when the menu closes).

### 7.5 Command palette (`⌘K`)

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

Trigger in the header: `Button variant="outline"` + "Ara..." (Search...) + `<Kbd>⌘K</Kbd>`.

### 7.6 Empty, loading, and error states

Every list/page handles the three states separately:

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

`isLoading` and `error` come from the data layer; see [TanStack Query, API Access, and Cache Keys](server-state-tanstack-query.md). For render errors and application-level error handling, see [Error Handling](error-handling.md).

## 8. Date and time

**Date/time input is always done with the shadcn Calendar.** The browser's or operating system's (macOS, iOS, Android) own picker is not used: it looks different on every platform, does not match the theme, and its Turkish format depends on the browser.

Common rules:

- Formatting with `date-fns`; for Turkish, `import { tr } from "date-fns/locale"`, and pass `locale={tr}` and `weekStartsOn={1}` (Monday) to `Calendar`.
- Display format: `format(date, "d MMMM yyyy", { locale: tr })` → "4 Aralık 2026"; short: `"dd.MM.yyyy"`; date+time: `"dd.MM.yyyy HH:mm"`.
- Send **ISO 8601 UTC** to the API (`date.toISOString()`); for date-only fields (birthday) use `format(date, "yyyy-MM-dd")` — no `Date` → UTC conversion, so the date does not shift across time zones.
- Times are displayed in the user's time zone; `timeZone` is determined on the client (`useEffect`) so there is no hydration mismatch with the server render.
- Past/future limits with `disabled`: `disabled={{ before: new Date() }}`.
- For distant years such as a date of birth, `captionLayout="dropdown"` (month/year picker) + `startMonth` / `endMonth`.

### 8.1 Single date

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

### 8.2 Date range (report filter)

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

In reports, preset ranges ("Son 7 gün", "Bu ay", "Geçen ay" — last 7 days, this month, last month) are added inside the Popover next to the calendar as a list of `Button variant="ghost"`; in the dashboard chart, `ToggleGroup` (desktop) + `Select` (mobile) are used (the `ChartAreaInteractive` example in dashboard-01).

### 8.3 Date + time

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

`type="time"` remains only for typing the time with the keyboard; the browser's time drop-down picker is hidden with CSS (this is shadcn's own "Date and Time Picker" example).

### 8.4 Appointment / slot time

If times are chosen at fixed intervals (15 min, 30 min), use a selection instead of free input:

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

If a calendar with a list of taken/free slots next to it is needed: `Calendar` (inline) + `ToggleGroup` slot buttons inside a `ScrollArea`.

## 9. Select, Combobox, and multiple selection

| Situation | Component |
| --- | --- |
| 2–7 options, all visible | `RadioGroup` or `ToggleGroup` |
| Short list that needs no search (≤ ~15) | `Select` |
| Long, searchable list (country, city, category) | `Combobox` |
| Server-side search (user, customer, product) | `Combobox` + debounced fetch |
| Multiple selection, tags | `Combobox multiple` + `ComboboxChips` |
| Multiple options in a filter menu | `DropdownMenuCheckboxItem` or `Combobox multiple` |
| Changing status (the "Aktif ▾" in a row) | `DropdownMenuRadioGroup` |

`NativeSelect` and `<select>` are not used: they show the browser's (on macOS, the system menu's) drop-down list and do not match the theme. (The only exception: a very long, plain mobile form for performance reasons, with the justification written in this document.)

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

### 9.2 Combobox (searchable)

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

For a list of objects, pass `itemToStringValue={(c) => c.name}`; the form stores the `id`, the screen shows the name.

### 9.3 Multiple selection (tags)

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

## 10. Forms

- Layout is **always** `FieldGroup` + `Field`. Do not write `div` + `Label` + `space-y`.
- A related checkbox/radio group uses `FieldSet` + `FieldLegend`.
- Validation: `data-invalid` on the `Field`, `aria-invalid` on the control, message in `FieldError`. Disabled: `data-disabled` on the `Field`, `disabled` on the control.
- Form library: **React Hook Form + Zod** (default). A project that uses TanStack Form follows shadcn's TanStack Form guide; the two are not mixed in the same project.
- The schema is shared by client and server (`lib/schemas/<resource>.ts`); field errors returned by the server (`422`, see the [REST API Design Guide](../../api/rest/rest-api-design.md)) are written to the matching field with `form.setError(field, { message })`. For which layer each kind of validation belongs to, see [Feature Package Architecture](feature-architecture.md).
- While submitting, the submit button is `disabled` + `Spinner`.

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

**Button/icon inside an input:** `InputGroup` + `InputGroupInput` (no plain `Input` inside).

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

**Option set (2–7):** `ToggleGroup`; do not generate buttons in a loop and keep an "active" state by hand.

## 11. Tables and charts

### 11.1 Data Table

- Simple, non-interactive table: `Table`.
- Every list that needs sorting/filtering/pagination/selection: **TanStack Table + `Table`**. The starting template is dashboard-01's `data-table.tsx`; a new list page is written by copying it and changing the columns.
- Follow shadcn's Data Table guide for the installed version of TanStack Table (the v9 API differs from v8: `useTable` + `tableFeatures`). Check the version with `npm ls @tanstack/react-table` before copying code.
- File layout: `columns.tsx` (column definitions, `"use client"`), `data-table.tsx` (generic table), `page.tsx` (fetches the data).
- Server-side pagination/sorting/filtering: the table state is written to the URL query (`?page=2&sort=-createdAt&status=pending`); the API contract follows the pagination rules in the [REST API Design Guide](../../api/rest/rest-api-design.md). Fetching 1000+ rows to the client and paginating on the client is forbidden. For list state in the URL, see [URL Search Parameters for List State](url-search-params.md).
- Ready-made pieces: sorting `DropdownMenu` in the column header, column hiding with `DropdownMenuCheckboxItem`, page size `Select`, page navigation `Button` group, row selection `Checkbox`, row actions §7.4. For row action and filter rules, see [Table Actions and Filters](table-actions-and-filters.md).
- Bulk actions: when rows are selected, a "3 seçili · Sil · Dışa aktar" ("3 selected · Delete · Export") bar above the table (`ButtonGroup`).
- Loading: as many `Skeleton` rows as the row count; empty: `Empty` in the table body.

### 11.2 Charts

Use `Chart` (the Recharts wrapper); colors come from theme variables through `ChartConfig`, never hex values.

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

- Always give `ChartContainer` a height (`min-h-*` / `h-*`).
- For tooltips/legends, use `ChartTooltipContent` / `ChartLegendContent`, not Recharts' own components.
- Numbers with `Intl.NumberFormat("tr-TR")`; currency `{ style: "currency", currency: "TRY" }`.

## 12. Theme, dark mode, accessibility

- Colors only through CSS variables/semantic classes: `background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `chart-1..5`, `sidebar-*`. If a brand color is needed, change the variables in `tailwindCssFile` (`globals.css`); do not create a new CSS file.
- If a new semantic color such as success/warning is needed, define a `--success` / `--warning` variable and bind it to a class with `@theme inline`; do not write raw colors in components.
- Dark mode: in Next.js `next-themes` (`ThemeProvider attribute="class"`), in Vite the `ThemeProvider` from the shadcn documentation. `ModeToggle` in the header (`DropdownMenu`: Light/Dark/System).
- Accessibility: `aria-label` on icon buttons; overlay titles; `FieldLabel htmlFor` on form fields; keyboard navigation must not break (shadcn primitives provide it; wrapping `div`s must not break it).
- Language: if the UI text is Turkish, `<html lang="tr">`. For upper/lower case conversion, `toLocaleUpperCase("tr-TR")` (the I/İ problem). For a multilingual UI, see [Internationalization](internationalization.md).

## 13. Agent and review checklist

For every UI task given to an agent and every PR:

- [ ] `npx shadcn@latest info` was read; base (`render`/`asChild`), icon library, and aliases are correct.
- [ ] For every newly written component, §3 and `npx shadcn@latest search` were checked first; nothing that has a shadcn equivalent was written by hand.
- [ ] No native `date`/`time`/`select` input, no `alert/confirm`, no additional UI library.
- [ ] Forms use `FieldGroup` + `Field`; validation with `data-invalid` + `aria-invalid` + `FieldError`.
- [ ] Overlays have titles; icon buttons have `aria-label` + `Tooltip`.
- [ ] No raw colors, `space-y-*`, `w-N h-N`, `dark:` colors, or size classes on icons.
- [ ] List screens have loading (`Skeleton`), error (`Alert`), and empty (`Empty`) states.
- [ ] The admin panel uses the sidebar-07 + dashboard-01 skeleton; the menu comes from a single data array.
- [ ] If any `components/ui/*` file was changed, the reason is written in the PR description.

---

## Catalog: designs to apply when needed

### K1. AI / chat interface

shadcn's AI Elements is not a separate package; it is a set of patterns built from the base components (`message`, `bubble`, `message-scroller`, `trace`, `code-block`, `attachment`, `marker`, `input-group`). The code is copied into the project. Each pattern's page is under https://ui.shadcn.com/docs/ai-elements, and its `.md` version can be given to an agent ("Add the Reasoning pattern from https://ui.shadcn.com/docs/ai-elements/base/reasoning.md to my chat").

#### K1.1 Installation

```sh
npx shadcn@latest add message bubble message-scroller input-group attachment \
  trace code-block marker item hover-card progress dropdown-menu badge tooltip
npm install ai @ai-sdk/react            # AI SDK (useChat, streamText)
npm install streamdown                  # to render the streaming markdown answer
npm install -D @shadcn/helpers          # fake conversation without a model (demo/test)
```

Reference application: https://github.com/shadcn-ui/chatbot-template. A new chat screen can be started from it.

#### K1.2 Pattern → component

| Need | AI Elements pattern | Building blocks |
| --- | --- | --- |
| Conversation flow, auto-scroll | Chat | `MessageScrollerProvider` / `MessageScroller` / `MessageScrollerItem` / `MessageScrollerButton` |
| User/assistant message, copy/regenerate | Message | `Message` (`align="end"` for the user) + `Bubble` + icon buttons inside `MessageFooter` |
| Message input area, attachment, send | Prompt Input | `InputGroup` + `InputGroupTextarea` + `InputGroupAddon align="block-end"` + `Attachment` |
| Model / effort selection | Model Selector | `DropdownMenu` + `DropdownMenuRadioGroup` (in the bottom bar of the prompt area) |
| Suggested prompts | Suggestion | Horizontally scrolling row of `Button variant="outline" size="sm"` |
| Thinking ("Thinking…" / "Thought") | Reasoning | `TraceCollapsible` + `TraceLine status="running"` |
| Tool call and its output | Tool | `Trace` + `CodeBlock` |
| Tool approval (human-in-the-loop) | Confirmation | `Item variant="outline"` + Approve/Reject `Button` |
| Sources ("12 sources used") | Sources | Link `TraceLine`s inside a `TraceCollapsible` |
| Inline citation | Inline Citation | `HoverCard` + `Badge`/small `Button` |
| Plan, to-dos, steps | Plan / Queue / Task / Chain of Thought | `Trace` + `TraceDescription` ("2/5 done") |
| Subagent work | Subagent | `Trace` + `Badge` + `CodeBlock` |
| Restore point | Checkpoint | `Marker variant="separator"` + "Restore" `Button` |
| Context window usage | Context | `HoverCard` + `Progress` |
| System note / status row | — | `Marker` (`role="status"`) |
| Agent asking the user multi-step questions | — | `Questionnaire` (§K3) |
| File tree, terminal, test results, stack trace | File Tree / Terminal / Test Results / Stack Trace | `Collapsible`, `CodeBlock`, `Trace` |

#### K1.3 Example chat page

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

Server side (Next.js route):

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

#### K1.4 Chat rules

- Scrolling, "scroll to bottom", and history loading are left to `MessageScroller`; do not write scrolling by hand with `scrollIntoView` / `useEffect`. The user message is the `scrollAnchor` (a new turn aligns to the top of the screen).
- If the assistant's answer is markdown, render it with `Streamdown`; no `dangerouslySetInnerHTML`.
- State comes from `useChat`'s `status` field: while `submitted`/`streaming`, the send button becomes "Durdur" (Stop); on error, `Alert` + "Tekrar dene" (Try again).
- For operations that need tool approval (`needsApproval`), use the `Confirmation` pattern; answer with `addToolApprovalResponse({ id, approved })`. Tools that move money, delete, or send externally never run without approval.
- Attachment upload: `Attachment state="uploading" | "error" | "done"`; files are sent with `sendMessage({ text, files })`; size/type limits on both client and server.
- Long output inside a message (`CodeBlock`) is limited with `max-h-*`.
- Demos, Storybook, and UI tests do not connect to a real model: use a scripted conversation with `createChat().user(...).assistant(...)` from `@shadcn/helpers/ai-sdk` + `chat.transport()`.

### K2. Flow / diagram editor (React Flow)

For node-edge interfaces such as a workflow editor, automation chain, DB schema, org chart, or state machine visualization, use **React Flow** (`@xyflow/react`, v13) + **React Flow UI** (components distributed as a shadcn registry). Do not write your own SVG/canvas drawing or use another diagram library.

#### K2.1 Installation

```sh
npm install @xyflow/react
npx shadcn@latest add https://ui.reactflow.dev/base-node
npx shadcn@latest add https://ui.reactflow.dev/labeled-handle
npx shadcn@latest add https://ui.reactflow.dev/button-edge
npx shadcn@latest add https://ui.reactflow.dev/zoom-slider
npx shadcn@latest add https://ui.reactflow.dev/node-status-indicator
# when needed: database-schema-node, labeled-group-node, placeholder-node, node-tooltip,
# node-appendix, base-handle, button-handle, data-edge, animated-svg-edge, node-search, zoom-select, devtools
```

Styles (Tailwind 4) — in `globals.css`, between the Tailwind layers:

```css
@layer theme, base, xyflow, components, utilities;
@import "tailwindcss";
@import "tw-animate-css";
@import "@xyflow/react/style.css";
```

| React Flow UI component | Use |
| --- | --- |
| `base-node` | Skeleton of every custom node: `BaseNode`, `BaseNodeHeader`, `BaseNodeHeaderTitle`, `BaseNodeContent`, `BaseNodeFooter` |
| `node-status-indicator` | Node running/success/error state (workflow execution) |
| `labeled-handle` | Labeled input/output port |
| `button-handle` | Adding a new node with "+" on a port |
| `database-schema-node` | Table + column rows (ER diagram) |
| `labeled-group-node` | Node group / sub-flow |
| `placeholder-node` | "Add step" placeholder |
| `button-edge`, `data-edge`, `animated-svg-edge` | Edge with a button in the middle / showing data / animated |
| `zoom-slider`, `zoom-select`, `node-search` | Controls |
| `devtools` | Inspecting nodes/changes during development (off in prod) |

#### K2.2 Example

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

// Outside the component: a new object on every render makes React Flow warn and remounts the nodes.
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

#### K2.3 Flow rules

- The `<ReactFlow>` container must have a defined height (otherwise nothing is visible).
- `nodeTypes` / `edgeTypes` are defined outside the component.
- Interactive elements inside a node such as buttons, inputs, and selects get the `nodrag` class (scroll areas get `nowheel`).
- Forms inside nodes are also written with shadcn components (`Select`, `Input`, `Switch`); detailed node settings are edited in a `Sheet` that opens from the right.
- For a small editor, `useNodesState`/`useEdgesState`; for an editor with node adding, undo/redo, and execution state, a **Zustand** store. If automatic layout is needed, ELK (`elkjs`) or dagre.
- The saved format is the `{ nodes, edges, viewport }` JSON (`toObject()`); the server validates it against its own schema and does not blindly trust node types sent by the client.
- The node palette (drag-and-drop list) is built in the sidebar with `SidebarGroup` + `Item`.

### K3. Multi-step question and answer (`Questionnaire`)

For "one question, then the next" flows such as an onboarding survey, an agent's clarifying questions, or a short quiz. Order, the active question, answer state, validation, progress, and next/previous are managed by `Questionnaire`; do not write step state by hand.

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

For free-text answers, `QuestionnaireInput` always gets an `aria-label` (a placeholder is not a label). For long forms validated field by field, use the form structure in §10, not Questionnaire.

### K4. RTL language support

If an Arabic/Hebrew interface is needed, the project is set up with `init --rtl` (in an existing project, `npx shadcn@latest migrate rtl`), with `<html dir="rtl">` at the root + `DirectionProvider direction="rtl"`. In components, use logical classes (`ms-*`, `me-*`, `start-*`, `end-*`) instead of `ml-*`/`mr-*`/`left-*`.

### K5. Rich text editor (Tiptap)

When formatted content such as a blog post, product description, email template, help article, or note is needed, use **Tiptap** (v3, ProseMirror-based, headless). If plain text is enough, `Textarea`; if code editing is needed, Monaco/CodeMirror is a separate decision, not this editor.

#### K5.1 Installation

```sh
npm install @tiptap/react @tiptap/pm @tiptap/starter-kit @tiptap/extensions
# when needed: @tiptap/extension-image @tiptap/extension-table @tiptap/extension-text-align @tiptap/extension-mention
```

Tiptap is headless; the toolbar is written with shadcn components: format buttons `Toggle`/`ToggleGroup`, heading level `Select` or `DropdownMenu`, link `Popover` + `InputGroup`, image insertion `Dialog`, slash commands `Command`. Code taken from Tiptap's ready-made UI templates (`simple-editor`) is also converted to these components; no second button/menu style enters the project.

#### K5.2 Example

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
    immediatelyRender: false, // prevents the Next.js SSR hydration error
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

Inside a form, it is bound to a `Field` with `Controller` (§10); in the error state, the container's `aria-invalid`/`data-invalid` styling must look the same as `Input`.

#### K5.3 Editor rules

- **Storage format is JSON** (`editor.getJSON()`). HTML is generated only for output/email. When displaying, use a read-only `EditorContent` (`editable: false`) with the same extensions, or `generateHTML` + **sanitize** on the server (DOMPurify / `sanitize-html` on the server); user-entered HTML is never printed raw with `dangerouslySetInnerHTML`.
- Add only the extensions you need; the schema (allowed nodes/marks) is also validated on the server.
- Images are not embedded in the editor as base64; they are first uploaded to storage (progress with `Attachment`), and the URL goes into the editor.
- Use `@tailwindcss/typography` (`prose`) for text typography; colors still come from theme tokens.
- Drop-down lists such as mentions and slash commands are built with `Command`/`Popover`.
- If real-time collaborative editing is needed, Tiptap Collaboration (Y.js) is written up as a separate decision.

### K6. Map (Leaflet)

For needs such as showing a location, a store/branch map, picking an address, or tracking a field team, use **Leaflet** + **react-leaflet**. The Google Maps / Mapbox SDK is chosen only if there is a written requirement Leaflet cannot meet (vector 3D, Street View).

#### K6.1 Installation

```sh
npm install leaflet react-leaflet
npm install -D @types/leaflet
```

- Import `leaflet/dist/leaflet.css` once in the global CSS.
- Leaflet accesses `window`; in Next.js, the map component is loaded with `dynamic(() => import("./map"), { ssr: false })`, and a `Skeleton` is shown in its place.
- The default marker icon breaks in the bundler; define the icon explicitly (below) or build a shadcn-style marker with `L.divIcon`.
- Leaflet panes use a high `z-index` (400–1000) and can appear above shadcn `Dialog`/`Sheet`/`Popover`. Give the map container the **`isolate`** class so the z-index stays inside the map.

#### K6.2 Example

```tsx
// components/store-map.tsx  ("use client"; in Next.js imported with dynamic + ssr:false)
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
// in the page (Next.js)
import dynamic from "next/dynamic"
import { Skeleton } from "@/components/ui/skeleton"

const StoreMap = dynamic(() => import("@/components/store-map").then((m) => m.StoreMap), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full rounded-xl" />,
})
```

#### K6.3 Map rules

- **Tile provider:** `tile.openstreetmap.org` is only for development and low traffic (OSM tile usage policy). In production with traffic, use a keyed provider (MapTiler, Stadia, Thunderforest) or your own tile server; the key comes from env. Attribution always stays visible.
- In dark mode, use a dark tile set (the provider's dark style); do not invert the map with a CSS filter.
- Controls on top of the map (filters, layer selection, "go to my location") are shadcn `Button`/`ToggleGroup`/`Select` positioned over the map, not Leaflet controls.
- With many markers (hundreds or more), use clustering (`react-leaflet-cluster`) and server queries based on the visible area (bbox); do not fetch all points at once.
- Address search (geocoding) is done with `Combobox` + a debounced server proxy; services such as Nominatim are not called directly from the client without limits (usage policy, key confidentiality).
- Coordinates are kept in `[lat, lng]` order; note that GeoJSON uses `[lng, lat]` when converting.

---

## Resources

| What | Address |
| --- | --- |
| Component list | https://ui.shadcn.com/docs/components |
| Blocks (sidebar-07, dashboard-01) | https://ui.shadcn.com/blocks |
| Preset builder | https://ui.shadcn.com/create |
| CLI | https://ui.shadcn.com/docs/cli |
| AI Elements | https://ui.shadcn.com/docs/ai-elements |
| AI SDK helpers | https://ui.shadcn.com/docs/helpers/ai-sdk |
| Forms (React Hook Form) | https://ui.shadcn.com/docs/forms/react-hook-form |
| Community registries | https://ui.shadcn.com/docs/directory |
| Single file for LLMs | https://ui.shadcn.com/llms.txt |
| React Flow UI | https://reactflow.dev/ui |
| Chatbot template | https://github.com/shadcn-ui/chatbot-template |
| Tiptap | https://tiptap.dev/docs/editor/getting-started/install/react |
| react-leaflet | https://react-leaflet.js.org |
| OSM tile usage policy | https://operations.osmfoundation.org/policies/tiles/ |

## Related documents

- [Creating a React + Vite Project](project-setup.md)
- [Routing](routing.md)
- [TanStack Query, API Access, and Cache Keys](server-state-tanstack-query.md)
- [Error Handling](error-handling.md)
- [Feature Package Architecture](feature-architecture.md)
- [URL Search Parameters for List State](url-search-params.md)
- [Table Actions and Filters](table-actions-and-filters.md)
- [Internationalization](internationalization.md)
