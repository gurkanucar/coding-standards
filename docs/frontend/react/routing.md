# Routing

🇬🇧 English | [🇹🇷 Türkçe](routing.tr.md)

Projects use React Router and its data-router API (`createBrowserRouter` + `RouterProvider`). This document defines how the route tree is organized, how layout routes share an application shell, and the checklist for adding a page.

## Installation

```bash
pnpm add react-router@latest
```

Pin the installed version through the lockfile; do not rely on a floating range in CI.

## Route structure

Create the router outside the React tree, in a dedicated module such as `src/router/router.tsx`, as recommended by React Router. Mount `RouterProvider` in `src/main.tsx`. Creating the router at module scope keeps it stable across renders and lets tests import the same `routes` array.

Organize the tree into three kinds of routes:

```text
/
├── /                 Standalone public page (e.g. landing page)
├── auth layout       Standalone routes sharing an auth layout
│   ├── /login
│   └── /register
├── app layout        Application shell (navigation, header, footer)
│   ├── /dashboard
│   └── /settings
└── *                 Standalone not-found page
```

- **Standalone pages** (a landing page, a marketing page) own their route and stay separate from the application shell.
- **Auth routes** (sign-in, registration, one-time-code verification) are standalone routes that share a dedicated layout such as `AuthPageLayout`. Their cards are centered independently of the document flow, with no application navbar or footer; only global controls such as language and color mode remain in the top corner.
- **Application routes** are children of a shared layout route (for example `App.tsx`). The layout renders `<Outlet />` for the active child route while navigation, header, and footer remain mounted.

Every route subtree has a dedicated recovery screen through `errorElement`, so a route failure does not blank the whole application. See [Error Handling](error-handling.md).

Every page module is loaded on demand with React `lazy`. A route-level `Suspense` boundary renders a centered spinner while its chunk loads. See [Route Lazy Loading](route-lazy-loading.md) for the implementation and extension checklist.

## Not-found route

Unknown URLs render a standalone not-found page (for example an Ant Design `Result` with status `404`) with a router-powered home action. The catch-all `*` route sits outside the application layout, so a missing page never mounts the sidebar, header, or footer.

## Navigation

Use `Link` for normal links and `useNavigate` for navigation initiated by component behavior (after a form submit, after a dialog confirmation). Do not use plain `<a href>` for internal routes: it reloads the document and discards client state.

Tests use `createMemoryRouter` with the exported `routes` array, which keeps routing deterministic without changing the browser URL.

## Adding a page

1. Create the page under `src/pages` (or the owning feature's `pages` folder).
2. Declare a top-level lazy import and add the page to the exported `routes` array, under the correct layout route.
3. Add its label and title to every locale file. See [Internationalization](internationalization.md).
4. Add a matching navigation item in the layout component when the page is user-facing.
5. Add a route-level test.

## Production server

In production, the web server must rewrite unknown application paths such as `/settings` to `index.html`; otherwise refreshing a nested route returns a server 404. See [Docker and Nginx Deployment](docker-nginx-deployment.md).

## References

- [React Router: Data mode installation](https://reactrouter.com/start/data/installation)
- [React Router: RouterProvider](https://reactrouter.com/api/data-routers/RouterProvider)
- [React: lazy](https://react.dev/reference/react/lazy)
- [React: Suspense](https://react.dev/reference/react/Suspense)
