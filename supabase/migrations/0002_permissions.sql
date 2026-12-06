-- Fonctions de permission (schéma « app », non exposé par l'API) puis règles RLS.

create or replace function app.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- Rôle de l'utilisateur courant : adhésion active dans une école active.
create or replace function app.role_in(s uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.school_members m
  join public.schools sc on sc.id = m.school_id
  where m.school_id = s and m.user_id = auth.uid() and m.status = 'active' and sc.status = 'active';
$$;

create or replace function app.is_member(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.role_in(s) is not null;
$$;
create or replace function app.is_admin(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_in(s) = 'school_admin', false);
$$;
create or replace function app.is_staff(s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_in(s) in ('teacher', 'school_admin'), false);
$$;

create or replace function app.teaches_class(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_assignments t
    where t.class_id = c and t.teacher_id = auth.uid() and app.role_in(t.school_id) = 'teacher');
$$;
create or replace function app.teaches(c uuid, sub uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_assignments t
    where t.class_id = c and t.subject_id = sub and t.teacher_id = auth.uid() and app.role_in(t.school_id) = 'teacher');
$$;
create or replace function app.in_class(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m
    where m.class_id = c and m.student_id = auth.uid() and app.role_in(m.school_id) = 'student');
$$;
create or replace function app.is_parent_of(child uuid, s uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.role_in(s) = 'parent' and exists (select 1 from public.parent_links l
    join public.school_members m on m.school_id = l.school_id and m.user_id = l.student_id and m.status = 'active'
    where l.school_id = s and l.parent_id = auth.uid() and l.student_id = child and l.status = 'active');
$$;
create or replace function app.parent_in_class(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m
    where m.class_id = c and app.is_parent_of(m.student_id, m.school_id));
$$;
-- Peut gérer un contenu pédagogique : l'administration, ou le professeur de la classe et de la matière.
create or replace function app.can_teach_content(s uuid, c uuid, sub uuid, teacher uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_admin(s) or (teacher = auth.uid() and app.role_in(s) = 'teacher' and app.teaches(c, sub));
$$;

create or replace function app.can_view_course(course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.courses c where c.id = course and (
    app.is_admin(c.school_id)
    or (c.teacher_id = auth.uid() and app.is_staff(c.school_id))
    or app.teaches_class(c.class_id)
    or (c.published and (app.in_class(c.class_id) or app.parent_in_class(c.class_id)))));
$$;
create or replace function app.can_edit_course(course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.courses c where c.id = course
    and app.can_teach_content(c.school_id, c.class_id, c.subject_id, c.teacher_id));
$$;
create or replace function app.can_view_lesson(lesson uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lessons l where l.id = lesson and app.can_view_course(l.course_id));
$$;

create or replace function app.can_view_resource_row(s uuid, owner uuid, vis text, c uuid, lesson uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_member(s) and (
    owner = auth.uid() or app.is_admin(s)
    or ((lesson is null or app.can_view_lesson(lesson)) and (
      vis = 'school'
      or (vis = 'staff' and app.is_staff(s))
      or (vis = 'class' and (app.teaches_class(c) or app.in_class(c) or app.parent_in_class(c))))));
$$;
create or replace function app.can_view_resource(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resources x where x.id = r
    and app.can_view_resource_row(x.school_id, x.owner_id, x.visibility, x.class_id, x.lesson_id));
$$;

create or replace function app.can_view_assignment(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a and (
    app.is_admin(x.school_id)
    or (x.teacher_id = auth.uid() and app.is_staff(x.school_id))
    or app.teaches_class(x.class_id)
    or (x.published and (app.in_class(x.class_id) or app.parent_in_class(x.class_id)))));
$$;
create or replace function app.can_manage_assignment(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a
    and app.can_teach_content(x.school_id, x.class_id, x.subject_id, x.teacher_id));
$$;
create or replace function app.can_submit_assignment(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.assignments x where x.id = a and x.published and app.in_class(x.class_id));
$$;

create or replace function app.can_view_quiz(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quizzes x where x.id = q and (
    app.is_admin(x.school_id)
    or (x.teacher_id = auth.uid() and app.is_staff(x.school_id))
    or app.teaches_class(x.class_id)
    or (x.published and (app.in_class(x.class_id) or app.parent_in_class(x.class_id)))));
$$;
create or replace function app.can_manage_quiz(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quizzes x where x.id = q
    and app.can_teach_content(x.school_id, x.class_id, x.subject_id, x.teacher_id));
$$;

-- Les questions ne sont lisibles par un élève qu'après avoir démarré le quiz (le chrono court).
create or replace function app.can_read_questions(q uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quizzes x where x.id = q and (
    app.is_admin(x.school_id)
    or (x.teacher_id = auth.uid() and app.is_staff(x.school_id))
    or app.teaches_class(x.class_id)
    or (x.published and app.in_class(x.class_id)
        and exists (select 1 from public.quiz_attempts t where t.quiz_id = x.id and t.student_id = auth.uid()))));
$$;

-- Le professeur choisi enseigne bien cette matière dans cette classe et son compte est actif.
create or replace function app.valid_teacher(s uuid, teacher uuid, c uuid, sub uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teacher_assignments t
    join public.school_members m on m.school_id = t.school_id and m.user_id = t.teacher_id and m.status = 'active'
    where t.school_id = s and t.teacher_id = teacher and t.class_id = c and t.subject_id = sub);
$$;

create or replace function app.is_sos_participant(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sos_requests x where x.id = r and (
    (x.student_id = auth.uid() and app.role_in(x.school_id) = 'student')
    or (x.teacher_id = auth.uid() and app.role_in(x.school_id) = 'teacher')));
$$;
create or replace function app.can_view_sos(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_sos_participant(r)
    or exists (select 1 from public.sos_requests x where x.id = r and app.is_admin(x.school_id));
$$;

-- Règles de communication : toujours à l'intérieur d'une même école.
create or replace function app.can_contact(s uuid, other uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  mine text := app.role_in(s);
  theirs text;
  sc public.schools%rowtype;
  student uuid; parent uuid; adult uuid;
begin
  if mine is null or other = auth.uid() then return false; end if;
  select role into theirs from public.school_members where school_id = s and user_id = other and status = 'active';
  if theirs is null then return false; end if;
  select * into sc from public.schools where id = s;
  if mine in ('teacher', 'school_admin') and theirs in ('teacher', 'school_admin') then return true; end if;
  -- Administration et élèves ou parents.
  if (mine = 'school_admin' and theirs in ('student', 'parent')) or (theirs = 'school_admin' and mine in ('student', 'parent')) then return true; end if;
  if (mine = 'student' and theirs = 'teacher') or (mine = 'teacher' and theirs = 'student') then
    if not sc.students_can_message then return false; end if;
    student := case when mine = 'student' then auth.uid() else other end;
    adult := case when mine = 'teacher' then auth.uid() else other end;
    return exists (select 1 from public.class_members c join public.teacher_assignments t on t.class_id = c.class_id
      where c.school_id = s and c.student_id = student and t.teacher_id = adult);
  end if;
  if (mine = 'parent' and theirs = 'teacher') or (mine = 'teacher' and theirs = 'parent') then
    if not sc.parents_can_message_teachers then return false; end if;
    adult := case when mine = 'teacher' then auth.uid() else other end;
    parent := case when mine = 'parent' then auth.uid() else other end;
    return exists (select 1 from public.parent_links l
      join public.class_members c on c.school_id = l.school_id and c.student_id = l.student_id
      join public.teacher_assignments t on t.class_id = c.class_id
      where l.school_id = s and l.parent_id = parent and l.status = 'active' and t.teacher_id = adult);
  end if;
  return false;
end $$;

create or replace function app.in_conversation(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations x where x.id = c
    and auth.uid() in (x.member_a, x.member_b) and app.is_member(x.school_id));
$$;
create or replace function app.can_post_in(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations x where x.id = c
    and auth.uid() in (x.member_a, x.member_b)
    and app.can_contact(x.school_id, case when x.member_a = auth.uid() then x.member_b else x.member_a end));
$$;

-- Qui peut voir le profil (nom, photo, téléphone) de qui.
create or replace function app.can_see_profile(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p = auth.uid() or app.is_super()
  or exists (select 1 from public.school_members t where t.user_id = p and (
       app.is_admin(t.school_id)
       or (app.role_in(t.school_id) = 'teacher' and t.status = 'active')
       or (app.is_member(t.school_id) and t.status = 'active' and t.role in ('teacher', 'school_admin'))
       or app.is_parent_of(p, t.school_id)))
  or exists (select 1 from public.conversations c where app.is_member(c.school_id)
       and ((c.member_a = auth.uid() and c.member_b = p) or (c.member_b = auth.uid() and c.member_a = p)));
$$;

-- Fichiers : chemin = école/genre/référence/auteur/nom
create or replace function app.to_uuid(t text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin return t::uuid; exception when others then return null; end $$;

create or replace function app.can_read_file(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  p text[] := string_to_array(path, '/');
  s uuid := app.to_uuid(p[1]); ref uuid := app.to_uuid(p[3]); who uuid := app.to_uuid(p[4]);
begin
  if s is null or who is null or not app.is_member(s) then return false; end if;
  if who = auth.uid() then return true; end if;
  case p[2]
    when 'resources' then return exists (select 1 from public.resources r where r.school_id = s and r.file_path = path and app.can_view_resource(r.id));
    when 'assignments' then return exists (select 1 from public.assignments a where a.school_id = s and a.attachment_path = path and app.can_view_assignment(a.id));
    when 'submissions' then return exists (select 1 from public.assignments a where a.id = ref and a.school_id = s)
      and (app.can_manage_assignment(ref) or app.is_parent_of(who, s));
    when 'corrections' then return exists (select 1 from public.submissions x where x.school_id = s and x.correction_path = path
      and ((x.student_id = auth.uid()) or app.is_parent_of(x.student_id, s) or app.can_manage_assignment(x.assignment_id)));
    when 'sos' then return exists (select 1 from public.sos_requests x where x.id = ref and x.school_id = s) and app.can_view_sos(ref);
    when 'messages' then return exists (select 1 from public.conversations x where x.id = ref and x.school_id = s) and app.in_conversation(ref);
    when 'avatars' then return true;
    else return false;
  end case;
end $$;

create or replace function app.can_write_file(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  p text[] := string_to_array(path, '/');
  s uuid := app.to_uuid(p[1]); ref uuid := app.to_uuid(p[3]); who uuid := app.to_uuid(p[4]);
begin
  if s is null or array_length(p, 1) <> 5 or who is distinct from auth.uid() or not app.is_member(s) then return false; end if;
  case p[2]
    when 'resources', 'assignments', 'corrections' then return app.is_staff(s);
    when 'submissions' then return exists (select 1 from public.assignments a where a.id = ref and a.school_id = s) and app.can_submit_assignment(ref);
    when 'sos' then return exists (select 1 from public.sos_requests x where x.id = ref and x.school_id = s) and app.is_sos_participant(ref);
    when 'messages' then return exists (select 1 from public.conversations x where x.id = ref and x.school_id = s) and app.can_post_in(ref);
    when 'avatars' then return true;
    else return false;
  end case;
end $$;

-- Suppression d'un fichier : son auteur ou l'administration ; une copie corrigée reste en place.
create or replace function app.can_delete_file(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  p text[] := string_to_array(path, '/');
  s uuid := app.to_uuid(p[1]);
begin
  if s is null then return false; end if;
  if app.is_admin(s) then return true; end if;
  if app.to_uuid(p[4]) is distinct from auth.uid() or not app.is_member(s) then return false; end if;
  return not exists (select 1 from public.submissions x where x.school_id = s and x.file_path = path and x.graded_at is not null);
end $$;

revoke all on all functions in schema app from public;
grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

-- Aucune table n'est accessible sans connexion.
revoke all on all tables in schema public from anon;

do $$
declare t text;
begin
  foreach t in array array['profiles','platform_admins','schools','school_members','student_codes','classes','subjects','class_members',
    'teacher_assignments','courses','lessons','resources','favorites','reading_history','lesson_progress','sos_requests','sos_messages',
    'conversations','messages','assignments','submissions','quizzes','quiz_questions','quiz_keys','quiz_attempts','timetables',
    'announcements','notifications','parent_links','absences','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy profiles_read on public.profiles for select to authenticated using (app.can_see_profile(id));
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy platform_admins_read on public.platform_admins for select to authenticated using (user_id = auth.uid() or app.is_super());

create policy schools_read on public.schools for select to authenticated using (
  app.is_super() or exists (select 1 from public.school_members m where m.school_id = schools.id and m.user_id = auth.uid()));
create policy schools_insert on public.schools for insert to authenticated with check (app.is_super());
create policy schools_update on public.schools for update to authenticated using (app.is_super() or app.is_admin(id)) with check (app.is_super() or app.is_admin(id));
create policy schools_delete on public.schools for delete to authenticated using (app.is_super());

create policy members_read on public.school_members for select to authenticated using (
  user_id = auth.uid() or app.is_super() or app.is_admin(school_id) or (app.role_in(school_id) = 'teacher' and status = 'active'));
create policy members_insert on public.school_members for insert to authenticated with check (
  app.is_super() or (user_id = auth.uid() and status = 'pending' and role in ('student', 'teacher', 'parent')));
create policy members_update on public.school_members for update to authenticated
  using (app.is_super() or (app.is_admin(school_id) and role <> 'school_admin'))
  with check (app.is_super() or (app.is_admin(school_id) and role <> 'school_admin'));
-- Un compte actif se suspend, il ne se supprime pas (sinon ses cours et copies disparaîtraient).
create policy members_delete on public.school_members for delete to authenticated using (
  app.is_super() or (status = 'pending' and (user_id = auth.uid() or (app.is_admin(school_id) and role <> 'school_admin'))));

create policy codes_read on public.student_codes for select to authenticated using (
  (student_id = auth.uid() and app.is_member(school_id)) or app.is_admin(school_id));

create policy classes_read on public.classes for select to authenticated using (app.is_member(school_id));
create policy classes_write on public.classes for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy subjects_read on public.subjects for select to authenticated using (app.is_member(school_id));
create policy subjects_write on public.subjects for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy class_members_read on public.class_members for select to authenticated using (
  app.is_admin(school_id) or app.teaches_class(class_id) or (student_id = auth.uid() and app.is_member(school_id)) or app.is_parent_of(student_id, school_id));
create policy class_members_write on public.class_members for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy teacher_assignments_read on public.teacher_assignments for select to authenticated using (app.is_member(school_id));
create policy teacher_assignments_write on public.teacher_assignments for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy courses_read on public.courses for select to authenticated using (
  app.is_admin(school_id) or (teacher_id = auth.uid() and app.is_staff(school_id)) or app.teaches_class(class_id)
  or (published and (app.in_class(class_id) or app.parent_in_class(class_id))));
create policy courses_insert on public.courses for insert to authenticated with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy courses_update on public.courses for update to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id)) with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy courses_delete on public.courses for delete to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id));

create policy lessons_read on public.lessons for select to authenticated using (app.can_view_course(course_id));
create policy lessons_write on public.lessons for all to authenticated using (app.can_edit_course(course_id)) with check (app.can_edit_course(course_id));

create policy resources_read on public.resources for select to authenticated using (app.can_view_resource_row(school_id, owner_id, visibility, class_id, lesson_id));
create policy resources_insert on public.resources for insert to authenticated with check (
  owner_id = auth.uid() and (app.is_admin(school_id) or (app.role_in(school_id) = 'teacher'
    and (class_id is null or app.teaches_class(class_id))
    and (lesson_id is null or exists (select 1 from public.lessons l where l.id = lesson_id and app.can_edit_course(l.course_id)))))
  and (file_path is null or split_part(file_path, '/', 4) = auth.uid()::text));
create policy resources_update on public.resources for update to authenticated
  using ((owner_id = auth.uid() and app.is_staff(school_id)) or app.is_admin(school_id))
  with check (app.is_admin(school_id) or (owner_id = auth.uid() and app.is_staff(school_id) and (class_id is null or app.teaches_class(class_id))
    and (lesson_id is null or exists (select 1 from public.lessons l where l.id = lesson_id and app.can_edit_course(l.course_id)))
    and (file_path is null or split_part(file_path, '/', 4) = auth.uid()::text)));
create policy resources_delete on public.resources for delete to authenticated using ((owner_id = auth.uid() and app.is_staff(school_id)) or app.is_admin(school_id));

create policy favorites_own on public.favorites for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and app.can_view_resource(resource_id));
create policy history_own on public.reading_history for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and app.can_view_resource(resource_id));

create policy progress_read on public.lesson_progress for select to authenticated using (
  student_id = auth.uid() or app.is_admin(school_id) or app.is_parent_of(student_id, school_id)
  or exists (select 1 from public.lessons l where l.id = lesson_id and app.can_edit_course(l.course_id)));
create policy progress_insert on public.lesson_progress for insert to authenticated with check (
  student_id = auth.uid() and app.role_in(school_id) = 'student' and app.can_view_lesson(lesson_id));
create policy progress_delete on public.lesson_progress for delete to authenticated using (student_id = auth.uid());

create policy sos_read on public.sos_requests for select to authenticated using (
  (student_id = auth.uid() and app.role_in(school_id) = 'student') or (teacher_id = auth.uid() and app.role_in(school_id) = 'teacher') or app.is_admin(school_id));
create policy sos_insert on public.sos_requests for insert to authenticated with check (
  student_id = auth.uid() and status = 'pending' and app.role_in(school_id) = 'student' and app.in_class(class_id)
  and app.valid_teacher(school_id, teacher_id, class_id, subject_id));
create policy sos_update on public.sos_requests for update to authenticated
  using ((student_id = auth.uid() and app.role_in(school_id) = 'student') or (teacher_id = auth.uid() and app.role_in(school_id) = 'teacher'))
  with check (student_id = auth.uid() or teacher_id = auth.uid());

create policy sos_messages_read on public.sos_messages for select to authenticated using (app.can_view_sos(sos_id));
create policy sos_messages_insert on public.sos_messages for insert to authenticated with check (sender_id = auth.uid() and app.is_sos_participant(sos_id));

create policy conversations_read on public.conversations for select to authenticated using (auth.uid() in (member_a, member_b) and app.is_member(school_id));
create policy messages_read on public.messages for select to authenticated using (app.in_conversation(conversation_id));
create policy messages_insert on public.messages for insert to authenticated with check (sender_id = auth.uid() and read_at is null and app.can_post_in(conversation_id));

create policy assignments_read on public.assignments for select to authenticated using (
  app.is_admin(school_id) or (teacher_id = auth.uid() and app.is_staff(school_id)) or app.teaches_class(class_id)
  or (published and (app.in_class(class_id) or app.parent_in_class(class_id))));
create policy assignments_insert on public.assignments for insert to authenticated with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy assignments_update on public.assignments for update to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id)) with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy assignments_delete on public.assignments for delete to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id));

create policy submissions_read on public.submissions for select to authenticated using (
  (student_id = auth.uid() and app.is_member(school_id)) or app.can_manage_assignment(assignment_id) or app.is_parent_of(student_id, school_id));
create policy submissions_insert on public.submissions for insert to authenticated with check (
  (student_id = auth.uid() and app.can_submit_assignment(assignment_id)) or app.can_manage_assignment(assignment_id));
create policy submissions_update on public.submissions for update to authenticated
  using ((student_id = auth.uid() and graded_at is null and app.can_submit_assignment(assignment_id)) or app.can_manage_assignment(assignment_id))
  with check ((student_id = auth.uid() and app.can_submit_assignment(assignment_id)) or app.can_manage_assignment(assignment_id));
create policy submissions_delete on public.submissions for delete to authenticated using (app.can_manage_assignment(assignment_id));

create policy quizzes_read on public.quizzes for select to authenticated using (
  app.is_admin(school_id) or (teacher_id = auth.uid() and app.is_staff(school_id)) or app.teaches_class(class_id)
  or (published and (app.in_class(class_id) or app.parent_in_class(class_id))));
create policy quizzes_insert on public.quizzes for insert to authenticated with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy quizzes_update on public.quizzes for update to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id)) with check (app.can_teach_content(school_id, class_id, subject_id, teacher_id));
create policy quizzes_delete on public.quizzes for delete to authenticated using (app.can_teach_content(school_id, class_id, subject_id, teacher_id));

create policy questions_read on public.quiz_questions for select to authenticated using (app.can_read_questions(quiz_id));
create policy questions_write on public.quiz_questions for all to authenticated using (app.can_manage_quiz(quiz_id)) with check (app.can_manage_quiz(quiz_id));
create policy keys_manage on public.quiz_keys for all to authenticated
  using (exists (select 1 from public.quiz_questions q where q.id = question_id and app.can_manage_quiz(q.quiz_id)))
  with check (exists (select 1 from public.quiz_questions q where q.id = question_id and app.can_manage_quiz(q.quiz_id)));
create policy attempts_read on public.quiz_attempts for select to authenticated using (
  (student_id = auth.uid() and app.is_member(school_id)) or app.can_manage_quiz(quiz_id) or app.is_parent_of(student_id, school_id));
create policy attempts_delete on public.quiz_attempts for delete to authenticated using (app.can_manage_quiz(quiz_id));

create policy timetables_read on public.timetables for select to authenticated using (app.is_member(school_id));
create policy timetables_write on public.timetables for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));

create policy announcements_read on public.announcements for select to authenticated using (
  app.is_admin(school_id) or (author_id = auth.uid() and app.is_member(school_id))
  or (app.is_member(school_id)
    and (class_id is null or app.teaches_class(class_id) or app.in_class(class_id) or app.parent_in_class(class_id))
    and (audience = 'all' or (audience = 'students' and app.role_in(school_id) = 'student')
      or (audience = 'teachers' and app.role_in(school_id) = 'teacher') or (audience = 'parents' and app.role_in(school_id) = 'parent'))));
create policy announcements_insert on public.announcements for insert to authenticated with check (
  author_id = auth.uid() and (app.is_admin(school_id) or (app.role_in(school_id) = 'teacher' and class_id is not null and app.teaches_class(class_id))));
create policy announcements_delete on public.announcements for delete to authenticated using (app.is_admin(school_id) or (author_id = auth.uid() and app.is_staff(school_id)));

create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy parent_links_read on public.parent_links for select to authenticated using (
  app.is_admin(school_id) or ((parent_id = auth.uid() or student_id = auth.uid()) and app.is_member(school_id)));
create policy parent_links_write on public.parent_links for all to authenticated using (app.is_admin(school_id)) with check (app.is_admin(school_id));
create policy parent_links_cancel on public.parent_links for delete to authenticated using (parent_id = auth.uid() and status = 'pending');

create policy absences_read on public.absences for select to authenticated using (
  app.is_admin(school_id) or app.teaches_class(class_id) or (student_id = auth.uid() and app.is_member(school_id)) or app.is_parent_of(student_id, school_id));
create policy absences_insert on public.absences for insert to authenticated with check (
  recorded_by = auth.uid() and (app.is_admin(school_id) or app.teaches_class(class_id))
  and exists (select 1 from public.class_members c where c.class_id = absences.class_id and c.student_id = absences.student_id));
create policy absences_update on public.absences for update to authenticated using (app.is_admin(school_id) or app.teaches_class(class_id)) with check (app.is_admin(school_id) or app.teaches_class(class_id));
create policy absences_delete on public.absences for delete to authenticated using (app.is_admin(school_id) or app.teaches_class(class_id));

create policy audit_read on public.audit_logs for select to authenticated using (app.is_super() or (school_id is not null and app.is_admin(school_id)));
