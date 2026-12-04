# Creating a React + Vite Project

🇬🇧 English | [🇹🇷 Türkçe](project-setup.tr.md)

This document defines how a new React project is created with React, Vite, TypeScript, and pnpm.

## Prerequisites

- Node.js `20.19+` or `22.12+`
- pnpm installed and available in the terminal

Verify the installed tools:

```bash
node --version
pnpm --version
```

Pin the Node.js version the team uses (for example with `.nvmrc` or the `engines` field in `package.json`) so every developer and CI runner works with the same runtime.

## 1. Create the project directory

```bash
mkdir my-app
cd my-app
```

## 2. Scaffold React with TypeScript

Run the official Vite project generator in the current directory:

```bash
pnpm create vite@latest . --template react-ts --no-interactive
```

The options mean:

- `vite@latest` uses the latest published Vite project generator.
- `.` creates the project in the current directory.
- `--template react-ts` selects React with TypeScript.
- `--no-interactive` makes the command reproducible without prompts.

## 3. Install dependencies

```bash
pnpm install
```

This creates `pnpm-lock.yaml`. Commit this file so every environment resolves the same dependency versions.

## 4. Start the development server

```bash
pnpm dev
```

Vite prints the local development URL in the terminal. It is usually `http://localhost:5173`.

## 5. Verify the project

Run the linter:

```bash
pnpm lint
```

Create a production build:

```bash
pnpm build
```

Preview the production build locally:

```bash
pnpm preview
```

## Generated project structure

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

## Versions

The Vite template installs these main packages, each with a version range in `package.json`:

- React
- React DOM
- TypeScript
- Vite
- `@vitejs/plugin-react`

Do not rely on the ranges in `package.json` for reproducibility. The lockfile contains the exact installed versions; use it as the source of truth for reproducible installations, and install with `pnpm install --frozen-lockfile` in CI.

## References

- [Vite: Getting Started](https://vite.dev/guide/)
- [React: Using TypeScript](https://react.dev/learn/typescript)
- [pnpm documentation](https://pnpm.io/)
