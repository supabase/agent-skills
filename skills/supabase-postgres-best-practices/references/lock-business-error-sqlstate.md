---
title: Never Raise 40001 or 40P01 for Business Errors in RPC Functions
impact: MEDIUM-HIGH
impactDescription: Prevents infinite PostgREST retry loops, CPU spikes and stuck connections
tags: plpgsql, functions, rpc, postgrest, sqlstate, errors, optimistic-locking
---

## Never Raise 40001 or 40P01 for Business Errors in RPC Functions

A stale save or version conflict sounds like a serialization failure, but
PostgREST 14 treats SQLSTATE `40001` as transient and retries the whole
transaction. When the condition is deterministic, every retry fails the same
way, so the loop never ends: CPU climbs, the same error floods the logs and
connections stay busy until they are terminated. Leave `40001`
(`serialization_failure`) and `40P01` (`deadlock_detected`) to Postgres for real
concurrency failures.

**Incorrect (custom serialization_failure for a version conflict):**

```sql
create function save_note(p_note_id uuid, p_body text, p_expected_version int)
returns notes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  result public.notes;
begin
  update public.notes
  set body = p_body, version = version + 1
  where id = p_note_id and version = p_expected_version
  returning * into result;

  if not found then
    -- PostgREST retries this forever: the version will never match
    raise exception 'note was changed by someone else' using errcode = '40001';
  end if;

  return result;
end;
$$;
```

**Correct (default P0001, or a PostgREST status code):**

```sql
  if not found then
    -- P0001 by default: returned to the client once as HTTP 400, never retried
    raise exception 'note was changed by someone else';
  end if;
```

```sql
  if not found then
    -- PTxyz sets the HTTP status: this returns 409 Conflict
    raise sqlstate 'PT409' using message = 'note was changed by someone else';
  end if;
```

Find functions that raise these codes:

```sql
select n.nspname as schema, p.proname as function
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.prosrc ~ '40001|40P01|serialization_failure|deadlock_detected'
  and n.nspname not in ('pg_catalog', 'information_schema');
```

Fixing the function does not stop loops already running. Terminate them, or
restart the project:

```sql
select pid, state, query_start, query
from pg_stat_activity
where usename = 'authenticator'
order by query_start;

select pg_terminate_backend(<pid>);
```

PostgREST 17 no longer retries `40001`, but projects on earlier versions still do.

Reference:
[High CPU and infinite transaction retries](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b)
| [PostgREST errors](https://docs.postgrest.org/en/stable/references/errors.html)
