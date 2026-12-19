-- Spec 010, T002: renewal tasks (specs/010-documents-renewals/data-model.md,
-- "tasks.tasks (two new columns)"; research R3).
--
-- A renewal task is an ordinary to-do with two extra columns: the document
-- it renews (a plain id: documents live in another module's schema,
-- architecture boundary rule 2) and which words go before its title in
-- each person's language. Both are set together or not at all. Nothing
-- else in tasks changes, so every list, filter and notification treats a
-- renewal task as any other to-do.

alter table tasks.tasks
  add column renewal_document_id uuid,
  add column renewal_kind text check (renewal_kind in ('renew', 'car_test', 'warranty')),
  add constraint renewal_together check ((renewal_document_id is null) = (renewal_kind is null));

-- A document's past renewals.
create index tasks_by_renewal_document
  on tasks.tasks (house_id, renewal_document_id) where renewal_document_id is not null;
