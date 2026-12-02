-- Spec 001, T028: the release switch for this feature (research R11).
-- Off in production until the product owner approves Foundation (plan step
-- 14); locally and on previews every feature is on whatever this says.
-- Flipping it: docs/runbooks/release-switches.md.

insert into platform.release_switches (feature, enabled_in_production)
values ('foundation', false)
on conflict (feature) do nothing;
