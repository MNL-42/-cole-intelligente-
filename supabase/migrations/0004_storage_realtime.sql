-- Stockage des fichiers et temps réel.

insert into storage.buckets (id, name, public, file_size_limit)
values ('school-files', 'school-files', false, 26214400)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy school_files_read on storage.objects for select to authenticated
  using (bucket_id = 'school-files' and app.can_read_file(name));
create policy school_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'school-files' and app.can_write_file(name));
create policy school_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'school-files' and app.can_delete_file(name));

create policy branding_read on storage.objects for select to authenticated
  using (bucket_id = 'branding' and app.is_admin(app.to_uuid(split_part(name, '/', 1))));
create policy branding_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and app.is_admin(app.to_uuid(split_part(name, '/', 1))));
create policy branding_delete on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and app.is_admin(app.to_uuid(split_part(name, '/', 1))));

alter publication supabase_realtime add table public.messages, public.sos_messages, public.sos_requests, public.notifications;
