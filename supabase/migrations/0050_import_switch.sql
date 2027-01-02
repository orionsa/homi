-- The release switch for importing past months from Google Sheets (spec 015, T001), off.
-- Nothing is visible in production until the product owner turns it on. Its tables come in T003.
insert into platform.release_switches (feature) values ('import') on conflict do nothing;
