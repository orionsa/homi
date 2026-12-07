-- Spec 002, T006: the private `photos` bucket for member photos and house
-- cover photos (data-model.md "Storage"; research R9; decision #57).
--
-- Paths: <house id>/members/<member id>/<random id>.<webp|jpg>
--        <house id>/house/<random id>.<webp|jpg>
-- The bucket itself refuses files over 300 KB and anything but WebP and JPEG.
-- Photos are never changed or deleted (a new photo is a new file), like every
-- soft delete in Homi.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 307200, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---- Reading a path ----------------------------------------------------------------

-- The house a photo path belongs to, or null if the path isn't one of ours.
create function identity.photo_house(object_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
declare
  parts text[] := string_to_array(object_name, '/');
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  file_pattern constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$';
begin
  if parts[1] !~ uuid_pattern then
    return null;
  end if;
  if (cardinality(parts) = 3 and parts[2] = 'house' and parts[3] ~ file_pattern)
     or (cardinality(parts) = 4 and parts[2] = 'members' and parts[3] ~ uuid_pattern
         and parts[4] ~ file_pattern) then
    return parts[1]::uuid;
  end if;
  return null;
end;
$$;

-- Members of the photo's house may see it.
create function identity.may_read_photo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(platform.is_member_of(identity.photo_house(object_name)), false);
$$;

-- Any member uploads the house's cover. A member uploads their own photo;
-- an admin uploads a kid's.
create function identity.may_upload_photo(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  house uuid := identity.photo_house(object_name);
  parts text[] := string_to_array(object_name, '/');
begin
  if house is null or not platform.is_member_of(house) then
    return false;
  end if;
  if parts[2] = 'house' then
    return true;
  end if;
  return exists (
    select 1 from identity.members m
    where m.id = parts[3]::uuid and m.house_id = house
      and m.removed_at is null and m.deleted_at is null
      and (m.user_id = auth.uid() or (m.role = 'kid' and identity.is_admin_of(house)))
  );
end;
$$;

revoke all on function identity.photo_house(text) from public;
revoke all on function identity.may_read_photo(text) from public;
revoke all on function identity.may_upload_photo(text) from public;
grant execute on function identity.photo_house(text) to authenticated;
grant execute on function identity.may_read_photo(text) to authenticated;
grant execute on function identity.may_upload_photo(text) to authenticated;

-- ---- Storage rules for the bucket ------------------------------------------------

create policy photos_read on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and identity.may_read_photo(name));

create policy photos_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and identity.may_upload_photo(name));

-- No update or delete rule: photos are only ever added.
