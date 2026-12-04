-- Spec 001, T026: Supabase Cron calls the app's `heartbeat` job every 10
-- minutes (research R16; architecture.md "Scheduled jobs"). It proves the job
-- wiring before later specs need it, and the database activity keeps the free
-- projects from pausing.
--
-- The app's address and secrets come from Supabase Vault, set once per
-- project by the product owner (accounts-setup.md, part 4.6). They are never
-- stored in the repository:
--   homi_app_url        the app's address, without a trailing slash
--   homi_job_secret     the same value as the app's JOB_SECRET setting
--   homi_vercel_bypass  test project only: Vercel's "Protection Bypass for
--                       Automation" secret, which gets the call past the
--                       sign-in that protects every test address
-- Until the first two are set (locally they never are), the schedule runs
-- but sends nothing.
--
-- Calls are sent in the background by pg_net. To see how recent calls went:
--   select created, status_code, error_msg from net._http_response
--   order by created desc limit 10;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Sends one job call to the app. Returns pg_net's request id, or null when
-- the Vault settings above aren't there yet. Only the database owner (which
-- runs the schedule) may call it: it reads secrets.
create function platform.call_job(job text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  job_secret text;
  bypass text;
  headers jsonb;
begin
  if job is null or job !~ '^[a-z][a-z0-9-]*$' then
    raise exception 'Not a job name: %', job;
  end if;

  select decrypted_secret into app_url
    from vault.decrypted_secrets where name = 'homi_app_url';
  select decrypted_secret into job_secret
    from vault.decrypted_secrets where name = 'homi_job_secret';
  select decrypted_secret into bypass
    from vault.decrypted_secrets where name = 'homi_vercel_bypass';

  if app_url is null or job_secret is null then
    return null;
  end if;

  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || job_secret
  );
  if bypass is not null then
    headers := headers || jsonb_build_object('x-vercel-protection-bypass', bypass);
  end if;

  return net.http_post(
    url := rtrim(app_url, '/') || '/api/jobs/' || job,
    body := '{}'::jsonb,
    headers := headers,
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function platform.call_job(text) from public, anon, authenticated, service_role;

-- Scheduling by name replaces an existing schedule of the same name, so this
-- is safe to apply again.
select cron.schedule('heartbeat', '*/10 * * * *', $$select platform.call_job('heartbeat')$$);
