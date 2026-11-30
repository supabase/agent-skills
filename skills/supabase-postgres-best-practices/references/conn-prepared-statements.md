---
title: Use Prepared Statements Correctly with Pooling
impact: HIGH
impactDescription: Avoid prepared statement conflicts in pooled environments
tags: prepared-statements, connection-pooling, transaction-mode
---

## Use Prepared Statements Correctly with Pooling

Prepared statements are tied to individual database connections. In transaction-mode pooling, connections are shared, causing conflicts.

**Incorrect (named prepared statements with transaction pooling):**

```sql
-- Named prepared statement
prepare get_user as select * from users where id = $1;

-- In transaction mode pooling, next request may get different connection
execute get_user(123);
-- ERROR: prepared statement "get_user" does not exist
```

**Correct (Supabase shared pooler in transaction mode):**

Use parameterized queries and disable prepared statements in the driver. For example, set `prepare: false` in Postgres.js or `statement_cache_size=0` in asyncpg.

For named prepared statements, use a direct connection or the shared pooler in session mode. SQL `PREPARE` and `EXECUTE` require the same database session. `DEALLOCATE` after execution does not keep the same connection across separate transactions.

Reference: [Prepared Statements with Pooling](https://supabase.com/docs/guides/database/connecting-to-postgres#transaction-mode-limitations)
