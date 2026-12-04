# Client State with Zustand

🇬🇧 English | [🇹🇷 Türkçe](client-state-zustand.tr.md)

Projects use Zustand for small, shared client-side state such as user preferences. Language, color mode, visual theme, and density live in one typed store. Temporary component values, such as a slider position or an open/closed toggle, remain local React state. Server data does not belong in Zustand; it is owned by [TanStack Query](server-state-tanstack-query.md).

## Installation

```bash
pnpm add zustand@latest
```

## Store design

A store module such as `src/store/preferences-store.ts` combines state and explicit actions with `create<PreferencesStore>()`. Components subscribe with narrow selectors:

```ts
const language = usePreferencesStore((state) => state.language)
const setLanguage = usePreferencesStore((state) => state.setLanguage)
```

This avoids making a component re-render for unrelated store fields. Do not select the whole store (`usePreferencesStore()`) in a component. Consumers read the same source of truth: a theme provider (for example `AppThemeProvider`) consumes appearance selectors and converts them to UI library tokens, while a language selector and the `useMessages` hook consume the language field.

## Persistence

The official `persist` middleware writes selected fields to `localStorage` under a project-prefixed key (for example `<app>-preferences`). Actions are excluded with `partialize`. A version number supports future migrations, and a custom merge validates stored values before hydration.

Never put secrets, access tokens, or server-only configuration in a browser store. The stored JSON is visible and editable by the user.

## Adding a persisted preference

1. Add its type and field to `PreferencesState`.
2. Add its default to `initialPreferences`.
3. Add an action to `PreferencesActions` and the store initializer.
4. Include the field in `partialize`.
5. Validate or migrate it in `mergePersistedPreferences`.
6. Select only that field in the consuming component.
7. Cover update, persistence, reset, and invalid stored data in tests.

## When to use Zustand

Use Zustand for state shared across distant components or routes. Prefer props, [URL search parameters](url-search-params.md), form state, or local `useState` when those more accurately describe ownership.

## Reference

- [Zustand: Persisting store data](https://zustand.docs.pmnd.rs/integrations/persisting-store-data)
