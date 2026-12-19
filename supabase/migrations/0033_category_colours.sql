-- Each category has a colour of its own (decision #91; the product owner,
-- 2026-12-19): the pie charts can only tell categories apart if no two share
-- a colour. There are 24 category colours (1–12 the member colours, 13–24
-- lighter ones, src/ui/category-colors.ts), so a house has at most 24
-- categories that aren't deleted (hidden ones count: they still show in past
-- months' charts).

-- ---- 24 colours -------------------------------------------------------------------

alter table finance.categories drop constraint categories_color_check;
alter table finance.categories
  add constraint categories_color_check check (color between 1 and 24);

-- ---- Existing duplicates get the first free colour --------------------------------

-- In each house, the first category with a colour (in the house's order)
-- keeps it; each later one with the same colour gets the lowest colour no
-- category of the house has. Every house started with Loans sharing Housing's
-- colour and Other sharing Bills', so this changes those two at least. An
-- ordinary audited update.
do $$
declare
  duplicate record;
  free smallint;
begin
  for duplicate in
    select c.id, c.house_id
    from (
      select id, house_id,
        row_number() over (partition by house_id, color order by sort_order, created_at, id) as nth
      from finance.categories
      where deleted_at is null
    ) c
    where c.nth > 1
    order by c.house_id
  loop
    select min(n)::smallint into free
    from generate_series(1, 24) as n
    where not exists (
      select 1 from finance.categories o
      where o.house_id = duplicate.house_id and o.deleted_at is null and o.color = n
    );
    if free is null then
      raise exception 'House % has more than 24 categories; delete some before this migration', duplicate.house_id;
    end if;
    update finance.categories set color = free where id = duplicate.id;
  end loop;
end;
$$;

-- ---- One colour per category -------------------------------------------------------

create unique index categories_color_once
  on finance.categories (house_id, color)
  where deleted_at is null;

-- ---- The starting list: 14 categories, 14 colours ----------------------------------

-- As in migration 0012, except Loans and Other get colours 13 and 14.
create or replace function finance.add_default_categories(house uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from finance.categories c where c.house_id = house) then
    return;
  end if;
  insert into finance.categories (house_id, default_key, emoji, color, sort_order)
  select house, d.default_key, d.emoji, d.color, d.sort_order
  from (values
    ('housing', '🏠', 1, 1),
    ('bills', '💡', 2, 2),
    ('supermarket', '🛒', 3, 3),
    ('food_out', '🍽️', 4, 4),
    ('car', '🚗', 5, 5),
    ('health', '🩺', 6, 6),
    ('kids_education', '🎒', 7, 7),
    ('home_maintenance', '🛠️', 8, 8),
    ('clothes', '👕', 9, 9),
    ('leisure', '🏖️', 10, 10),
    ('subscriptions', '📺', 11, 11),
    ('gifts_events', '🎁', 12, 12),
    ('loans', '🏦', 13, 13),
    ('other', '📦', 14, 14)
  ) as d(default_key, emoji, color, sort_order);
end;
$$;
