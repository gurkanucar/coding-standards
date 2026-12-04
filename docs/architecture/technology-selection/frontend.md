# Frontend Framework and State

🇬🇧 English | [🇹🇷 Türkçe](frontend.tr.md)

This document covers which web frontend framework to use and how to manage state in it. Panels and applications (admin panels, dashboards, internal tools, logged-in SaaS screens) are built as a single-page application with **React + Vite**. Public sites that need SEO or server-side rendering (landing pages, marketing sites, blogs, public catalogs) are built with **Next.js**. State is split into two kinds: **TanStack Query** for server state and **Zustand** for client state. Redux is not used. Vue and Angular are not part of the default stack.

## Summary by scale

| Scale | Choice | Why |
| --- | --- | --- |
| Small | React + Vite SPA; TanStack Query + Zustand | Static build, served by nginx, no Node server to run |
| Medium | React + Vite for the app; Next.js only for the public, SEO-facing site | Each part gets the rendering model it actually needs |
| Large | Same split; several React + Vite apps or features owned by different teams | The stack does not change with scale; structure and ownership do |

## Default choice and why

- **React + Vite for anything behind a login.** Search engines do not index panels, so SSR adds a server and complexity without benefit. A Vite build produces static files that any web server or CDN can serve, and the backend stays a plain API. See [React standards](../../frontend/react/README.md) and [Docker and nginx deployment](../../frontend/react/docker-nginx-deployment.md).
- **Next.js when the page must be found and rendered fast for first-time visitors.** SSR, static generation and per-page metadata give crawlers and social previews real HTML. The cost is a Node runtime to operate (or a hosting platform that provides one).
- **TanStack Query for server state.** Data that lives on the server (lists, details, the current user) needs caching, refetching, invalidation, retries and loading/error states. TanStack Query solves these once; copying server data into a global store recreates them by hand. See [Server state with TanStack Query](../../frontend/react/server-state-tanstack-query.md).
- **Zustand for client state.** What is left after server state is small: UI preferences, a sidebar toggle, a multi-step form draft, the auth session. Zustand handles this with a few lines and no boilerplate. See [Client state with Zustand](../../frontend/react/client-state-zustand.md).
- **No Redux.** With server state in TanStack Query, the remaining client state does not justify Redux's actions, reducers and store setup.
- **One stack for the whole team.** React knowledge carries across the SPA and the Next.js site; developers can move between them.

## Options

### React + Vite (SPA)

- **Choose when:** the app is used after login, interaction matters more than first paint, or SEO is irrelevant.
- **Signals:** admin panel, dashboard, back-office tool, internal app, SaaS product screens, a PWA (see [Mobile](mobile.md)).
- **Trade-offs:** the first load downloads JavaScript before content appears; no SEO for dynamic content. Route-level lazy loading keeps the bundle in check.
- **Cost to run:** static files only. An nginx container or a CDN; no extra server process.

### Next.js

- **Choose when:** pages are public, must be indexed by search engines, need link previews, or must render fast on first visit.
- **Signals:** landing page, marketing site, blog, documentation portal, public product catalog, content with shareable URLs.
- **Trade-offs:** more concepts (server and client components, caching layers, rendering modes); a server runtime to operate; tighter coupling between frontend and hosting decisions.
- **Cost to run:** a Node process (container) or a managed platform. Static export is possible for purely static sites and removes the server.

### TanStack Query (server state)

- **Choose when:** always, for any data fetched from an API.
- **Trade-offs:** the team must learn query keys and invalidation; in return, cache and loading logic disappears from components.

### Zustand (client state)

- **Choose when:** state is shared across components and does not come from the server.
- **Trade-offs:** minimal structure; stores must be kept small and split by concern so they do not turn into one global bag.

### Vue or Angular (not default)

- **Choose when:** only if a team or client has already standardized on one of them and the project must fit that environment.
- **Trade-offs:** the standards, components and experience in this repository are React-based and do not carry over.

### Redux (not used)

- Not chosen for new projects. Existing Redux code is migrated gradually: server data to TanStack Query first, then the remaining slices to Zustand.

## Example scenarios

These are example scenarios that illustrate the decisions, not real projects.

- **Scenario: internal stock-tracking panel.** Small, two developers, used by staff after login. **Choice:** React + Vite, TanStack Query, Zustand for filters and UI preferences, served by nginx. **Why:** no SEO need, cheapest to run.
- **Scenario: B2B SaaS with a marketing site.** Medium, one team. **Choice:** Next.js for the public site and pricing pages; React + Vite for the logged-in app. **Why:** the public site needs SEO, the app needs none and stays a static build.
- **Scenario: public e-commerce catalog.** Medium, product pages must rank in search. **Choice:** Next.js with static generation or SSR for product pages; TanStack Query for client-side interactions such as the cart. **Why:** crawlers and link previews need real HTML.
- **Scenario: platform with several teams.** Large, separate admin, partner and customer apps. **Choice:** separate React + Vite apps per area, a shared component library, Next.js for the public site. **Why:** teams deploy independently without changing the stack.

## When to move to the next tier

- **Add Next.js** when a public page must be indexed or shared with previews, or when first-visit speed on public content becomes a business metric. Keep the logged-in app on React + Vite; do not move the panel to Next.js only because the site uses it.
- **Split one SPA into several apps** when separate teams block each other on releases, or when user groups (admin, partner, customer) share little code. Start with a shared package for components and API clients before considering micro-frontends.
- **Revisit state** when a Zustand store grows large or mirrors API data: move server data back into TanStack Query and split stores by concern.

## Anti-patterns

- Using Next.js for an admin panel only to "be ready for SEO".
- Copying API responses into Zustand (or any global store) instead of using TanStack Query.
- Introducing Redux for a new project or adding it next to TanStack Query and Zustand.
- Picking Vue or Angular for a new project without an existing team or client standard.
- Fetching in `useEffect` with hand-written loading and error flags.
- One huge Zustand store that holds everything.
- Server-rendering pages whose content is private and never crawled.
