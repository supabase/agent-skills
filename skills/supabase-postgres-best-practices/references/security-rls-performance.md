---
title: Optimize RLS Policies for Performance
impact: HIGH
impactDescription: 5-10x faster RLS queries with proper patterns
tags: rls, performance, security, optimization
---

## Optimize RLS Policies for Performance

Poorly written RLS policies can cause severe performance issues. Use subqueries and indexes strategically.

**Incorrect (function called for every row):**

```sql
create policy orders_policy on orders
  using (auth.uid() = user_id);  -- auth.uid() called per row!

-- With 1M rows, auth.uid() is called 1M times
```

**Correct (wrap functions in SELECT):**

```sql
create policy orders_policy on orders
  using ((select auth.uid()) = user_id);  -- Called once, cached

-- 100x+ faster on large tables
```

Use security definer functions for complex checks:

`SECURITY DEFINER` functions run with the function owner's privileges. That owner can bypass RLS on tables where it has that privilege. Keep the helper in a non-exposed schema and check the caller's identity with `auth.uid()`. Grant `EXECUTE` to each role that evaluates the policy and revoke it from other application roles.

```sql
-- Create helper function in a private schema
create or replace function private.is_team_member(team_id bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members as membership
    where membership.team_id = $1
      and membership.user_id = (select auth.uid())
  );
$$;

-- The policy caller needs EXECUTE even though the function runs as its owner.
revoke execute on function private.is_team_member(bigint) from PUBLIC, anon, authenticated, service_role;
grant execute on function private.is_team_member(bigint) to authenticated;

-- team_id comes from each candidate row. Index team_members (team_id, user_id).
create policy team_orders_policy on orders
  to authenticated
  using (private.is_team_member(team_id));
```

Always add indexes on columns used in RLS policies:

```sql
create index orders_user_id_idx on orders (user_id);
```

Reference: [RLS Performance](https://supabase.com/docs/guides/database/postgres/row-level-security#rls-performance-recommendations)
