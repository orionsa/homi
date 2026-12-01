-- What the app's database layer (src/lib/db/transaction.ts, T007) relies on:
-- the two roles it switches to and Supabase's auth.uid() function.
-- Proves the pgTAP setup works; the real database tests start in T013.
begin;
select plan(3);

select has_role('authenticated', 'role authenticated exists');
select has_role('service_role', 'role service_role exists');
select has_function('auth', 'uid', 'auth.uid() exists');

select * from finish();
rollback;
