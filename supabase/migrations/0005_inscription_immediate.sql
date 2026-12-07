-- Inscription immédiate.
-- * Un établissement créé est actif tout de suite (le super administrateur peut le suspendre).
-- * Élèves et parents entrent dans l'établissement dès leur inscription ; l'administration les place ensuite en classe.
-- * Les professeurs restent à valider d'un clic : ils voient la liste des membres et peuvent écrire aux élèves.

drop policy if exists members_insert on public.school_members;
create policy members_insert on public.school_members for insert to authenticated with check (
  app.is_super() or (user_id = auth.uid() and (
    (role in ('student', 'parent') and status in ('active', 'pending'))
    or (role = 'teacher' and status = 'pending'))));

-- Toute nouvelle adhésion exige un établissement actif (sauf pour le super administrateur).
create or replace function app.guard_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.school_id := old.school_id; new.user_id := old.user_id; new.email := old.email;
  else
    select email into new.email from auth.users where id = new.user_id;
    if auth.uid() is not null and not app.is_super()
       and not exists (select 1 from public.schools where id = new.school_id and status = 'active') then
      raise exception 'ecole_indisponible';
    end if;
  end if;
  return new;
end $$;

create or replace function public.request_school(school_name text, school_city text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if (select count(*) from public.schools where created_by = auth.uid()) >= 3 then raise exception 'trop_de_demandes'; end if;
  insert into public.schools (name, city, status, created_by) values (trim(school_name), trim(school_city), 'active', auth.uid()) returning id into sid;
  insert into public.school_members (school_id, user_id, role, status) values (sid, auth.uid(), 'school_admin', 'active');
  perform app.notify(user_id, sid, 'ecole', 'Nouvel établissement', trim(school_name), '#/super') from public.platform_admins;
  return sid;
end $$;

-- Données déjà en attente : on les active.
update public.schools set status = 'active' where status = 'pending';
update public.school_members set status = 'active' where status = 'pending' and role in ('student', 'parent');
