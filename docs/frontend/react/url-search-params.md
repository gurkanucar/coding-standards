# URL Search Parameters for List State

🇬🇧 English | [🇹🇷 Türkçe](url-search-params.tr.md)

List pages keep their server-side list state (search, filters, sort, page, page size) in the URL. Other pages may use local state when their values do not need to survive navigation or sharing.

## Result

```text
/products?category=laptops&sort=price&order=desc&page=2&size=20
/posts?categories=tables,routing&minViews=1000&from=2026-03-01&sort=views&order=desc
```

Each URL fully describes the visible list state:

- filter parameters such as `q` and `category` map directly to the API request (on APIs that expose separate search and category endpoints, they also select the endpoint);
- `page` and `size` together produce the offset (`skip`), so the offset always matches the page shown;
- `sort` and `order` become the sort request parameters (for example `sortBy` and `order`);
- every value contributes to the TanStack Query cache key.

Refreshing, opening the URL in another tab, or using browser back/forward therefore restores the same list state.

## Sorting and filtering are requests, not table state

Table components such as Ant Design's `Table` can sort and filter rows on their own, but with server-side pagination they would only reorder the page already in memory. Tables backed by a paginated API therefore pass the change on rather than applying it:

```ts
const updateSort: TableProps<PostDto>['onChange'] = (_pagination, _tableFilters, sorter) => {
  const activeSorter = Array.isArray(sorter) ? sorter[0] : sorter
  const sortedField = activeSorter?.order ? String(activeSorter.columnKey) : null

  updateFilters(
    sortedField && isPostSortField(sortedField)
      ? { sort: sortedField, order: activeSorter?.order === 'descend' ? 'desc' : 'asc' }
      : { sort: undefined, order: undefined },
  )
}
```

The column's `sortOrder` is then read back from the URL, so the arrow in the header and the request that was actually sent can never disagree.

## Returning to a filtered list

A detail page opened from a row carries the list's query string in the navigation state, so the back button restores the filtered page instead of dropping the reader on page one:

```tsx
<Link to={`/products/${product.id}`} state={{ listSearch: searchParams.toString() }}>
```

## URL as the source of truth

List pages read values through React Router's `useSearchParams`. Do not keep a second `page` state in `useState`:

```mermaid
flowchart LR
    C["Search, filter, sort or page control"] -->|"setSearchParams"| U["URL search params"]
    U -->|"useSearchParams"| F["API filter object<br/>limit, skip, filters, sort"]
    F --> K["PRODUCT_QUERY_KEYS.list(filters)"]
    K --> R["API request"]
    U -.->|"read back"| C
```

```ts
const [searchParams, setSearchParams] = useSearchParams()
const pageParam = Number(searchParams.get('page'))
const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1
const search = searchParams.get('q')?.trim() ?? ''
```

Updating a filter creates a fresh `URLSearchParams` instance and resets pagination:

```ts
const nextParams = new URLSearchParams(searchParams)
nextParams.set('q', nextSearch)
nextParams.delete('page')
setSearchParams(nextParams)
```

Rules for writing the URL:

- Omit page one from the URL because it is the default; omit the default page size too.
- Empty search text removes `q` instead of leaving `?q=`.
- Changing the page size returns to page one, because the same page number points at a different offset once the size changes and would otherwise land the reader somewhere unrelated.

## Cache identity

The API filter object contains `limit`, `skip`, and every optional filter and sort value. The list query key (for example `PRODUCT_QUERY_KEYS.list(filters)`) includes the entire object, so unrelated searches, categories, sort orders, and pages never share the same cache entry. See [Server State with TanStack Query](server-state-tanstack-query.md).

Do not copy URL-controlled values into Zustand. The URL already provides persistence, sharing, and navigation history. Zustand remains appropriate for application preferences that should not change the route, such as language and theme. See [Client State with Zustand](client-state-zustand.md).

## When not to use URL state

Use URL search parameters for values users may bookmark, share, refresh, or navigate back to. Keep temporary presentation state local for values such as an open dropdown, a hovered row, or an unfinished modal field.

Once a page has more than a couple of parameters, extract the pattern into a hook (for example `usePostFilterParams`): it reads every filter out of the URL, exposes one `updateFilters` patch function, and keeps no mirrored copy in `useState`.

## Reference

- [React Router `useSearchParams`](https://reactrouter.com/api/hooks/useSearchParams)
