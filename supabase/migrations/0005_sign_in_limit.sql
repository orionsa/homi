-- Spec 001, T031: Homi's own limit on failed password sign-ins (AC-7.8,
-- FR-048; decision #44).
--
-- After 5 failed password sign-ins for one email within 15 minutes, further
-- attempts for that email are refused until those failures are 15 minutes
-- old. Supabase's own limit can't do this for Homi: it counts the address of
-- the caller, which is Homi's server on Vercel, not the person.
--
-- Only a hash of the email is stored (SHA-256 of the trimmed, lower-cased
-- address, computed by the app), never the email itself. Unknown emails are
-- counted the same way as real ones, so the limit never reveals who has an
-- account. Rows are never updated or deleted; production has no password
-- sign-in, so the table only grows when test logins are mistyped.
--
-- A signed-out visitor (database role `anon`) can't read or write the table;
-- it can only call the two functions below.

create table platform.sign_in_failures (
  id bigint generated always as identity primary key,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  failed_at timestamptz not null default now()
);

create index sign_in_failures_email_recent on platform.sign_in_failures (email_hash, failed_at);

alter table platform.sign_in_failures enable row level security;
revoke all on platform.sign_in_failures from anon, authenticated, service_role;

-- Whether sign-in for this email hash is refused right now.
create function platform.sign_in_blocked(email_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) >= 5
  from platform.sign_in_failures as f
  where f.email_hash = sign_in_blocked.email_hash
    and f.failed_at > now() - interval '15 minutes';
$$;

-- Records one failed password sign-in for this email hash.
create function platform.record_sign_in_failure(email_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into platform.sign_in_failures (email_hash)
  values (record_sign_in_failure.email_hash);
$$;

-- The visitor needs to reach the schema to call them. Every platform table
-- already refuses `anon`, and its other functions are either trigger
-- functions (which can't be called directly), closed to `anon`, or a helper
-- that reads only what it's given (row_house_id).
grant usage on schema platform to anon;

revoke all on function platform.sign_in_blocked(text) from public;
revoke all on function platform.record_sign_in_failure(text) from public;
grant execute on function platform.sign_in_blocked(text) to anon;
grant execute on function platform.record_sign_in_failure(text) to anon;
