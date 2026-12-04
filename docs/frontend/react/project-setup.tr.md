# React + Vite Projesi Oluşturma

[🇬🇧 English](project-setup.md) | 🇹🇷 Türkçe

Bu doküman, yeni bir React projesinin React, Vite, TypeScript ve pnpm ile nasıl oluşturulacağını tanımlar.

## Ön koşullar

- Node.js `20.19+` veya `22.12+`
- pnpm kurulu ve terminalden erişilebilir olmalı

Kurulu araçları doğrulayın:

```bash
node --version
pnpm --version
```

Ekibin kullandığı Node.js versiyonu sabitlenir (örneğin `.nvmrc` dosyası veya `package.json` içindeki `engines` alanı ile). Böylece her geliştirici ve her CI runner'ı aynı runtime ile çalışır.

## 1. Proje klasörünü oluşturun

```bash
mkdir my-app
cd my-app
```

## 2. React ve TypeScript iskeletini oluşturun

Resmi Vite proje oluşturucusunu mevcut klasörde çalıştırın:

```bash
pnpm create vite@latest . --template react-ts --no-interactive
```

Seçeneklerin anlamı:

- `vite@latest`, yayımlanmış en güncel Vite proje oluşturucusunu kullanır.
- `.`, projeyi mevcut klasörde oluşturur.
- `--template react-ts`, React ve TypeScript şablonunu seçer.
- `--no-interactive`, komutu soru sormadan ve tekrarlanabilir şekilde çalıştırır.

## 3. Dependency'leri kurun

```bash
pnpm install
```

Bu komut `pnpm-lock.yaml` dosyasını oluşturur. Bu dosya commit'lenir; böylece her environment aynı dependency versiyonlarını çözer.

## 4. Geliştirme sunucusunu başlatın

```bash
pnpm dev
```

Vite, lokal geliştirme adresini terminale yazar. Bu adres genellikle `http://localhost:5173` olur.

## 5. Projeyi doğrulayın

Linter'ı çalıştırın:

```bash
pnpm lint
```

Production build'i oluşturun:

```bash
pnpm build
```

Production build'ini lokalde önizleyin:

```bash
pnpm preview
```

## Oluşturulan proje yapısı

```text
.
├── docs/
├── public/
├── src/
│   ├── App.css
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── pnpm-lock.yaml
├── tsconfig.app.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

## Versiyonlar

Vite şablonu şu ana paketleri kurar; her biri `package.json` içinde bir versiyon aralığıyla tanımlanır:

- React
- React DOM
- TypeScript
- Vite
- `@vitejs/plugin-react`

Tekrarlanabilirlik için `package.json` içindeki aralıklara güvenilmez. Kurulan versiyonların tam hali lockfile'dadır; tekrarlanabilir kurulumlar için tek doğru kaynak lockfile'dır. CI'da kurulum `pnpm install --frozen-lockfile` ile yapılır.

## Kaynaklar

- [Vite: Getting Started](https://vite.dev/guide/)
- [React: Using TypeScript](https://react.dev/learn/typescript)
- [pnpm documentation](https://pnpm.io/)
