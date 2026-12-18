-- Spec 008, T006: one browser used by two accounts (found in the T001–T005 review).
--
-- A device's address is unique among devices that are on, across everyone
-- (0021, push_subscriptions_endpoint_once). When a second person signs in on
-- the same browser and allows notifications, the browser hands Homi the same
-- subscription the first person saved. The own-member rules stop the second
-- person from seeing or turning off the first person's row, so registering
-- would fail on the unique address.
--
-- This function turns the other person's row off, so the device follows
-- whoever allowed notifications last. Its own checks:
-- - the caller is an active member with a login;
-- - they hold the same subscription: the address *and* both of its keys.
--   The keys come from the browser that holds the subscription (the `auth`
--   key is the browser's secret), so nobody can turn off someone else's
--   device by knowing its address alone.
-- Answers how many rows were turned off (0 or 1).
create function notifications.take_over_device(device_endpoint text, device_p256dh text, device_auth text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := platform.current_member_id();
  changed integer;
begin
  if caller is null then
    raise exception 'Only a member can register a device'
      using errcode = 'insufficient_privilege';
  end if;
  update notifications.push_subscriptions s
  set deleted_at = now()
  where s.endpoint = device_endpoint
    and s.p256dh = device_p256dh
    and s.auth = device_auth
    and s.member_id <> caller
    and s.deleted_at is null;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke all on function notifications.take_over_device(text, text, text) from public;
grant execute on function notifications.take_over_device(text, text, text) to authenticated;
