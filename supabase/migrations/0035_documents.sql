-- Spec 010, T001: the documents schema (specs/010-documents-renewals/data-model.md;
-- research R1, R2, R6, R7, R11).
--
-- Two household tables, each set up with platform.enable_household_table
-- (house isolation, audit columns and log, soft delete, no hard delete):
-- the house's documents (things that expire), and the "remind me later"
-- snoozes on their renewal notifications. References to members and to
-- documents are composite keys on (house_id, id), so a row can never point
-- into another house (decision #61). The bill and the renewal task are
-- plain ids: they live in other modules' schemas (architecture, boundary
-- rule 2), and the module checks them.
--
-- Also here: the private `documents` bucket with its upload and read rules,
-- and the `documents` release switch, off. The schema isn't exposed through
-- Supabase's REST API (decision #34; supabase/config.toml). Nothing here is
-- visible in the app yet.

create schema documents;
grant usage on schema documents to authenticated, service_role;

-- ---- Rules shared by the tables ------------------------------------------------------

-- One line of text: 1–max characters, trimmed, inner spaces single (names,
-- car labels). The same rule as src/modules/documents/schemas.ts.
create function documents.is_line(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(value) between 1 and max_length
    and value = regexp_replace(btrim(value), '\s+', ' ', 'g');
$$;

-- Free text that may have several lines: 1–max characters, trimmed at both ends (notes).
create function documents.is_text(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(value) between 1 and max_length
    and value = regexp_replace(value, '^\s+|\s+$', '', 'g');
$$;

-- ---- Documents (R1, R2) ----------------------------------------------------------------

create table documents.documents (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  name text not null check (documents.is_line(name, 80)),
  type text not null
    check (type in ('insurance', 'warranty', 'car_test', 'licence', 'passport', 'id_card', 'other')),
  -- Whose it is: a member (kids included), or a car, or neither (AC-1.3).
  member_id uuid,
  car_label text check (car_label is null or documents.is_line(car_label, 40)),
  -- The last day it's valid, in the house's calendar.
  expires_on date not null,
  -- How many days before the expiry date the renewal task comes (AC-1.8).
  lead_days smallint not null default 30 check (lead_days between 1 and 180),
  notes text check (notes is null or documents.is_text(notes, 1000)),
  -- Its one file (R7): a path in the `documents` bucket, the original name
  -- for the download, and its size in bytes.
  file_path text check (char_length(file_path) <= 300),
  file_name text check (file_name is null or documents.is_line(file_name, 120)),
  file_size integer check (file_size between 1 and 3145728),
  -- A bill in finance.recurring_expenses; a plain id, checked by the module (R8).
  recurring_expense_id uuid,
  -- The task made for its latest renewal, and the expiry date it was made
  -- for (R2). A plain id: the task lives in tasks.
  renewal_task_id uuid,
  renewal_for date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  -- A member or a car, never both (AC-1.3).
  constraint one_owner_at_most check (member_id is null or car_label is null),
  -- A passport, an ID card or a driving licence never holds a file (AC-2.2).
  constraint no_file_on_id_documents check (
    type not in ('passport', 'id_card', 'licence') or file_path is null),
  -- The file's three columns go together.
  constraint file_together check (
    (file_path is null) = (file_name is null) and (file_path is null) = (file_size is null)),
  -- The file is under this house and this document.
  constraint file_belongs_here check (
    file_path is null
    or starts_with(file_path, house_id::text || '/documents/' || id::text || '/'))
);

-- The list and the renewals job.
create index documents_by_expiry
  on documents.documents (house_id, expires_on) where deleted_at is null;
-- A bill's documents.
create index documents_by_bill
  on documents.documents (house_id, recurring_expense_id)
  where deleted_at is null and recurring_expense_id is not null;
-- Filters and erasure.
create index documents_by_member on documents.documents (house_id, member_id);

-- ---- "Remind me later" (R6) ---------------------------------------------------------------

create table documents.renewal_snoozes (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references identity.houses (id),
  -- Who snoozed; the one person it comes back to.
  member_id uuid not null,
  document_id uuid not null,
  -- The renewal task; a plain id (it lives in tasks).
  task_id uuid not null,
  -- 09:00 house time, 1 or 7 days after the tap.
  remind_at timestamptz not null,
  -- When the job handled it, sent or not.
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references identity.members (id),
  updated_by uuid references identity.members (id),
  deleted_at timestamptz,
  deleted_by uuid references identity.members (id),
  unique (house_id, id),
  foreign key (house_id, member_id) references identity.members (house_id, id),
  foreign key (house_id, document_id) references documents.documents (house_id, id)
);

-- The job.
create index renewal_snoozes_due
  on documents.renewal_snoozes (remind_at) where sent_at is null and deleted_at is null;
-- One waiting snooze per person and task: a new tap soft-deletes the earlier one.
create unique index renewal_snoozes_one_waiting
  on documents.renewal_snoozes (member_id, task_id) where sent_at is null and deleted_at is null;

-- ---- The house rule, and only the person for snoozes ----------------------------------------

select platform.enable_household_table('documents.documents');
select platform.enable_household_table('documents.renewal_snoozes');

-- Restrictive: the house rule and this one must both allow it, as
-- notifications' own tables have (spec 008, R10). The job uses the service
-- role, which row-level security doesn't apply to.
create policy own_member_select on documents.renewal_snoozes
  as restrictive for select to authenticated
  using (member_id = platform.current_member_id());
create policy own_member_insert on documents.renewal_snoozes
  as restrictive for insert to authenticated
  with check (member_id = platform.current_member_id());
create policy own_member_update on documents.renewal_snoozes
  as restrictive for update to authenticated
  using (member_id = platform.current_member_id())
  with check (member_id = platform.current_member_id());

-- ---- Files: the private `documents` bucket (R7) ---------------------------------------------
--
-- Paths: <house id>/documents/<document id>/<random id>.<pdf|webp|jpg>
-- The bucket itself refuses files over 3 MB and anything but PDF, WebP and
-- JPEG. Files are only added (a new file is a new path); erasure removes
-- them with the service role. The tests of these rules come with T013.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 3145728,
        array['application/pdf', 'image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The house and document a file path belongs to, or nulls if the path isn't one of ours.
create function documents.file_owner(object_name text, out house_id uuid, out document_id uuid)
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[] := string_to_array(object_name, '/');
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  file_pattern constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|webp|jpg)$';
begin
  if cardinality(parts) = 4 and parts[1] ~ uuid_pattern and parts[2] = 'documents'
     and parts[3] ~ uuid_pattern and parts[4] ~ file_pattern then
    house_id := parts[1]::uuid;
    document_id := parts[3]::uuid;
  end if;
end;
$$;

-- An active member of the house adds a file to a live document there that
-- isn't an ID document (AC-2.2).
create function documents.may_upload_file(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner record := documents.file_owner(object_name);
begin
  if owner.house_id is null or not platform.is_member_of(owner.house_id) then
    return false;
  end if;
  return exists (
    select 1 from documents.documents d
    where d.house_id = owner.house_id and d.id = owner.document_id
      and d.deleted_at is null
      and d.type not in ('passport', 'id_card', 'licence')
  );
end;
$$;

-- An active member of the house reads a file only while it's the current
-- file of a live document (AC-2.3, AC-6.4): a replaced or removed file, or
-- a deleted document's, can't be read by anyone through the app.
create function documents.may_read_file(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner record := documents.file_owner(object_name);
begin
  if owner.house_id is null or not platform.is_member_of(owner.house_id) then
    return false;
  end if;
  return exists (
    select 1 from documents.documents d
    where d.house_id = owner.house_id and d.id = owner.document_id
      and d.deleted_at is null
      and d.file_path = object_name
  );
end;
$$;

revoke all on function documents.file_owner(text) from public;
revoke all on function documents.may_upload_file(text) from public;
revoke all on function documents.may_read_file(text) from public;
grant execute on function documents.file_owner(text) to authenticated;
grant execute on function documents.may_upload_file(text) to authenticated;
grant execute on function documents.may_read_file(text) to authenticated;

create policy documents_read on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and documents.may_read_file(name));

create policy documents_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and documents.may_upload_file(name));

-- No update or delete rule: files are only ever added.

-- ---- Release switch (R11) ---------------------------------------------------------

insert into platform.release_switches (feature) values ('documents') on conflict do nothing;
