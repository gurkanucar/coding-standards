# Database Design Guide

🇬🇧 English | [🇹🇷 Türkçe](database-design.tr.md)

## 1. Purpose and core principles

This guide defines how to design, name and change the schema of a relational database. The examples are written for PostgreSQL; most of the rules also apply to MySQL, SQL Server and other relational databases. Where they differ, it is stated explicitly. An order system (`customers`, `orders`, `products`) is used as the example domain.

The guide rests on seven principles:

1. **The database is the last line of defense for the rules.** Application code is not trusted; one day another service, a script or a hand-written query will write to the same table. A required field is protected with `NOT NULL`, a unique value with `UNIQUE`, a relationship with `FOREIGN KEY`, a value range with `CHECK`.
2. **The schema is a contract.** Table and column names are read by the application, by reports, by ETL jobs and by people. A name, once published, does not change easily; so it is set right the first time.
3. **Consistency beats cleverness.** Every table uses the same naming, the same standard columns, the same types. You should be able to guess a column's type and meaning from its name.
4. **Correctness first, performance second.** The schema is designed normalized first. Denormalization (copied data, precomputed totals) is done only when there is a measured performance problem and how it is kept in sync is written down.
5. **Every change is a migration.** The schema is never changed by hand. Every change moves along with the code as a versioned migration file.
6. **Removing is harder than changing.** Dropping columns and tables or changing types carries a risk of downtime and data loss. Adding something new is always safe; changing something that exists is done step by step (section 10).
7. **The data model is not the API model.** Tables define how data is stored, API schemas define how it is presented. There is always a mapping layer (DTO) between the two.

**Wording in this guide:** Rules marked *Required* are followed without exception. Rules marked *Recommended* may be departed from only with a written justification.

## 2. Naming

All names are lowercase snake_case, in English, with no abbreviations. PostgreSQL folds unquoted names to lowercase; a table created as `OrderItems` has to be written in quotes as `"OrderItems"` in every query.

### Summary table

| Object | Rule | Right | Wrong |
| --- | --- | --- | --- |
| Table | Plural, snake_case | `orders`, `order_items` | `Order`, `tbl_order`, `OrderItems` |
| Column | Singular, snake_case | `first_name`, `total_amount` | `FirstName`, `fname`, `col_total` |
| Primary key column | `id` | `id` | `order_id` (in its own table), `ID`, `pk` |
| Foreign key column | `<singular_table>_id` | `customer_id`, `parent_id` | `customer`, `cust_id`, `fk_customer` |
| Pivot table | Names of both tables, alphabetical, or a meaningful name | `product_tags`, `team_members` | `products_tags_rel`, `xref1` |
| Boolean | Starts with `is_`, `has_`, `can_` | `is_active`, `has_invoice` | `active`, `invoice_flag`, `status_bool` |
| Timestamp | Ends with `_at` | `created_at`, `shipped_at` | `created`, `ship_date_time` |
| Calendar date | Ends with `_on` or `_date` | `delivery_date`, `born_on` | `delivery`, `dt` |
| Amount | What it is + `_amount` | `total_amount`, `tax_amount` | `total`, `price2` |
| Count | Ends with `_count` | `item_count`, `retry_count` | `items`, `num_retry` |
| Code/Status | Meaningful name | `status`, `currency_code` | `stat`, `cur` |
| Index | `ix_<table>__<columns>` | `ix_orders__customer_id_created_at` | `index1`, `orders_idx` |
| Unique | `uq_<table>__<columns>` | `uq_users__email` | `users_email_key` (auto-generated name) |
| Foreign key | `fk_<table>__<column>` | `fk_orders__customer_id` | `orders_ibfk_1` |
| Check | `ck_<table>__<rule>` | `ck_orders__total_non_negative` | `check1` |
| Exclusion | `ex_<table>__<rule>` | `ex_room_bookings__no_overlap` | (auto-generated name) |
| Primary key | `pk_<table>` | `pk_orders` | (auto-generated name) |

### Tables

- **Use plural names:** a table is a set of records (`orders`). Some teams prefer singular names; what matters is that one rule is applied within a project.
- **Avoid reserved words:** words like `user`, `order`, `group`, `table` are special in many databases. Using the plural (`users`, `orders`) solves this on its own.
- Prefixes such as `tbl_` and `t_` are not used.
- If modules need to be separated, use a schema instead of a prefix: `billing.invoices`, `catalog.products`. If a prefix is needed, it is applied consistently: `billing_invoices`, `billing_payments`.

### Columns

- A column name does not repeat the table name: `orders.status`, not `orders.order_status`.
- A column with the same meaning has the same name in every table. Not `created_at` in one place and `creation_date` in another.
- The unit is part of the name: `weight_grams`, `duration_seconds`, `discount_percent`. The reader does not have to guess the unit.
- No negative booleans: `is_enabled`, not `is_not_disabled`. Double negatives make reading harder.
- A column does not describe more than one thing. Combined columns such as `type_and_status` are split into two columns.

### Foreign keys

- The name is the singular form of the referenced table + `_id`: `customer_id` → `customers.id`.
- If there is more than one reference to the same table, the name describes the role: `created_by_user_id`, `approved_by_user_id`, `shipping_address_id`, `billing_address_id`.
- In a self-referencing relationship, the name describes the relationship: `parent_id`, `manager_id`.

### Pivot tables

- The names of both sides are combined: `product_tags` (`products` ↔ `tags`).
- If the pivot carries a meaning of its own and has extra columns, it gets a meaningful name: `team_members` (has a role and a join date), `enrollments` (student ↔ course, has a grade).

### Constraint and index names

Constraints and indexes are always named explicitly. Auto-generated names (`orders_customer_id_fkey`, `SYS_C0012345`) vary by database and version. So when a migration needs to drop or change them, you have to guess the name. Also, when a constraint is violated, this name appears in the error message; the name `uq_users__email` makes it easy for the application to translate this error into the `DUPLICATE_EMAIL` code.

```sql
ALTER TABLE orders
  ADD CONSTRAINT fk_orders__customer_id
  FOREIGN KEY (customer_id) REFERENCES customers (id);

CREATE INDEX ix_orders__customer_id_created_at
  ON orders (customer_id, created_at DESC);
```

In PostgreSQL, names are at most 63 characters; long names are shortened, but the rule is not broken.

### Name mapping between code and database

The database uses snake_case, code and JSON use camelCase (`created_at` ↔ `createdAt`). This mapping is done automatically, in a single place, in every language:

| Language | Tool | Setting |
| --- | --- | --- |
| Java / Spring | Hibernate | The default `CamelCaseToUnderscoresNamingStrategy` already does this |
| Go | sqlc / sqlx | sqlc maps column names to Go fields automatically; for JSON, the `json:"createdAt"` tag |
| Node | Drizzle / Prisma / Knex | `casing: 'snake_case'` in Drizzle, `@map("created_at")` in Prisma |

## 3. Data types and standard columns

The same kind of data is stored with the same type in every table.

### Choosing a type

| Data | PostgreSQL type | Note |
| --- | --- | --- |
| Primary key | `bigint GENERATED ALWAYS AS IDENTITY` or `uuid` | See the PK strategy below |
| Money | `numeric(15,2)` with a `currency_code char(3)` next to it | `float`, `real`, `double` and the `money` type are not used |
| Exchange rate, ratio | `numeric(18,8)` | Depending on the precision needed |
| Timestamp | `timestamptz` | `timestamp` (without time zone) is not used |
| Calendar date | `date` | Birthday, delivery day, start of a period |
| Time of day | `time` | Like "every day at 08:30" |
| Short text | `text` + `CHECK (char_length(x) <= N)` or `varchar(N)` | In PostgreSQL both perform the same |
| Long text | `text` | |
| Boolean | `boolean NOT NULL DEFAULT false` | No fake booleans with `char(1)` or `smallint` |
| Status / kind | `text` + `CHECK (x IN (...))` | See the enum section |
| Email | `citext` or `text` + `lower()` unique index | For case-insensitive uniqueness |
| Flexible structure | `jsonb` | Fields that will be queried are pulled out into columns |
| IP address | `inet` | |
| File | Not stored in the database | The file lives in object storage; the table holds its path, size and checksum |

### Primary key strategy

| Option | Pros | Cons | When |
| --- | --- | --- | --- |
| `bigint` identity | Small, fast, readable, ordered | Leaks record count and growth rate; guessable; hard to generate in a distributed way | Single database, internal systems, most applications |
| UUIDv4 | Unguessable; can be generated anywhere | 16 bytes; random, so scattered index writes and lost performance | Compatibility with older systems |
| UUIDv7 / ULID | Unguessable and time-ordered; index friendly | 16 bytes | Externally exposed IDs, distributed systems |

A practical middle ground: keep a `bigint id` in the table (for internal relationships) plus a `public_id uuid UNIQUE` (shown in the API). Whichever path is chosen, the same one is applied across the whole project.

Use `GENERATED ALWAYS AS IDENTITY` instead of `SERIAL`; it is standard SQL and prevents IDs from being written by hand.

### Why timestamptz?

`timestamptz` stores the time converted to UTC and, when read, shows it in the session's time zone. `timestamp` throws the time zone information away: when the server or application time zone changes, the same value points to a different moment. The application and the database connection always run in UTC; conversion to local time is done only in the presentation layer.

### Enum: three options

| Method | Example | Pros | Cons |
| --- | --- | --- | --- |
| `text` + `CHECK` | `status text NOT NULL CHECK (status IN ('DRAFT','CONFIRMED','SHIPPED'))` | Readable; adding a value is an easy migration | The value list is embedded in the table |
| Native enum | `CREATE TYPE order_status AS ENUM (...)` | Type-safe, compact | Removing and renaming values is painful; ORM support varies |
| Lookup table | `order_statuses (code, name, sort_order)` + FK | Values are managed as data; translations and descriptions can be stored | Extra join |

**Recommendation:** `text` + `CHECK` for statuses that are fixed in code. A lookup table for lists that users or admins manage (countries, categories, cancellation reasons). Enum values are not stored as numeric codes (1, 2, 3); someone looking at the database cannot tell what they mean.

Values are written in UPPER_SNAKE_CASE (`'DRAFT'`, `'CONFIRMED'`), the same spelling as the API and code enums (see the [REST API Design Guide](../../api/rest/rest-api-design.md)), so no conversion layer is needed.

### JSON columns

`jsonb` is used for data that is truly flexible and whose shape varies: a raw payload from an external service, user preferences, the change diff in an audit record. It is not used when:

- The field is often filtered, sorted or joined on → separate column.
- The field references another table → column with an FK (there are no FKs inside JSON).
- "We'll think about the schema later" → the schema is thought about now.

### Standard columns

Every business table (except pivot and log tables) has these columns:

```sql
id          bigint      GENERATED ALWAYS AS IDENTITY,
created_at  timestamptz NOT NULL DEFAULT now(),
updated_at  timestamptz NOT NULL DEFAULT now(),
```

Added when needed:

| Column | When | Note |
| --- | --- | --- |
| `version integer NOT NULL DEFAULT 1` | Records that can be edited concurrently | Optimistic locking; +1 on every update |
| `deleted_at timestamptz` | A deleted record must be restorable or its history kept | Soft delete (section 7) |
| `created_by_user_id bigint` | Who created the record matters | FK, nullable (for system operations) |
| `updated_by_user_id bigint` | Who made the last change matters | If the full history is needed, an audit table |
| `tenant_id bigint NOT NULL` | Multi-tenant systems | Section 8 |

`updated_at` is updated by the application or by a trigger. Whichever is chosen, the same method is used in all tables. A trigger is more reliable because it also catches updates made outside the application:

```sql
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_orders__set_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

### Using NULL

- **The default is `NOT NULL`.** A column is nullable only if "no value" is genuinely meaningful (`shipped_at`: not shipped yet).
- Boolean and count columns are never nullable; they have default values.
- The empty string (`''`) is not used to mean "no value". There is either `NULL` or a real value; if needed, add `CHECK (x <> '')`.

## 4. Relationship types

Every relationship type has a well-known counterpart in the database. A single question is enough to choose the right pattern: "How many Bs can one A have, and how many As can one B have?"

| Relationship | Question | Pattern | Example |
| --- | --- | --- | --- |
| 1-1 | An A has at most one B, a B has exactly one A | `a_id` + `UNIQUE` in B | `users` ↔ `user_settings` |
| 1-N | An A has many Bs, a B has exactly one A | `a_id` in B | `customers` → `orders` |
| N-N | An A has many Bs, a B has many As | Pivot table | `products` ↔ `tags` |
| Self-referencing | A record is linked to another record in the same table | `parent_id` in the same table | `categories` tree, `employees.manager_id` |
| Polymorphic | A record can be linked to records of different kinds | Several methods (below) | A comment attached to an order or a product |

### 1-1

A record has at most one counterpart. It is usually used to split a table: columns that are rarely read, large, or protected by different permissions are moved to a separate table.

```sql
CREATE TABLE user_settings (
  user_id     bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  locale      text    NOT NULL DEFAULT 'tr',
  timezone    text    NOT NULL DEFAULT 'Europe/Istanbul',
  is_email_opt_in boolean NOT NULL DEFAULT true
);
```

- The FK column is also the PK (or is `UNIQUE`). This is what separates 1-1 from 1-N; if `UNIQUE` is forgotten, a user can end up with two settings rows.
- The FK sits on the "dependent" side: settings cannot exist without a user, the reverse is possible.
- If both sides are always read together and there is no reason to split, keeping them as columns in the same table instead of a separate table is simpler.

### 1-N

The most common relationship. The FK is on the "many" side.

```sql
CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL,
  status      text   NOT NULL,
  CONSTRAINT fk_orders__customer_id FOREIGN KEY (customer_id) REFERENCES customers (id)
);

CREATE INDEX ix_orders__customer_id ON orders (customer_id);
```

- **PostgreSQL does not index FK columns automatically.** Adding an index on the FK column is required; otherwise the "orders of a customer" query and deleting a customer scan the whole table.
- Whether the FK is nullable is a business rule: if every order must have a customer, `NOT NULL`.

### N-N (pivot table)

When both sides can have more than one counterpart, a pivot table goes in between.

```sql
CREATE TABLE product_tags (
  product_id bigint NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id)     ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_product_tags PRIMARY KEY (product_id, tag_id)
);

CREATE INDEX ix_product_tags__tag_id ON product_tags (tag_id);
```

- The composite PK prevents the same pair from being added twice.
- With its `(product_id, tag_id)` order, the PK speeds up the "tags of a product" query. The reverse direction ("products of a tag") needs a separate index on `tag_id`.

**Extra data on the pivot.** If the relationship has information of its own, that information lives on the pivot. The pivot is then an entity in its own right and gets a meaningful name:

```sql
CREATE TABLE team_members (
  team_id   bigint NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  user_id   bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role      text   NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER', 'APPROVER')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_team_members PRIMARY KEY (team_id, user_id)
);
```

A pivot gets its own `id` when other tables need to reference it, or when the same pair can appear more than once. For example, if an employee can work on the same project in different periods, `(user_id, project_id, started_on)` is unique and the table has its own `id`.

### Self-referencing (hierarchy)

A record is linked to another record in the same table: a category tree, an org chart, replies to comments. There are four well-known ways to store a tree:

| Method | Structure | Reading | Writing / moving | When |
| --- | --- | --- | --- | --- |
| Adjacency list | `parent_id` | Recursive CTE for a subtree | Very easy (one column) | Default choice; most cases |
| Materialized path | `path = '1/4/9'` (or PostgreSQL `ltree`) | Subtree in a single `LIKE` query | A move has to be applied to the whole subtree | Trees that are read often and moved rarely |
| Closure table | All ancestor-descendant pairs in a separate table | Every query is fast | Moves are expensive, extra table | Deep, heavily queried trees |
| Nested set | `left_value`, `right_value` numbers | Subtree is very fast | Every insert updates many rows | Trees that almost never change |

Starting with an adjacency list and adding a `path` next to it when needed is enough for most projects:

```sql
CREATE TABLE categories (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id bigint REFERENCES categories (id) ON DELETE RESTRICT,
  name      text   NOT NULL,
  CONSTRAINT ck_categories__not_own_parent CHECK (parent_id <> id)
);

CREATE INDEX ix_categories__parent_id ON categories (parent_id);

-- The whole subtree of a category
WITH RECURSIVE tree AS (
  SELECT id, parent_id, name, 0 AS depth FROM categories WHERE id = 4
  UNION ALL
  SELECT c.id, c.parent_id, c.name, t.depth + 1
  FROM categories c JOIN tree t ON c.parent_id = t.id
)
SELECT * FROM tree;
```

- `CHECK (parent_id <> id)` only prevents a record from pointing directly to itself. Longer cycles such as A → B → A are prevented in the application layer (by checking, before a move, that the target is not in the record's own subtree) or with a trigger.
- If a depth limit is a business rule (at most 3 levels), it is checked in the application.
- The delete behavior is chosen deliberately: `RESTRICT` (cannot be deleted while it has children), `CASCADE` (the subtree is deleted too) or `SET NULL` (children move to the root).

### Polymorphic (a record links to different kinds)

A comment can be attached to both an order and a product; an attachment to both an invoice and a support ticket. There are three ways to do this:

**a) Type and ID columns (the ORM default)**

```sql
CREATE TABLE comments (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  commentable_type text   NOT NULL CHECK (commentable_type IN ('ORDER', 'PRODUCT')),
  commentable_id   bigint NOT NULL,
  body             text   NOT NULL
);
CREATE INDEX ix_comments__commentable_type_commentable_id ON comments (commentable_type, commentable_id);
```

Easy to set up, but no FK is possible. The database cannot guarantee that `commentable_id` points to an order that actually exists. When the order is deleted, the comments are left orphaned.

**b) A separate nullable FK per target + CHECK**

```sql
CREATE TABLE comments (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   bigint REFERENCES orders (id)   ON DELETE CASCADE,
  product_id bigint REFERENCES products (id) ON DELETE CASCADE,
  body       text   NOT NULL,
  CONSTRAINT ck_comments__exactly_one_target
    CHECK (num_nonnulls(order_id, product_id) = 1)
);
```

Data integrity is fully protected. When the target kinds are few and fixed (2–4), this is the best choice. Each new target means a column and a migration.

**c) Shared parent table (supertype)**

Everything that can be commented on has a row in a shared `commentable_entities` table. `orders` and `products` reference this table; `comments` links only to this table. FKs are kept and adding a new kind is easy, but the structure is more complex.

**Recommendation:** (b) if the targets are few and known. (a) if the targets are many and change often; in that case integrity is protected in the application, and linked records are cleaned up when a target is deleted. For append-only tables such as activity logs and audit logs, where "the history stays even if the record is deleted", (a) is the natural choice anyway.

## 5. Constraints and data integrity

Every validation in the application must also have a counterpart in the database. The application shows the user an understandable error; the database does not let invalid data in by any path.

| Rule | Database counterpart | Example |
| --- | --- | --- |
| Field is required | `NOT NULL` | `customer_id bigint NOT NULL` |
| Value is unique | `UNIQUE` or unique index | `uq_users__email` |
| Value is within a range | `CHECK` | `CHECK (quantity > 0)` |
| Value is one of a list | `CHECK (x IN (...))` or lookup FK | `CHECK (status IN ('DRAFT','CONFIRMED'))` |
| Cross-field rule | `CHECK` | `CHECK (ends_on >= starts_on)` |
| Reference points to a real record | `FOREIGN KEY` | `fk_orders__customer_id` |
| Unique under a condition | Partial unique index | Email unique among non-deleted records |
| Ranges do not overlap | Exclusion constraint | No two bookings for the same room at the same time |

### CHECK examples

```sql
CREATE TABLE order_items (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    bigint NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
  product_id  bigint NOT NULL REFERENCES products (id),
  quantity    integer       NOT NULL,
  unit_price_amount numeric(15,2) NOT NULL,
  discount_percent numeric(5,2) NOT NULL DEFAULT 0,
  CONSTRAINT ck_order_items__quantity_positive   CHECK (quantity > 0),
  CONSTRAINT ck_order_items__price_non_negative  CHECK (unit_price_amount >= 0),
  CONSTRAINT ck_order_items__discount_range      CHECK (discount_percent BETWEEN 0 AND 100),
  CONSTRAINT uq_order_items__order_id_product_id UNIQUE (order_id, product_id)
);
```

### Conditional uniqueness and non-overlap

```sql
-- Email unique among non-deleted users (case-insensitive)
CREATE UNIQUE INDEX uq_users__email
  ON users (lower(email)) WHERE deleted_at IS NULL;

-- A customer can have at most one default address
CREATE UNIQUE INDEX uq_addresses__customer_id
  ON addresses (customer_id) WHERE is_default;

-- Time ranges in the same room cannot overlap (requires the btree_gist extension)
ALTER TABLE room_bookings ADD CONSTRAINT ex_room_bookings__no_overlap
  EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&);
```

The last example guarantees, in a single line, a rule that is very hard to get right in the application layer. Even if two concurrent requests see the same free slot, the second one is rejected by the database.

### Foreign keys and delete behavior

The `ON DELETE` behavior of every FK is chosen deliberately and written explicitly:

| Behavior | Meaning | When | Example |
| --- | --- | --- | --- |
| `RESTRICT` / `NO ACTION` (default) | The parent cannot be deleted while linked records exist | The linked record has a meaning of its own | A customer with orders cannot be deleted |
| `CASCADE` | Deleting the parent deletes the linked records too | The linked record is part of the parent | Cart items when a cart is deleted; settings when a user is deleted |
| `SET NULL` | The FK in the linked record is cleared | The relationship is optional and the record must live on | Employees' `manager_id` when the manager is deleted |
| `SET DEFAULT` | The FK reverts to its default value | Rarely | A product whose category is deleted moves to the "Other" category |

One question decides it: "Does this record mean anything without its parent?" If not, `CASCADE`; if yes, `RESTRICT` or `SET NULL`.

`CASCADE` is not used for financial and legal records (invoice, payment, order). These records are never deleted in a cascade; the parent is marked with a soft delete or archived.

### Mapping constraint errors in the application

When a constraint is violated, the database returns an error code and the constraint name. The application maps this name to an error code:

| PostgreSQL code | Meaning | Constraint | API error |
| --- | --- | --- | --- |
| `23505` | `unique_violation` | `uq_users__email` | `409 DUPLICATE_EMAIL` |
| `23503` | `foreign_key_violation` | `fk_orders__customer_id` | `422 CUSTOMER_NOT_FOUND` |
| `23514` | `check_violation` | `ck_order_items__quantity_positive` | `422 VALIDATION_FAILED` |
| `23P01` | `exclusion_violation` | `ex_room_bookings__no_overlap` | `409 TIME_SLOT_TAKEN` |

With this mapping, the "check first, then insert" race (two requests pass the check at the same time) goes away: insert directly, and if a constraint error comes back, translate it into an understandable error (error format: [REST API Design Guide](../../api/rest/rest-api-design.md)).

## 6. Index strategy

An index speeds up reads, slows down writes and takes up disk. So "an index on every column" is not done; indexes are added based on real queries.

### Always indexed

- **Primary key:** created automatically.
- **`UNIQUE` constraint:** created automatically.
- **Foreign key columns:** PostgreSQL and SQL Server do not create these automatically; they are added by hand. MySQL InnoDB adds them automatically.
- **`tenant_id` in multi-tenant tables:** usually as the first column of a composite index.

### Added based on queries

An index is considered for columns that are used often in:

- `WHERE` conditions
- `JOIN` conditions
- `ORDER BY` (especially in paginated lists)
- `GROUP BY` and reporting queries

### Composite indexes and column order

A composite index is used from left to right. An index on `(tenant_id, status, created_at)` helps these queries:

| Query | Is the index used? |
| --- | --- |
| `WHERE tenant_id = ?` | Yes |
| `WHERE tenant_id = ? AND status = ?` | Yes |
| `WHERE tenant_id = ? AND status = ? ORDER BY created_at DESC` | Yes, the ordering also comes from the index |
| `WHERE status = ?` | No (first column missing) |
| `WHERE tenant_id = ? ORDER BY created_at` | Partly; sorting needs a separate step |

Rule for column order: equality conditions first, range and sort columns after. Among the equality columns, the one present in every query (usually `tenant_id`) goes first.

```sql
-- For the "tenant's pending orders, newest first" list
CREATE INDEX ix_orders__tenant_id_status_created_at
  ON orders (tenant_id, status, created_at DESC, id DESC);
```

The trailing `id DESC` also serves the `(created_at, id)` ordering used by cursor pagination from the index.

### Special index types

| Type | What for | Example |
| --- | --- | --- |
| Partial | Only certain rows are queried | `ON orders (created_at) WHERE status = 'PENDING'` |
| Expression | A function result is queried | `ON users (lower(email))` |
| Covering (`INCLUDE`) | Answering without going to the table | `ON orders (customer_id) INCLUDE (status, total_amount)` |
| GIN | `jsonb`, arrays and full-text search | `ON products USING gin (attributes)` |
| GIN + `pg_trgm` | `ILIKE '%word%'` search | `ON products USING gin (name gin_trgm_ops)` |
| BRIN | Very large tables inserted in time order | `ON events USING brin (created_at)` |

Partial indexes are especially useful: if 98% of the orders in the table are completed and 2% are pending, a partial index on the pending ones is a small fraction of the size of a full index.

### When an index is not used

- **The column is inside a function:** the query `WHERE lower(email) = ?` does not use a plain index on `email`; it needs an expression index.
- **`LIKE` with a leading wildcard:** `LIKE '%mouse'` cannot use a plain index; it needs a trigram index.
- **Type mismatch:** comparing a `bigint` column with text.
- **Different columns joined with `OR`:** often needs a `UNION` or separate indexes.
- **Queries that return most of the table:** the planner deliberately chooses to scan the whole table. This is not a bug.

### Maintenance

- A new index is added in production with `CREATE INDEX CONCURRENTLY`; otherwise writes to the table are locked while the index is built.
- Unused indexes are found in the `pg_stat_user_indexes` view (`idx_scan = 0`) and dropped.
- If two indexes start with the same columns (for example `(a)` and `(a, b)`), the shorter one is usually redundant.

## 7. Soft delete, audit and history

What happens to the old state of a record when it is deleted or changed is decided when the table is designed. Adding it later is hard.

### Delete strategies

| Strategy | How | When |
| --- | --- | --- |
| Hard delete | `DELETE FROM ...` | Temporary data, pivot records, personal data that must be deleted by law |
| Soft delete | `deleted_at timestamptz` is set | Records the user must be able to restore; records referenced by other records |
| Archiving / status | `status = 'ARCHIVED'` or `is_archived` | The record is not deleted, it just leaves active lists (archived category, inactive product) |
| Moving to an archive table | The record is copied to an `orders_archive` table and deleted | Separating old data in tables that grow very large |

### Soft delete rules

Soft delete looks easy but needs care:

- **Every query must include the `deleted_at IS NULL` condition.** This is not left to each developer's memory: an ORM filter (Hibernate `@SQLRestriction`), a shared query helper, or a view showing active records (`active_customers`) is used.
- **Uniqueness is enforced with a partial index.** Otherwise nobody can sign up again with a deleted user's email: `CREATE UNIQUE INDEX ... ON users (lower(email)) WHERE deleted_at IS NULL`.
- **Indexes can be partial too.** If almost all queries are about active records, an index with the `WHERE deleted_at IS NULL` condition is smaller and faster.
- **FKs do not know about soft delete.** The database does not stop a new order from being linked to a deleted customer; the application checks it.
- **There is a permanent deletion schedule.** Soft-deleted records are permanently deleted by a scheduled job after a set period (for example 30 days). For personal data, this can be a legal requirement (KVKK (Turkey's data protection law), GDPR).

### Audit log

The answer to "who changed this record, when and why?" is in the audit log. `updated_at` and `updated_by_user_id` only show the last change; the full history needs a separate table.

```sql
CREATE TABLE audit_logs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   bigint,
  actor_type   text   NOT NULL CHECK (actor_type IN ('USER', 'ADMIN', 'SYSTEM')),
  actor_id     bigint,
  action       text   NOT NULL,          -- 'order.confirmed', 'user.role_changed'
  entity_type  text   NOT NULL,          -- 'order'
  entity_id    text   NOT NULL,          -- '42'
  changes      jsonb  NOT NULL DEFAULT '{}',  -- {"status": {"from": "DRAFT", "to": "CONFIRMED"}}
  reason       text,
  request_id   text,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_audit_logs__entity_type_entity_id_created_at ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX ix_audit_logs__tenant_id_created_at ON audit_logs (tenant_id, created_at DESC);
```

- The audit table is append-only. The application's database user is not granted `UPDATE` or `DELETE` on this table.
- The polymorphic "type + ID" structure is used here on purpose and no FK is created: the history must remain even if the original record is deleted.
- `entity_id` is stored as text, so tables with different ID types can write to the same log.
- The audit record is written in the same transaction as the change.
- The table grows fast; date-based partitioning (`PARTITION BY RANGE (created_at)`) and archiving old partitions are planned from the start.

### When the history itself is data

Sometimes the old value is not a log but part of the business: price history, salary history, contract versions. In that case, a table with a validity range is used:

```sql
CREATE TABLE product_prices (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id  bigint NOT NULL REFERENCES products (id),
  price_amount  numeric(15,2) NOT NULL,
  currency_code char(3)       NOT NULL,
  valid_from  timestamptz   NOT NULL,
  valid_to    timestamptz,               -- NULL = currently valid
  CONSTRAINT ex_product_prices__no_overlap
    EXCLUDE USING gist (product_id WITH =, tstzrange(valid_from, valid_to) WITH &&)
);
```

There is also a snapshot rule: when an order is placed, the product's current price and name are copied into the `order_items` table. Even if the product price changes later, the amount of an old order must not change. The same rule applies to the address on an invoice, the customer name on an order and the tax rate. This is not a normalization mistake; it is the correct design.

## 8. Multi-tenancy

In systems where more than one customer (tenant) uses the same application, the biggest risk is one tenant seeing another tenant's data. The isolation model is chosen at the start of the project; changing it later is very expensive.

### Three models

| Model | Structure | Isolation | Cost and operations | When |
| --- | --- | --- | --- | --- |
| Shared tables | `tenant_id` in every table | Depends on the application and RLS | Cheapest; one migration, one backup | Most SaaS, many small tenants |
| Schema per tenant | `tenant_42.orders` | At schema level | Migrations run in every schema; managing hundreds of schemas gets hard | A moderate number of tenants, need for customization |
| Database per tenant | Separate DB | Full | Most expensive; separate operations per tenant | A few large tenants, legal data residency requirements |

A hybrid model is also possible: small tenants in shared tables, enterprise customers in their own database.

### Rules for the shared-table model

1. **Every tenant-owned table has `tenant_id bigint NOT NULL`, child tables included.** `tenant_id` is added to `order_items` too; do not rely only on the indirect link through `orders`.
2. **Indexes start with `tenant_id`:** `(tenant_id, status, created_at)`.
3. **Uniqueness is within the tenant:** `UNIQUE (tenant_id, sku)`. One tenant's product code does not block another tenant's code.
4. **Cross-tenant links are blocked in the database.** With a composite FK, linking an order to another tenant's customer becomes impossible:

   ```sql
   ALTER TABLE customers ADD CONSTRAINT uq_customers__tenant_id_id UNIQUE (tenant_id, id);

   ALTER TABLE orders ADD CONSTRAINT fk_orders__customer_id
     FOREIGN KEY (tenant_id, customer_id) REFERENCES customers (tenant_id, id);
   ```

5. **The filter is made mandatory.** Leaving it to each developer to remember `WHERE tenant_id = ?` on every query leads to a data leak sooner or later (the API side of this: [API Vulnerabilities](../../security/api-vulnerabilities.md)). There are three ways:
   - A global filter at the ORM level (Hibernate `@Filter` / `@TenantId`, Prisma middleware, a shared query helper in Drizzle).
   - Repository-layer functions that cannot be called without a tenant parameter.
   - PostgreSQL Row-Level Security (RLS): the database itself applies the filter.

   ```sql
   ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

   CREATE POLICY tenant_isolation ON orders
     USING (tenant_id = current_setting('app.tenant_id')::bigint);

   -- The application, at the start of every transaction:
   SET LOCAL app.tenant_id = '42';
   ```

   RLS protects the data even when there is a bug in the application layer. However, the database user that owns the table is exempt from RLS, so the application connects with a separate user that does not own the table (or `FORCE ROW LEVEL SECURITY` is used). When a connection pool is used, `SET LOCAL` must be done inside a transaction; otherwise the setting stays on the pooled connection and leaks into the next request.

6. **Cross-tenant tables are clearly separated.** Shared tables such as currencies, countries and system settings have no `tenant_id`, and these tables are documented.
7. **Tests have two tenants.** Every integration test runs with at least two tenants and verifies that one cannot see the other's data.

## 9. Infrastructure tables

Some tables do not hold business data; they keep the system running reliably. They recur in the same shape in almost every project (application side: [Async Jobs, Schedulers and Messaging](../../backend/async-jobs-and-messaging.md)).

| Table | What for | Core rule |
| --- | --- | --- |
| `outbox_messages` | Publishing an event to the outside together with the operation | Written in the same transaction as the business data |
| `inbox_messages` | Processing an incoming message exactly once | `(source, message_id)` `UNIQUE` |
| `idempotency_keys` | Preventing the same API request from being processed twice | `(user_id, key)` `UNIQUE`, with expiry |
| `jobs` | Database-backed job queue | Claimed with `FOR UPDATE SKIP LOCKED` |
| `scheduled_task_runs` | History and lock for scheduled jobs | The same job does not run on two instances at the same time |

### Outbox

```sql
CREATE TABLE outbox_messages (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_type text   NOT NULL,              -- 'order'
  aggregate_id   text   NOT NULL,              -- '42'
  event_type     text   NOT NULL,              -- 'OrderConfirmed'
  payload        jsonb  NOT NULL,
  status         text   NOT NULL DEFAULT 'PENDING'
                 CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
  attempts       integer NOT NULL DEFAULT 0,
  last_error     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz
);

CREATE INDEX ix_outbox_messages__created_at
  ON outbox_messages (created_at) WHERE status = 'PENDING';
```

The application writes the business data and the outbox record in a single transaction:

```sql
BEGIN;
UPDATE orders SET status = 'CONFIRMED', version = version + 1 WHERE id = 42 AND version = 3;
INSERT INTO outbox_messages (aggregate_type, aggregate_id, event_type, payload)
  VALUES ('order', '42', 'OrderConfirmed', '{"orderId": 42, "customerId": 7}');
COMMIT;
```

A separate relay job reads the pending messages, sends them to the queue and marks them as `PUBLISHED`. Thanks to the partial index, finding the pending ones stays fast even when the table reaches millions of rows. Published records are deleted after a while.

### Inbox

```sql
CREATE TABLE inbox_messages (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source          text   NOT NULL,              -- 'payment_provider'
  message_id      text   NOT NULL,              -- ID given by the sender
  event_type      text,
  payload         jsonb  NOT NULL,
  status          text   NOT NULL DEFAULT 'RECEIVED'
                  CHECK (status IN ('RECEIVED', 'PROCESSING', 'PROCESSED', 'FAILED')),
  duplicate_count integer NOT NULL DEFAULT 0,
  received_at     timestamptz NOT NULL DEFAULT now(),
  processed_at    timestamptz,
  CONSTRAINT uq_inbox_messages__source_message_id UNIQUE (source, message_id)
);
```

```sql
INSERT INTO inbox_messages (source, message_id, event_type, payload)
VALUES ($1, $2, $3, $4)
ON CONFLICT (source, message_id)
DO UPDATE SET duplicate_count = inbox_messages.duplicate_count + 1
RETURNING (xmax = 0) AS is_new;   -- true: first arrival, process it; false: duplicate, skip
```

### Idempotency keys

```sql
CREATE TABLE idempotency_keys (
  user_id         bigint NOT NULL,
  key             uuid   NOT NULL,
  request_hash    text   NOT NULL,           -- hash of method + path + body
  status          text   NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  CONSTRAINT pk_idempotency_keys PRIMARY KEY (user_id, key)
);
```

If the same key arrives with the same hash, the stored response is returned; if it arrives with a different hash, an error is returned. Expired records are deleted by a scheduled job.

### Database-backed job queue

A reliable queue can be built without a separate message queue (RabbitMQ, SQS). The key is `SKIP LOCKED`: even when several workers run at the same time, no two workers take the same job.

```sql
CREATE TABLE jobs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  queue         text    NOT NULL,
  type          text    NOT NULL,
  payload       jsonb   NOT NULL,
  status        text    NOT NULL DEFAULT 'QUEUED'
                CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'DEAD')),
  attempts      integer NOT NULL DEFAULT 0,
  max_attempts  integer NOT NULL DEFAULT 5,
  run_after     timestamptz NOT NULL DEFAULT now(),
  locked_by     text,
  locked_at     timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_jobs__queue_run_after ON jobs (queue, run_after) WHERE status = 'QUEUED';

-- A worker claims a job
UPDATE jobs SET status = 'PROCESSING', locked_by = $1, locked_at = now(), attempts = attempts + 1
WHERE id = (
  SELECT id FROM jobs
  WHERE queue = $2 AND status = 'QUEUED' AND run_after <= now()
  ORDER BY run_after
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;
```

A failed job goes back to the queue with `run_after` pushed forward at increasing intervals (for example 10 s, 1 min, 10 min). Once `max_attempts` is exceeded, it becomes `DEAD`. Jobs stuck in `PROCESSING` for a long time (the worker crashed) are set back to `QUEUED` by a scheduled job.

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> PROCESSING: worker claims it (SKIP LOCKED)
    PROCESSING --> COMPLETED: success
    PROCESSING --> FAILED: error
    FAILED --> QUEUED: run_after pushed forward (10 s, 1 min, 10 min)
    FAILED --> DEAD: max_attempts exceeded
    PROCESSING --> QUEUED: worker crashed, scheduled job resets it
    COMPLETED --> [*]
    DEAD --> [*]
```

### Run-once guarantee for scheduled jobs

If the application runs on more than one instance, the scheduler on each instance triggers the same job. To make it run only once, a PostgreSQL advisory lock can be used:

```sql
SELECT pg_try_advisory_lock(hashtext('exchange-rates.fetch'));  -- runs if it returns true, skips if false
```

Alternatively, ShedLock (Java), go-redsync (Go) or a lock row in a database table is used.

## 10. Migration rules

Every change to the schema is a migration file. Migrations are ordered, live in the same repository as the code, and run in the same order in every environment (local, test, production).

### Core rules

- **A migration that has run is never changed.** If there is a mistake, a new migration is written to fix it. Migration tools keep a checksum of the files; a changed file causes errors or inconsistencies in other environments.
- **The file name carries order and a description:** `V20261120_0930__create_orders.sql` or `0007_add_status_to_orders.sql`. Timestamped names reduce conflicts when several developers add migrations at the same time.
- **A migration does one thing.** "Create the table, move the data, drop the old column" is three separate migrations.
- **Migrations are written idempotent where possible:** `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`.
- **Schema changes and large data updates are separated.** An operation that updates millions of rows is not done inside a migration but in a separate job that runs in batches.
- **Rollback is planned.** Every migration either has a "down" counterpart or a written reason why it cannot be rolled back. In production, rolling back usually means writing a new fixing migration rather than running "down".
- **The ORM's automatic schema generation is not used in production.** Tools like Hibernate `ddl-auto=update` and Prisma `db push` are only for trying things out locally.

### Safe and risky changes

| Change | Risk | Safe method |
| --- | --- | --- |
| New table | None | Directly |
| Adding a nullable column | None | Directly |
| Adding a `NOT NULL` column with a default | None on PostgreSQL 11+ | Directly |
| Adding an index | Locks writes | `CREATE INDEX CONCURRENTLY` (outside a transaction) |
| Adding an FK or `CHECK` | Scans and locks the whole table | First add with `NOT VALID`, then `VALIDATE CONSTRAINT` in a separate step |
| Making an existing column `NOT NULL` | Scans the whole table | First `CHECK (x IS NOT NULL) NOT VALID`, validate, then `SET NOT NULL` |
| Renaming a column | Running code uses the old name | Expand-contract (below) |
| Changing a column's type | The table is rewritten, code breaks | Expand-contract |
| Dropping a column or table | Running code may still be reading it | Remove the code first, drop it in the next release |

### Expand-contract: zero-downtime changes

When the application runs on several instances, old and new code run side by side for a while during a deploy. So renaming a column is not done in one step. Example: renaming `customers.name` to `full_name`.

```mermaid
flowchart LR
    S1["Expand<br/>add full_name"] --> S2["Write to both<br/>deploy"]
    S2 --> S3["Backfill old data<br/>in batches"]
    S3 --> S4["Read from the new one<br/>full_name only<br/>deploy"]
    S4 --> S5["Stop writing to the old one"]
    S5 --> S6["Contract<br/>drop name column"]
```

1. **Expand:** Add the new column: `ALTER TABLE customers ADD COLUMN full_name text;`
2. **Write to both:** Update the code to write to both `name` and `full_name`, and deploy.
3. **Backfill old data:** Copy the existing rows in batches: `UPDATE customers SET full_name = name WHERE full_name IS NULL AND id BETWEEN ...`
4. **Read from the new one:** Update the code to read only from `full_name`, and deploy.
5. **Stop writing to the old one:** The code now writes only to `full_name`.
6. **Contract:** In the next release, drop the old column: `ALTER TABLE customers DROP COLUMN name;`

Each step can be rolled back on its own; at no point does running code look for a column that does not exist (deploy side: [Configuration and Deployment](../../backend/configuration-and-deployment.md)).

### Locks and timeouts

Some `ALTER TABLE` commands lock the table, even if briefly. If a long-running query is on the table, the migration waits for it, and meanwhile every other query queues up behind the migration. To prevent this, migrations run with a short lock wait timeout:

```sql
SET lock_timeout = '5s';
SET statement_timeout = '60s';
ALTER TABLE orders ADD COLUMN tracking_code text;
```

If the lock cannot be acquired, the migration fails and is retried; that is better than the whole application stalling.

### Tools

| Ecosystem | Tool |
| --- | --- |
| Language-agnostic (plain SQL) | Flyway, Liquibase, golang-migrate, dbmate, Atlas |
| Java / Spring | Flyway or Liquibase |
| Go | golang-migrate, goose, Atlas |
| Node | Drizzle Kit, Prisma Migrate, Knex |

If the same database is used by applications written in more than one language, migrations are kept as plain SQL files in a shared folder and run as a separate step with a language-agnostic tool (Flyway, golang-migrate, dbmate). That way no single application owns the schema.

## 11. Queries and performance

Most performance problems come from a few familiar patterns. Measure instead of guessing: slow query logs and `pg_stat_statements` show which queries take the most time. (The application side of N+1, pagination and bulk updates: [Persistence and Query Performance](../../backend/persistence-and-queries.md).)

### N+1 queries

Fetching the customer of each order with a separate query in a 20-order list means 21 queries instead of 1. Lazy loading in ORMs makes this mistake invisible.

```sql
-- Wrong: for each order, inside a loop
SELECT * FROM customers WHERE id = $1;

-- Right: a single join
SELECT o.*, c.name AS customer_name
FROM orders o JOIN customers c ON c.id = o.customer_id
WHERE o.tenant_id = $1
ORDER BY o.created_at DESC LIMIT 20;

-- Or: the second query as a batch
SELECT id, name FROM customers WHERE id = ANY($1);
```

ORM equivalents: `JOIN FETCH` or `@EntityGraph` in Hibernate, `include` in Prisma, `with` in Drizzle. Logging the query count in the development environment catches N+1 early.

### Pagination

```sql
-- Offset: gets slower as pages advance; for page 10,000, 200,000 rows are read and thrown away
SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 200000;

-- Keyset (cursor): every page is equally fast
SELECT * FROM orders
WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

A total count (`COUNT(*)`) is expensive on large tables. If it is not needed, it is not computed; if it is needed, the filter is backed by an index or an approximate value is used.

### Reading EXPLAIN

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE tenant_id = 5 AND status = 'PENDING' ORDER BY created_at DESC LIMIT 20;
```

| Seen in the plan | Meaning | What to do |
| --- | --- | --- |
| `Seq Scan` on a large table | The whole table is read | Index on the filter columns |
| `Index Scan` / `Index Only Scan` | The index is used | Good; Index Only is even better |
| `Sort` with a high time | Sorting happens in memory or on disk | Add the `ORDER BY` columns to the index |
| `rows=10` estimated, `actual rows=500000` | Statistics are stale | `ANALYZE orders;` |
| `Nested Loop` with many rows | The join method is a poor fit | Index on the join column; statistics |
| High `Buffers: read` | Data is read from disk | A more selective index, fewer columns |

### Other rules

- **`SELECT *` is not used.** The needed columns are listed; large `text` and `jsonb` columns are not carried around needlessly, and a covering index can be used.
- **Transactions are kept short.** No HTTP calls, file operations or waiting on the user inside a transaction. Long transactions hold locks and prevent PostgreSQL from cleaning up old rows (vacuum).
- **Bulk operations are done in batches.** Updating a million rows in groups of 1,000–10,000 instead of a single `UPDATE` reduces lock time and replication lag.
- **The connection pool is sized correctly.** Every connection uses memory on the server. The number of application instances × pool size does not exceed the database's `max_connections`. With many instances, PgBouncer is put in between.
- **Read load can be separated.** Heavy reports can be routed to a read replica. A replica can lag a few seconds behind; "I wrote it and read it right away" scenarios read from the primary database.
- **Denormalization is done by measuring.** A frequently computed total (`orders.item_count`, `customers.lifetime_value`) can be kept as a column; but how it is kept up to date (same transaction, trigger or event) is written down explicitly.

## 12. End-to-end example schema: order system

The schema below shows how the rules in this guide are applied together: multi-tenant structure, all relationship types, explicitly named constraints, soft delete, optimistic locking and a price snapshot.

```mermaid
erDiagram
    tenants ||--o{ users : "owns"
    tenants ||--o{ user_settings : "owns"
    tenants ||--o{ customers : "owns"
    tenants ||--o{ categories : "owns"
    tenants ||--o{ products : "owns"
    tenants ||--o{ tags : "owns"
    tenants ||--o{ product_tags : "owns"
    tenants ||--o{ orders : "owns"
    tenants ||--o{ order_items : "owns"
    tenants ||--o{ comments : "owns"
    users |o--o{ users : "manages (manager_id)"
    users ||--o| user_settings : "has settings"
    categories |o--o{ categories : "parent of (parent_id)"
    categories ||--o{ products : "contains"
    products ||--o{ product_tags : "tagged with"
    tags ||--o{ product_tags : "applied to"
    customers ||--o{ orders : "places"
    users |o--o{ orders : "creates (created_by_user_id)"
    orders ||--o{ order_items : "contains"
    products ||--o{ order_items : "ordered as"
    users ||--o{ comments : "writes"
    orders |o--o{ comments : "commented on"
    products |o--o{ comments : "commented on"

    tenants {
        bigint id PK
    }
    users {
        bigint id PK
        bigint tenant_id FK
        bigint manager_id FK
    }
    user_settings {
        bigint user_id PK, FK
        bigint tenant_id FK
    }
    customers {
        bigint id PK
        bigint tenant_id FK
    }
    categories {
        bigint id PK
        bigint tenant_id FK
        bigint parent_id FK
    }
    products {
        bigint id PK
        bigint tenant_id FK
        bigint category_id FK
    }
    tags {
        bigint id PK
        bigint tenant_id FK
    }
    product_tags {
        bigint tenant_id PK, FK
        bigint product_id PK, FK
        bigint tag_id PK, FK
    }
    orders {
        bigint id PK
        bigint tenant_id FK
        bigint customer_id FK
        bigint created_by_user_id FK
    }
    order_items {
        bigint id PK
        bigint tenant_id FK
        bigint order_id FK
        bigint product_id FK
    }
    comments {
        bigint id PK
        bigint tenant_id FK
        bigint author_user_id FK
        bigint order_id FK
        bigint product_id FK
    }
```

| Table | Relationship type | Rule it shows |
| --- | --- | --- |
| `tenants` | Root | Tenant table |
| `users` → `user_settings` | 1-1 | The FK is also the PK |
| `users.manager_id` | Self-referencing | Organization hierarchy |
| `customers` → `orders` | 1-N | Tenant isolation with a composite FK |
| `categories.parent_id` | Self-referencing | Category tree |
| `products` ↔ `tags` | N-N | Pivot table |
| `orders` → `order_items` | 1-N | `RESTRICT`, price snapshot |
| `comments` | Polymorphic | One FK per target + `num_nonnulls` |

```sql
-- Tenant
CREATE TABLE tenants (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  name          text        NOT NULL,
  currency_code char(3)     NOT NULL DEFAULT 'TRY',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_tenants PRIMARY KEY (id)
);

-- Users (self-referencing: manager_id)
CREATE TABLE users (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  manager_id  bigint,
  email       text        NOT NULL,
  full_name   text        NOT NULL,
  role        text        NOT NULL DEFAULT 'MEMBER',
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT pk_users PRIMARY KEY (id),
  CONSTRAINT uq_users__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_users__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  -- ON DELETE SET NULL (column list) requires PostgreSQL 15+
  CONSTRAINT fk_users__manager_id FOREIGN KEY (tenant_id, manager_id)
    REFERENCES users (tenant_id, id) ON DELETE SET NULL (manager_id),
  CONSTRAINT ck_users__role CHECK (role IN ('OWNER', 'ADMIN', 'MANAGER', 'MEMBER')),
  CONSTRAINT ck_users__not_own_manager CHECK (manager_id <> id)
);
CREATE UNIQUE INDEX uq_users__email ON users (lower(email)) WHERE deleted_at IS NULL;
CREATE INDEX ix_users__tenant_id_manager_id ON users (tenant_id, manager_id);

-- 1-1: user settings
CREATE TABLE user_settings (
  user_id         bigint      NOT NULL,
  tenant_id       bigint      NOT NULL,
  locale          text        NOT NULL DEFAULT 'tr',
  timezone        text        NOT NULL DEFAULT 'Europe/Istanbul',
  is_email_opt_in boolean     NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_user_settings PRIMARY KEY (user_id),
  CONSTRAINT fk_user_settings__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_user_settings__user_id FOREIGN KEY (tenant_id, user_id)
    REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_user_settings__tenant_id_user_id ON user_settings (tenant_id, user_id);

-- Customers
CREATE TABLE customers (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  name        text        NOT NULL,
  email       text,
  phone       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CONSTRAINT pk_customers PRIMARY KEY (id),
  CONSTRAINT uq_customers__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_customers__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id)
);
CREATE INDEX ix_customers__tenant_id_name ON customers (tenant_id, name) WHERE deleted_at IS NULL;

-- Category tree (self-referencing)
CREATE TABLE categories (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  parent_id   bigint,
  name        text        NOT NULL,
  is_archived boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_categories PRIMARY KEY (id),
  CONSTRAINT uq_categories__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_categories__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_categories__parent_id FOREIGN KEY (tenant_id, parent_id)
    REFERENCES categories (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT ck_categories__not_own_parent CHECK (parent_id <> id)
);
CREATE UNIQUE INDEX uq_categories__tenant_id_parent_id_name
  ON categories (tenant_id, coalesce(parent_id, 0), lower(name));
CREATE INDEX ix_categories__tenant_id_parent_id ON categories (tenant_id, parent_id);

-- Products
CREATE TABLE products (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id     bigint        NOT NULL,
  category_id   bigint        NOT NULL,
  sku           text          NOT NULL,
  name          text          NOT NULL,
  price_amount  numeric(15,2) NOT NULL,
  currency_code char(3)       NOT NULL,
  stock_quantity integer      NOT NULL DEFAULT 0,
  is_active     boolean       NOT NULL DEFAULT true,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_products PRIMARY KEY (id),
  CONSTRAINT uq_products__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_products__tenant_id_sku UNIQUE (tenant_id, sku),
  CONSTRAINT fk_products__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_products__category_id FOREIGN KEY (tenant_id, category_id)
    REFERENCES categories (tenant_id, id),
  CONSTRAINT ck_products__price_non_negative CHECK (price_amount >= 0),
  CONSTRAINT ck_products__stock_non_negative CHECK (stock_quantity >= 0)
);
CREATE INDEX ix_products__tenant_id_category_id ON products (tenant_id, category_id);

-- N-N: product tags
CREATE TABLE tags (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  name        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_tags PRIMARY KEY (id),
  CONSTRAINT uq_tags__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT uq_tags__tenant_id_name UNIQUE (tenant_id, name),
  CONSTRAINT fk_tags__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id)
);

CREATE TABLE product_tags (
  tenant_id   bigint      NOT NULL,
  product_id  bigint      NOT NULL,
  tag_id      bigint      NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_product_tags PRIMARY KEY (tenant_id, product_id, tag_id),
  CONSTRAINT fk_product_tags__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_product_tags__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_product_tags__tag_id FOREIGN KEY (tenant_id, tag_id)
    REFERENCES tags (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_product_tags__tenant_id_tag_id ON product_tags (tenant_id, tag_id);

-- Orders (1-N, tenant isolation with a composite FK, optimistic locking)
CREATE TABLE orders (
  id            bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id     bigint        NOT NULL,
  customer_id   bigint        NOT NULL,
  created_by_user_id bigint,
  status        text          NOT NULL DEFAULT 'DRAFT',
  total_amount  numeric(15,2) NOT NULL DEFAULT 0,
  currency_code char(3)       NOT NULL,
  delivery_date date,
  note          text,
  version       integer       NOT NULL DEFAULT 1,
  confirmed_at  timestamptz,
  shipped_at    timestamptz,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CONSTRAINT pk_orders PRIMARY KEY (id),
  CONSTRAINT uq_orders__tenant_id_id UNIQUE (tenant_id, id),
  CONSTRAINT fk_orders__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_orders__customer_id FOREIGN KEY (tenant_id, customer_id)
    REFERENCES customers (tenant_id, id),
  -- ON DELETE SET NULL (column list) requires PostgreSQL 15+
  CONSTRAINT fk_orders__created_by_user_id FOREIGN KEY (tenant_id, created_by_user_id)
    REFERENCES users (tenant_id, id) ON DELETE SET NULL (created_by_user_id),
  CONSTRAINT ck_orders__status CHECK (status IN ('DRAFT', 'CONFIRMED', 'SHIPPED', 'CANCELLED')),
  CONSTRAINT ck_orders__total_non_negative CHECK (total_amount >= 0),
  CONSTRAINT ck_orders__shipped_after_confirmed
    CHECK (shipped_at IS NULL OR (confirmed_at IS NOT NULL AND shipped_at >= confirmed_at))
);
CREATE INDEX ix_orders__tenant_id_status_created_at
  ON orders (tenant_id, status, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX ix_orders__tenant_id_customer_id ON orders (tenant_id, customer_id);
CREATE INDEX ix_orders__tenant_id_created_by_user_id ON orders (tenant_id, created_by_user_id);

-- Order items (price and name snapshot)
CREATE TABLE order_items (
  id                bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id         bigint        NOT NULL,
  order_id          bigint        NOT NULL,
  product_id        bigint        NOT NULL,
  product_name      text          NOT NULL,      -- name at order time
  unit_price_amount numeric(15,2) NOT NULL,      -- price at order time
  quantity          integer       NOT NULL,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT pk_order_items PRIMARY KEY (id),
  CONSTRAINT fk_order_items__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  -- RESTRICT: orders are financial records; they are soft-deleted, never hard-deleted
  CONSTRAINT fk_order_items__order_id FOREIGN KEY (tenant_id, order_id)
    REFERENCES orders (tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT fk_order_items__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id),
  CONSTRAINT uq_order_items__tenant_id_order_id_product_id UNIQUE (tenant_id, order_id, product_id),
  CONSTRAINT ck_order_items__quantity_positive CHECK (quantity > 0),
  CONSTRAINT ck_order_items__price_non_negative CHECK (unit_price_amount >= 0)
);
CREATE INDEX ix_order_items__tenant_id_product_id ON order_items (tenant_id, product_id);

-- Polymorphic: comments on an order or a product
CREATE TABLE comments (
  id          bigint GENERATED ALWAYS AS IDENTITY,
  tenant_id   bigint      NOT NULL,
  author_user_id bigint   NOT NULL,
  order_id    bigint,
  product_id  bigint,
  body        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_comments PRIMARY KEY (id),
  CONSTRAINT fk_comments__tenant_id FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  CONSTRAINT fk_comments__author_user_id FOREIGN KEY (tenant_id, author_user_id)
    REFERENCES users (tenant_id, id),
  CONSTRAINT fk_comments__order_id FOREIGN KEY (tenant_id, order_id)
    REFERENCES orders (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_comments__product_id FOREIGN KEY (tenant_id, product_id)
    REFERENCES products (tenant_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_comments__exactly_one_target CHECK (num_nonnulls(order_id, product_id) = 1),
  CONSTRAINT ck_comments__body_length CHECK (char_length(body) BETWEEN 1 AND 2000)
);
CREATE INDEX ix_comments__tenant_id_author_user_id ON comments (tenant_id, author_user_id);
CREATE INDEX ix_comments__tenant_id_order_id ON comments (tenant_id, order_id) WHERE order_id IS NOT NULL;
CREATE INDEX ix_comments__tenant_id_product_id ON comments (tenant_id, product_id) WHERE product_id IS NOT NULL;
```

## 13. Anti-patterns and checklist

### Anti-patterns

| Wrong | Why it hurts | Right |
| --- | --- | --- |
| `float` / `double` for money | Rounding errors | `numeric(15,2)` + currency |
| `timestamp` (without time zone) | The same value can point to different moments | `timestamptz`, UTC |
| Numeric code for a status (`status = 3`) | Whoever reads the data cannot understand it | `text` + `CHECK` |
| No constraints, "the application checks it" | Data coming in by another path gets in unchecked | `NOT NULL`, `UNIQUE`, `CHECK`, FK |
| No index on an FK column | Joins and deletes scan the whole table | An index on every FK column |
| Auto-generated constraint names | Migrations have to guess the name | Names with `fk_`, `uq_`, `ck_`, `ix_`, `ex_` prefixes |
| Comma-separated list column (`tag_ids = '3,7,9'`) | Cannot be queried, no FK possible | Pivot table |
| Repeating columns `col1`, `col2`, `col3` | A new value needs a new column | Separate rows, separate table |
| Putting everything into `jsonb` | No constraints, hard to index, unclear schema | Queried fields as columns |
| Entity-Attribute-Value table (`key`, `value`) | Types and constraints are lost, queries get complicated | Real columns or `jsonb` |
| Plain `UNIQUE` with soft delete | A deleted record's value cannot be reused | Partial unique index |
| `ON DELETE CASCADE` on financial records | History is lost | `RESTRICT` + soft delete |
| Order referencing the product price | The old order changes when the price changes | Copy the price at order time |
| Editing a migration that has run | Environments drift apart | A new migration |
| ORM automatic schema in production | Uncontrolled, irreversible changes | Versioned migrations |
| Renaming a column in one step | Running code breaks | Expand-contract |
| Locking `CREATE INDEX` in production | Writes stop | `CREATE INDEX CONCURRENTLY` |
| HTTP call inside a transaction | Locks are held for a long time | Call first, then a short transaction; or an outbox |
| Writing the `tenant_id` filter by hand in multi-tenant tables | One day it gets forgotten | ORM filter or RLS |

### New table checklist

**Naming**

- [ ] The table name is plural and snake_case.
- [ ] Column names are singular, snake_case and consistent with the other tables in the project.
- [ ] FK columns are `<singular_table>_id`; multiple references to the same table describe the role.
- [ ] All constraints and indexes are named explicitly.

**Types and standard columns**

- [ ] The PK strategy matches the project.
- [ ] Money is `numeric` + currency; time is `timestamptz`; calendar dates are `date`.
- [ ] `created_at` and `updated_at` exist.
- [ ] `version`, `deleted_at`, `created_by_user_id`, `tenant_id` are added where needed.
- [ ] For every nullable column, the meaning of "no value" is clear.

**Relationships and integrity**

- [ ] The relationship type is built with the right pattern (`UNIQUE` for 1-1, a pivot for N-N).
- [ ] The `ON DELETE` behavior of every FK is chosen deliberately.
- [ ] Business rules are protected with `CHECK` (positive amount, valid status, date order).
- [ ] Uniqueness rules are protected with `UNIQUE` or a partial unique index.
- [ ] If multi-tenant, cross-tenant links are blocked with a composite FK or RLS.

**Indexes and performance**

- [ ] Every FK column has an index.
- [ ] The 2–3 most frequent queries on this table are written down and indexes are added for them.
- [ ] How the table will grow has been thought through (archiving, partitioning, cleanup job).

**Migration**

- [ ] The change is in a versioned migration file.
- [ ] The lock risk in production has been assessed (`CONCURRENTLY`, `NOT VALID`, `lock_timeout`).
- [ ] The rollback path is written down.
- [ ] Seed or test data is updated.

### References

- [PostgreSQL Documentation](https://www.postgresql.org/docs/current/) — data types, constraints, index types, RLS
- [Use The Index, Luke!](https://use-the-index-luke.com/) — how indexes work, language-agnostic
- [PostgreSQL Wiki: Don't Do This](https://wiki.postgresql.org/wiki/Don't_Do_This) — common PostgreSQL-specific mistakes
- [Refactoring Databases (Ambler & Sadalage)](https://martinfowler.com/books/refactoringDatabases.html) — expand-contract and safe schema changes

## Related documents

- [Persistence and Query Performance](../../backend/persistence-and-queries.md): the application side of N+1, pagination and bulk updates
- [REST API Design Guide](../../api/rest/rest-api-design.md): the error format that constraint errors are returned in
- [API Vulnerabilities](../../security/api-vulnerabilities.md): missing tenant filter
- [Async Jobs, Schedulers and Messaging](../../backend/async-jobs-and-messaging.md): the application side of outbox, inbox and jobs
- [Configuration and Deployment](../../backend/configuration-and-deployment.md): backward-compatible migrations and deploys
