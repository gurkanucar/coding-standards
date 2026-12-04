# Table Actions and Filters

🇬🇧 English | [🇹🇷 Türkçe](table-actions-and-filters.tr.md)

List screens repeat the same problems: how many row actions to show and where, where filter options come from, how filter controls stay in sync, and how to avoid a request per keystroke. This guide states the rules and the trade-off behind each one. Examples use a `posts` table with Ant Design's `Table`; the rules apply to any table library.

| Decision              | Rule                                                                      |
| --------------------- | ------------------------------------------------------------------------- |
| Row actions           | Two or three fit inline; more go into an overflow menu                    |
| Filter options        | Fetched when the server owns the values, constants when the set is closed |
| Filtering and sorting | Server-side whenever pagination is server-side                            |
| Detail views          | A route for shareable views, a modal or drawer for quick views            |

## Row actions

Five actions do not fit a table row, so collapse them behind a single three-dot button and keep the column narrow (for example 96 pixels):

```tsx
<Dropdown trigger={['click']} menu={{ items: actionItems(post) }}>
  <Button aria-label={messages.posts.actions} icon={<MoreOutlined aria-hidden="true" />} />
</Dropdown>
```

A table with two actions, which fit, keeps them inline: hiding them behind a menu would only add a click.

Destructive actions ask first. Use the UI library's themed dialog (for example `modal.confirm` from Ant Design's `App.useApp()`) rather than the browser's `confirm`, so the dialog is themed, translated, and does not block the page.

### The right-click menu

A right-click on a row opens the same actions as the overflow button. Anchor one dropdown to the cursor rather than wrapping one around every row:

```tsx
onRow={(post) => ({
  onContextMenu: (event) => {
    event.preventDefault()
    setContextMenu({ post, x: event.clientX, y: event.clientY })
  },
})}
```

Wrapping each row in its own `Dropdown` through `components.body.row` is the other way, and it re-creates every row whenever the component identity changes. Anchoring one menu to the cursor avoids that, and it keeps a single `actionItems(post)` as the definition of what a row can do, so the button and the menu cannot drift apart.

The anchor element needs a measurable box: a zero-size element gives the positioning code nothing to align to, and the menu is placed off-screen.

### Show versus quick show

"Show" and "Edit" navigate to a route, so the address bar can be copied, bookmarked, and reloaded. "Quick show" and "Quick edit" open a modal and a drawer over the list, so the reader keeps their filters and scroll position. Both read the same detail query, so whichever is opened first warms the cache for the other.

## Where filter options come from

Options belong to whoever owns the values:

```ts
// The server owns categories, so they are fetched and cached on their own key.
export function postCategoriesQueryOptions() {
  return queryOptions({
    queryFn: ({ signal }) => getPostCategories(signal),
    queryKey: POST_QUERY_KEYS.categories(),
    staleTime: 60 * 60 * 1000,
  })
}

// Authors are a closed set the client already knows, so they stay constants.
export const POST_AUTHOR_OPTIONS = [1, 2, 3, 4] as const
```

Do not derive options from the rows currently on screen. It is the tempting third option and the wrong one under server-side pagination: the reader would only ever be offered the values that happen to be on the current page.

## Two places, one state

A filter may be offered twice, for example a category filter in the panel above the table and in the column header. Neither holds a copy of the selection: both read and write the same `categories` search parameter through one hook (for example `usePostFilterParams`), so they cannot drift apart:

```tsx
filters: (categoriesQuery.data ?? []).map((category: string) => ({ text: category, value: category })),
filteredValue: values.categories.length > 0 ? values.categories : null,
```

Selecting a category in the header immediately shows up as a tag in the panel, and clearing it in the panel clears the header. This is the practical argument for keeping list state in the URL rather than in component state: a second control is free. See [URL Search Parameters for List State](url-search-params.md).

A range does not fit the checkbox list Ant Design renders by default, so a range column supplies its own `filterDropdown` with two number inputs, again writing the same parameters the panel writes.

## Typing should not be a request per keystroke

A filter control bound straight to the URL fires a request on every keystroke: typing `500` into a numeric filter asks the server for `5`, then `50`, then `500`, and throws the first two answers away. Every typed filter therefore goes through one shared hook:

```ts
const minViews = useDebouncedFilter(values.minViews, (value) =>
  onChange({ minViews: value?.toString() }),
)
```

`useDebouncedFilter` keeps the typed value locally so the input stays responsive, and delays only the commit that changes the URL. It also watches the committed value, so the control still follows the back button and "Clear filters", which change the URL from outside the control.

```mermaid
sequenceDiagram
    participant R as Reader
    participant I as Typed filter input
    participant D as useDebouncedFilter
    participant U as URL
    participant Q as TanStack Query
    participant S as Server
    R->>I: types 5, 50, 500
    I->>D: every keystroke
    D-->>I: local value, input stays responsive
    Note over D: waits FILTER_DEBOUNCE_MS
    D->>U: one commit: minViews=500
    U->>Q: new filters
    Q->>S: one request for 500
    U-->>D: back button or Clear filters changes the committed value
```

Discrete filters (a select, a date range) commit immediately, because there is no partially typed state to wait for. Define the delay once (for example `FILTER_DEBOUNCE_MS`), so every typed filter in the application waits the same amount of time.

## StrictMode does not duplicate mutations

Queries run from effects, which StrictMode deliberately runs twice in development. Mutations run from event handlers, which it does not, so a create or delete is sent once. Hold that line with a test rather than leaving it to trust:

```ts
expect(requests.filter((entry) => entry === 'POST /posts')).toHaveLength(1)
```

## Why some requests show as cancelled

Requests marked `(cancelled)` in the network panel, immediately followed by an identical request that succeeds, are expected and not a bug. Every query passes the `AbortSignal` TanStack Query provides:

```ts
queryFn: ({ signal }) => getPosts(filters, signal),
```

so a request that is no longer needed is actually aborted instead of being left to finish and discarded. Two things trigger that:

- **React StrictMode in development.** It mounts, unmounts, and remounts every component to surface effects that are not idempotent. The first mount's request is aborted and the second mount refetches. This does not happen in a production build.
- **A filter changing while a request is in flight.** The superseded request is aborted, which is the correct outcome: its answer is for a filter the reader has already moved past.

Debouncing the typed filters removes most of the second kind. See [Server State with TanStack Query](server-state-tanstack-query.md).

## Hiding columns

Column visibility is a personal preference, not shareable list state, so it goes to the persisted store rather than the URL:

```ts
const { hiddenKeys, resetColumns, toggleColumn, visibleColumns } = useColumnVisibility<PostDto>(
  'posts',
  ['id'],
)
```

A table with no stored entry falls back to the defaults its page passes in; this is how an ID column can ship hidden while staying one click away. Once the reader changes anything, their choice is stored per table and survives a reload. See [Client State with Zustand](client-state-zustand.md).

This completes the three-way split for state:

| State                                  | Lives in            |
| -------------------------------------- | ------------------- |
| What a list is showing                 | The URL             |
| How a reader prefers to see it         | The persisted store |
| What disappears when the page does     | `useState`          |

## Filter types

A filter panel should cover the four shapes most list screens need:

- free text, matched against a text field such as the title;
- a multi-select whose options come from the API;
- a multi-select whose options are static;
- numeric and date ranges.

The server (or a mock handler standing in for it) applies them in the order a real list endpoint uses: narrow, then sort, then limit.

## Hide unsupported filters behind a feature flag

Some backends support only part of the filters a panel offers and silently ignore the rest; a `minPrice`/`maxPrice` pair, for example, may come back unfiltered. Do not ship controls that appear to work and do not. Render the rich panel only when the environment provides a backend that supports it:

```tsx
const filteringEnabled = FEATURE_FLAGS.mockPostsApi
```

This is what a feature flag is for: the same code ships everywhere, and the environment decides which capability is available. Fields the panel depends on (for example `category`, `views`, `publishedAt`) are optional on the DTO for the same reason, because not every backend returns them. See [Environment Configuration](environment-configuration.md).

## Reference

- [Ant Design `Table`](https://ant.design/components/table)
