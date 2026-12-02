begin;

create table public.repository_folders (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  parent_id uuid,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  creado_por uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (firm_id, id),
  foreign key (firm_id, parent_id)
    references public.repository_folders(firm_id, id) on delete restrict
);
create index repository_folders_parent_idx on public.repository_folders(firm_id, parent_id, nombre);

create table public.repository_files (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  folder_id uuid not null,
  nombre text not null check (length(btrim(nombre)) between 1 and 255),
  creado_por uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (firm_id, id),
  foreign key (firm_id, folder_id)
    references public.repository_folders(firm_id, id) on delete restrict
);
create index repository_files_folder_idx on public.repository_files(firm_id, folder_id, nombre);

create table public.repository_file_versions (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  file_id uuid not null,
  storage_path text not null unique,
  mime_type text not null,
  extension text not null,
  tamano_bytes bigint not null check (tamano_bytes > 0),
  subido_por uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (firm_id, file_id)
    references public.repository_files(firm_id, id) on delete cascade
);
create index repository_file_versions_file_idx on public.repository_file_versions(file_id, created_at desc);

alter table public.repository_folders enable row level security;
alter table public.repository_files enable row level security;
alter table public.repository_file_versions enable row level security;
revoke all on public.repository_folders, public.repository_files, public.repository_file_versions from anon, public;
grant select, insert, update, delete on public.repository_folders, public.repository_files, public.repository_file_versions to authenticated;

create policy repository_folders_read on public.repository_folders for select to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repository_folders_create on public.repository_folders for insert to authenticated
  with check (creado_por = auth.uid() and private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and (parent_id is null or exists(select 1 from public.repository_folders p where p.id=repository_folders.parent_id and p.firm_id=repository_folders.firm_id)));
create policy repository_folders_rename on public.repository_folders for update to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]))
  with check (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repository_folders_delete on public.repository_folders for delete to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and not exists(select 1 from public.repository_folders child where child.parent_id=repository_folders.id and child.firm_id=repository_folders.firm_id)
    and not exists(select 1 from public.repository_files f where f.folder_id=repository_folders.id and f.firm_id=repository_folders.firm_id));

create policy repository_files_read on public.repository_files for select to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repository_files_create on public.repository_files for insert to authenticated
  with check (creado_por=auth.uid() and private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and exists(select 1 from public.repository_folders f where f.id=repository_files.folder_id and f.firm_id=repository_files.firm_id));
create policy repository_files_rename on public.repository_files for update to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and (private.has_firm_role(firm_id, array['admin']::public.firm_role[]) or creado_por=auth.uid() or exists(select 1 from public.repository_file_versions v where v.file_id=repository_files.id and v.firm_id=repository_files.firm_id and v.subido_por=auth.uid())))
  with check (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repository_files_delete on public.repository_files for delete to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and (private.has_firm_role(firm_id, array['admin']::public.firm_role[]) or creado_por=auth.uid() or exists(select 1 from public.repository_file_versions v where v.file_id=repository_files.id and v.firm_id=repository_files.firm_id and v.subido_por=auth.uid())));

create policy repository_versions_read on public.repository_file_versions for select to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repository_versions_create on public.repository_file_versions for insert to authenticated
  with check (subido_por=auth.uid() and private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and exists(select 1 from public.repository_files f where f.id=repository_file_versions.file_id and f.firm_id=repository_file_versions.firm_id));
create policy repository_versions_delete on public.repository_file_versions for delete to authenticated
  using (private.has_firm_role(firm_id, array['admin','asociado_senior','abogado']::public.firm_role[])
    and (subido_por=auth.uid() or exists(select 1 from public.repository_files f where f.id=repository_file_versions.file_id and f.firm_id=repository_file_versions.firm_id and f.creado_por=auth.uid())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('repositorio', 'repositorio', false, 52428800,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public=false, file_size_limit=52428800,
  allowed_mime_types=excluded.allowed_mime_types;

create policy repositorio_objects_read on storage.objects for select to authenticated
  using (bucket_id='repositorio' and private.has_firm_role((storage.foldername(name))[1]::uuid,
    array['admin','asociado_senior','abogado']::public.firm_role[]));
create policy repositorio_objects_upload on storage.objects for insert to authenticated
  with check (bucket_id='repositorio' and cardinality(storage.foldername(name))=2
    and private.has_firm_role((storage.foldername(name))[1]::uuid, array['admin','asociado_senior','abogado']::public.firm_role[])
    and exists(select 1 from public.repository_files f where f.id=(storage.foldername(name))[2]::uuid and f.firm_id=(storage.foldername(name))[1]::uuid));
create policy repositorio_objects_delete on storage.objects for delete to authenticated
  using (bucket_id='repositorio' and cardinality(storage.foldername(name))=2
    and private.has_firm_role((storage.foldername(name))[1]::uuid, array['admin','asociado_senior','abogado']::public.firm_role[])
    and exists(select 1 from public.repository_file_versions v join public.repository_files f on f.id=v.file_id and f.firm_id=v.firm_id
      where f.id=(storage.foldername(name))[2]::uuid and f.firm_id=(storage.foldername(name))[1]::uuid
        and (private.has_firm_role(f.firm_id, array['admin']::public.firm_role[]) or f.creado_por=auth.uid() or v.subido_por=auth.uid())));

commit;
