---
title: Count Before You Write — Safe UPDATE and DELETE
impact: HIGH
impactDescription: Prevents mass updates/deletes and silent result changes from tuning
tags: update, delete, safety, agents, tuning
---

## Count Before You Write — Safe UPDATE and DELETE

An UPDATE or DELETE without a verified scope is the fastest way to damage production data, and agents write them confidently. Before any write, count the rows with the exact same predicate, look at a sample, and declare how many rows you expect to affect. If the scope is ambiguous ("inactive customers", "old records"), stop and ask — do not guess a definition and write anyway.

**Incorrect (write first, discover the scope later):**

```sql
-- No WHERE, no count, no sample: every row is now "inactive"
update customers set status = 'inactive';

-- Ambiguous scope guessed silently: customers with order history are gone too
delete from customers where last_login_at < now() - interval '1 year';
```

**Correct (count, sample, declare, then write in a transaction):**

```sql
begin;

-- 1. Count with the exact same predicate as the write
select count(*) from customers
where last_login_at < now() - interval '1 year'
  and not exists (select 1 from orders o where o.customer_id = customers.id);

-- 2. Look at a sample of what will actually change
select id, email, last_login_at from customers
where last_login_at < now() - interval '1 year'
  and not exists (select 1 from orders o where o.customer_id = customers.id)
limit 20;

-- 3. Write only if the count matches the declared expectation
delete from customers
where last_login_at < now() - interval '1 year'
  and not exists (select 1 from orders o where o.customer_id = customers.id);
-- Check the affected row count equals step 1 before committing

commit; -- or rollback if the numbers disagree
```

Tuning follows the same rule: a faster query that returns different rows is a bug, not an optimization. Record row count and aggregates (count, sum) before and after, and only keep the change if they match exactly. If a filter, join, or sort column has no index, suggest the exact `CREATE INDEX` and wait for approval — never create it silently on production.

Reference: [UPDATE](https://www.postgresql.org/docs/current/sql-update.html), [DELETE](https://www.postgresql.org/docs/current/sql-delete.html)
