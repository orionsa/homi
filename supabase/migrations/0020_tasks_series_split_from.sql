-- Spec 007, T019 (review fix): which series a "from now on" split came from.
--
-- "From now on" ends a series the day before and starts a new one (research
-- R5). A later "from now on" on an earlier date must reach every series split
-- off after it, so each new series records the one it came from. Existing
-- series get none (null); in production nothing has been split yet, since
-- tasks are still switched off there.
alter table tasks.series
  add column split_from uuid,
  add constraint series_split_from_fkey
    foreign key (house_id, split_from) references tasks.series (house_id, id);

create index series_by_split_from on tasks.series (split_from) where split_from is not null;
