---
title: Link Tables with Foreign Keys to Stable IDs, Not Mutable Text
impact: HIGH
impactDescription: Prevents silent orphaned rows, broken joins, and PII duplication
tags: foreign-key, relationships, referential-integrity, primary-key, schema, pii
---

## Link Tables with Foreign Keys to Stable IDs, Not Mutable Text

Relate rows through a foreign key to the parent's primary key (`bigint` identity or `uuid`), never by copying or matching a mutable text value such as an email or name. Text values change, collide, and differ in casing, and Postgres cannot enforce integrity on a relationship it does not know exists.

**Incorrect (relationship by copied email/name):**

```sql
create table profiles (
  id bigint generated always as identity primary key,
  email text,
  full_name text
);

-- Child copies the parent's email and name instead of its ID
create table orders (
  id bigint generated always as identity primary key,
  customer_email text,       -- no constraint links this to profiles
  customer_name text,        -- PII duplicated into every order
  total numeric(10,2)
);

select o.* from orders o
join profiles p on p.email = o.customer_email;

-- User changes their email: every past order silently disappears from the join
update profiles set email = 'new@example.com' where email = 'old@example.com';
-- 'Old@Example.com' vs 'old@example.com' fail to match; two "Alex Smith" rows collide
-- Deleting a profile leaves orphaned orders; no cascade, no error
-- Typos insert orders for customers that never existed
```

**Correct (foreign key to a stable primary key):**

```sql
create table profiles (
  id bigint generated always as identity primary key,
  email text not null unique,
  full_name text
);

create table orders (
  id bigint generated always as identity primary key,
  customer_id bigint not null references profiles (id) on delete cascade,
  total numeric(10,2)
);

create index orders_customer_id_idx on orders (customer_id);

select o.*, p.email, p.full_name
from orders o
join profiles p on p.id = o.customer_id;

-- Email/name updates touch one row; every order still joins correctly
-- Inserting an unknown customer_id fails; deleting a profile cascades (or restrict/set null)
-- PII lives in one table, so it can be updated, protected, or erased in one place
```

In Supabase, user-owned tables should reference `auth.users (id)` (a `uuid`) directly, or a parent table's primary key that does, and RLS policies should compare `auth.uid()` to that column, never to an email:

```sql
create table notes (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text
);
```

Pick the `on delete` action deliberately (`cascade`, `restrict`, or `set null`). Store a text snapshot (e.g. the shipping name on an invoice) only when you intend a historical copy, and still keep the foreign key alongside it. Always index the foreign key column (see `schema-foreign-key-indexes`).

Reference: [Foreign Keys](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK)
