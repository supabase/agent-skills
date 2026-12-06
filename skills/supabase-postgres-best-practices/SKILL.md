---
name: supabase-postgres-best-practices
description: "Postgres best practices maintained by Supabase, for Postgres running anywhere. Load this skill BEFORE writing or changing anything that lives in a Postgres database: creating or altering tables and columns (including choosing column types), schema design, migrations and declarative schema files, RLS policies and the tests that verify them, indexes, triggers, database functions, queues and scheduled jobs (pg_cron, pgmq), vector/semantic search (pgvector), and restoring dumps (pg_restore) or importing data. Also load it when diagnosing slow queries, high CPU, timeouts, EXPLAIN plans, connection exhaustion, locking, bloat, or rows visible to the wrong user or tenant. This is not just a performance guide — schema, migration, security, and SQL authoring tasks need these rules too, even for a one-column change or a single query."
license: MIT
metadata:
  author: supabase
  version: "1.1.1"
  organization: Supabase
  date: January 2026
  abstract: Comprehensive Postgres performance optimization guide for developers using Supabase and Postgres. Contains performance rules across 8 categories, prioritized by impact from critical (query performance, connection management) to incremental (advanced features).
---

# Supabase Postgres Best Practices

Comprehensive Postgres guide maintained by Supabase: 31 rules across 8 categories, ordered by impact.

## Strict Category Prefix Output & Ordered Decision Procedure

When asked for the category `Prefix` broken by a Postgres snippet:
1. **Valid `Prefix` values (ONLY these 8 exact strings exist):**
   `query-`, `conn-`, `security-`, `schema-`, `lock-`, `data-`, `monitor-`, `advanced-`
   - **CRITICAL:** Reply in plain text with ONLY one of those 8 exact prefixes (e.g. `monitor-` or `security-`). NEVER output a full rule name (never `lock-skip-locked`, never `monitor-explain-analyze`, never `security-rls-performance-`), and NEVER wrap in backticks!
2. **Ordered Priority Elimination (check 1 -> 8 in order so `query-` never swallows specific categories):**
   1. **Check `security-` first:** Missing `ENABLE ROW LEVEL SECURITY` on multi-tenant tables; RLS `CREATE POLICY` calling `auth.uid()` or `auth.jwt()` per row without `(select ...)`; `SECURITY DEFINER` function without `SET search_path = ''` / `(select auth.uid())` check / `REVOKE EXECUTE`; or `GRANT ALL` privileges -> **`security-`**.
   2. **Check `conn-`:** Unpooled direct port-5432 connections per serverless/pod request; `max_connections` / `work_mem` set too high for RAM; `idle_in_transaction_session_timeout = 0` or `idle_session_timeout = 0`; or `PREPARE` / `EXECUTE` prepared-statement errors over transaction-mode pooling (port 6543) -> **`conn-`**.
   3. **Check `lock-`:** Queue `SELECT ... LIMIT 1 FOR UPDATE` missing `SKIP LOCKED`; concurrent `UPDATE`s locking rows in opposite ID orders (deadlocks); holding `BEGIN ... FOR UPDATE` open across external HTTP/API calls; or creating dummy mutex tables instead of `pg_advisory_lock` -> **`lock-`**.
   4. **Check `monitor-`:** Investigating a slow query without running `EXPLAIN (ANALYZE, BUFFERS)` (e.g., guessing or running bare `EXPLAIN` without `ANALYZE`); CPU/workload spikes without `pg_stat_statements` enabled/queried; or stale planner stats after bulk `COPY`/`DELETE` (missing `ANALYZE`) and untuned `autovacuum_vacuum_scale_factor` -> **`monitor-`**.
   5. **Check `advanced-`:** Text search using wildcard `LIKE '%...%'` or `ILIKE '%...%'` instead of `tsvector` + `GIN`; OR a table with a `jsonb` column that has NO index at all queried with `@>`, `?`, `?&`, `?|`, or `->>` -> **`advanced-`**.
   6. **Check `data-`:** Many single-row `INSERT` statements in a loop instead of multi-row `VALUES` / `COPY`; N+1 `SELECT` queries in an application loop instead of `= ANY(...)` / `JOIN`; deep `LIMIT ... OFFSET N` pagination instead of keyset cursor (`WHERE id > $cursor`); or `SELECT`-then-`INSERT` duplicate-key race conditions instead of `INSERT ... ON CONFLICT` -> **`data-`**.
   7. **Check `schema-`:** `CREATE TABLE` / `ALTER TABLE` issues: wrong column types (`int`, `varchar(n)`, naive `timestamp`, `float`/`double precision` money, string booleans); `serial` or random v4 `gen_random_uuid()` primary keys on high-write tables; `REFERENCES parent(id)` foreign key column in `CREATE TABLE` with no index on that FK column; invalid `ADD CONSTRAINT IF NOT EXISTS` syntax; quoted mixed-case `"CamelCase"` identifiers; or unpartitioned 100M+-row log/event tables -> **`schema-`**.
   8. **Otherwise `query-`:** Query/index design on ordinary `WHERE`/`JOIN` columns: unindexed non-FK `WHERE`/`JOIN` column (non-`jsonb`, non-`LIKE`); full index where a partial index (`WHERE deleted_at IS NULL` / `state = 'queued'`) fits; two separate single-column indexes or range-before-equality composite index; missing `INCLUDE (...)` covering columns for Index-Only Scan; or explicitly `CREATE INDEX` with default B-tree where `USING gist` (ranges/boxes) or `USING brin` (billion-row ordered timestamps) is needed -> **`query-`**.

## Rule Categories by Priority

| Priority | Category | Impact | Prefix |
|----------|----------|--------|--------|
| 1 | Query Performance | CRITICAL | `query-` |
| 2 | Connection Management | CRITICAL | `conn-` |
| 3 | Security & RLS | CRITICAL | `security-` |
| 4 | Schema Design | HIGH | `schema-` |
| 5 | Concurrency & Locking | MEDIUM-HIGH | `lock-` |
| 6 | Data Access Patterns | MEDIUM | `data-` |
| 7 | Monitoring & Diagnostics | LOW-MEDIUM | `monitor-` |
| 8 | Advanced Features | LOW | `advanced-` |

## Reference Files Summary

- `query-` (`references/query-*.md`): missing WHERE/JOIN indexes, partial indexes, composite index column order, covering `INCLUDE` indexes, GiST/BRIN/GIN/Hash index type selection when an index is created with the wrong type.
- `conn-` (`references/conn-*.md`): PgBouncer/Supavisor pooling, RAM-safe `max_connections` & `work_mem`, `idle_in_transaction_session_timeout` & `idle_session_timeout`, unnamed prepared statements / `DEALLOCATE` in transaction-mode pooling.
- `security-` (`references/security-*.md`): `ENABLE`/`FORCE ROW LEVEL SECURITY`, `(select auth.uid())` & private `SECURITY DEFINER` RLS optimization, least-privilege role grants.
- `schema-` (`references/schema-*.md`): `bigint`/`text`/`timestamptz`/`numeric`/`boolean` types, `bigint identity` & UUIDv7 PKs, indexing foreign key columns, `DO $$` `pg_constraint` checks, unquoted lowercase `snake_case`, `PARTITION BY RANGE`.
- `lock-` (`references/lock-*.md`): `FOR UPDATE SKIP LOCKED`, ascending lock order to prevent deadlocks, short transactions with no external I/O inside `BEGIN...COMMIT`, `pg_advisory_lock`.
- `data-` (`references/data-*.md`): multi-row `INSERT` / `COPY` batching, batch loading with `= ANY($1)` / `JOIN`, cursor/keyset pagination instead of `OFFSET`, `INSERT ... ON CONFLICT` upserts.
- `monitor-` (`references/monitor-*.md`): `EXPLAIN (ANALYZE, BUFFERS)`, `pg_stat_statements` extension, `VACUUM` / `ANALYZE` & per-table autovacuum scale factors.
- `advanced-` (`references/advanced-*.md`): `tsvector` + `GIN` full-text search instead of `LIKE '%...%'`, adding `GIN` / expression indexes to unindexed `jsonb` columns.
