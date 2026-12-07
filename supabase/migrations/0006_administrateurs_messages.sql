-- 0006 : plusieurs administrateurs par école (nommés par le fondateur) et rôle de l'interlocuteur dans les messages.

-- Le fondateur = administrateur actif qui a créé l'école.
create or replace function app.is_founder(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_in(s) = 'school_admin', false)
    and exists (select 1 from public.schools where id = s and created_by = auth.uid());
$$;

-- Nommer un professeur administrateur, ou lui retirer ce rôle (il redevient professeur).
create or replace function public.set_member_role(member uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.school_members%rowtype; sname text;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if new_role not in ('school_admin', 'teacher') then raise exception 'role_invalide'; end if;
  select * into m from public.school_members where id = member;
  if not found then raise exception 'membre_introuvable'; end if;
  if not app.is_founder(m.school_id) then raise exception 'reserve_au_fondateur'; end if;
  if m.user_id = auth.uid() then raise exception 'action_sur_soi'; end if;
  if m.status <> 'active' or m.role not in ('teacher', 'school_admin') or m.role = new_role then raise exception 'role_invalide'; end if;
  update public.school_members set role = new_role where id = member;
  select name into sname from public.schools where id = m.school_id;
  perform app.audit(m.school_id, 'role', 'school_members', member::text, jsonb_build_object('user', m.user_id, 'role', new_role));
  perform app.notify(m.user_id, m.school_id, 'ecole', case when new_role = 'school_admin' then 'Vous êtes administrateur' else 'Vous êtes de nouveau professeur' end, sname, '#/accueil');
end $$;

-- Ajouter un administrateur à partir de l'e-mail de son compte (le compte doit déjà exister).
create or replace function public.add_school_admin(school uuid, admin_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid; m public.school_members%rowtype; sname text; mid uuid;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if not app.is_founder(school) then raise exception 'reserve_au_fondateur'; end if;
  select id into who from auth.users where lower(email) = lower(trim(admin_email));
  if who is null then raise exception 'compte_introuvable'; end if;
  if who = auth.uid() then raise exception 'action_sur_soi'; end if;
  select * into m from public.school_members where school_id = school and user_id = who;
  if found then
    if m.role = 'school_admin' and m.status = 'active' then return; end if;
    if m.role not in ('teacher', 'school_admin') then raise exception 'deja_membre'; end if;
    update public.school_members set role = 'school_admin', status = 'active' where id = m.id;
    mid := m.id;
  else
    insert into public.school_members (school_id, user_id, role, status) values (school, who, 'school_admin', 'active') returning id into mid;
  end if;
  select name into sname from public.schools where id = school;
  perform app.audit(school, 'role', 'school_members', mid::text, jsonb_build_object('user', who, 'role', 'school_admin'));
  perform app.notify(who, school, 'ecole', 'Vous êtes administrateur', sname, '#/accueil');
end $$;

-- Rôle (et précision utile) de l'interlocuteur de chaque conversation : Parent de …, Élève · classe, Professeur · matières.
create or replace function public.conversation_peers(school uuid) returns table (conversation_id uuid, user_id uuid, role text, detail text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select c.id, o.uid, m.role,
    case m.role
      when 'parent' then 'Parent' || coalesce((select ' de ' || string_agg(sp.full_name, ', ' order by sp.full_name)
        from public.parent_links l join public.profiles sp on sp.id = l.student_id
        where l.school_id = school and l.parent_id = o.uid and l.status = 'active'), '')
      when 'student' then 'Élève' || coalesce((select ' · ' || string_agg(cl.name, ', ' order by cl.name)
        from public.class_members x join public.classes cl on cl.id = x.class_id
        where x.school_id = school and x.student_id = o.uid), '')
      when 'teacher' then 'Professeur' || coalesce((select ' · ' || string_agg(distinct s.name, ', ')
        from public.teacher_assignments t join public.subjects s on s.id = t.subject_id
        where t.school_id = school and t.teacher_id = o.uid), '')
      else 'Administration' end,
    p.avatar_path
  from public.conversations c
  cross join lateral (select case when c.member_a = auth.uid() then c.member_b else c.member_a end as uid) o
  join public.school_members m on m.school_id = c.school_id and m.user_id = o.uid
  join public.profiles p on p.id = o.uid
  where c.school_id = school and app.is_member(school) and auth.uid() in (c.member_a, c.member_b);
$$;

-- La notification d'un message précise qui écrit : « Message de Marie (Parent de Jean) ».
create or replace function app.after_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype; r text; lbl text;
begin
  update public.conversations set last_message_at = now() where id = new.conversation_id returning * into c;
  select m.role into r from public.school_members m where m.school_id = c.school_id and m.user_id = new.sender_id;
  lbl := case r
    when 'parent' then 'Parent' || coalesce((select ' de ' || string_agg(sp.full_name, ', ' order by sp.full_name)
      from public.parent_links l join public.profiles sp on sp.id = l.student_id
      where l.school_id = c.school_id and l.parent_id = new.sender_id and l.status = 'active'), '')
    when 'student' then 'Élève'
    when 'teacher' then 'Professeur'
    when 'school_admin' then 'Administration'
    else null end;
  perform app.notify(case when c.member_a = new.sender_id then c.member_b else c.member_a end, c.school_id, 'message',
    'Message de ' || coalesce((select full_name from public.profiles where id = new.sender_id), '') || coalesce(' (' || lbl || ')', ''),
    coalesce(nullif(new.body, ''), new.attachment_name), '#/messages/' || c.id);
  return new;
end $$;

revoke execute on function public.set_member_role(uuid, text), public.add_school_admin(uuid, text), public.conversation_peers(uuid) from public, anon;
grant execute on function public.set_member_role(uuid, text), public.add_school_admin(uuid, text), public.conversation_peers(uuid) to authenticated;
