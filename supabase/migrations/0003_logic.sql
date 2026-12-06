-- Règles automatiques (déclencheurs) et opérations contrôlées par le serveur (RPC).

create or replace function app.notify(who uuid, s uuid, kind text, title text, body text, link text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, school_id, kind, title, body, link)
  select who, s, kind, title, left(body, 200), link where who is not null and who is distinct from auth.uid();
$$;

create or replace function app.audit(s uuid, action text, entity text, entity_id text, details jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (school_id, actor_id, action, entity, entity_id, details)
  values (s, auth.uid(), action, entity, entity_id, details);
$$;

create or replace function app.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.on_new_user();

-- Écoles : seul le super administrateur change le statut.
create or replace function app.guard_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not app.is_super() then
    new.status := old.status; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  if new.logo_path is not null and new.logo_path not like new.id::text || '/%' then
    raise exception 'logo_invalide';
  end if;
  new.id := old.id;
  return new;
end $$;
create trigger guard_school before update on public.schools for each row execute function app.guard_school();

create or replace function app.log_school() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then perform app.audit(new.id, 'creation', 'etablissement', new.id::text, jsonb_build_object('nom', new.name, 'statut', new.status));
  elsif tg_op = 'UPDATE' and new.status <> old.status then perform app.audit(new.id, 'statut', 'etablissement', new.id::text, jsonb_build_object('nom', new.name, 'avant', old.status, 'apres', new.status));
  elsif tg_op = 'DELETE' then perform app.audit(old.id, 'suppression', 'etablissement', old.id::text, jsonb_build_object('nom', old.name)); return old;
  end if;
  return new;
end $$;
create trigger log_school after insert or update or delete on public.schools for each row execute function app.log_school();

-- Adhésions : école et personne immuables, e-mail recopié depuis le compte.
create or replace function app.guard_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.school_id := old.school_id; new.user_id := old.user_id; new.email := old.email;
  else
    select email into new.email from auth.users where id = new.user_id;
    if auth.uid() is not null and not app.is_super() and new.status = 'pending'
       and not exists (select 1 from public.schools where id = new.school_id and status = 'active') then
      raise exception 'ecole_indisponible';
    end if;
  end if;
  return new;
end $$;
create trigger guard_member before insert or update on public.school_members for each row execute function app.guard_member();

create or replace function app.after_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sname text;
begin
  if tg_op = 'DELETE' then
    perform app.audit(old.school_id, 'retrait', 'membre', old.user_id::text, jsonb_build_object('role', old.role));
    return old;
  end if;
  if tg_op = 'UPDATE' and new.role <> old.role then
    delete from public.class_members where school_id = new.school_id and student_id = new.user_id;
    delete from public.teacher_assignments where school_id = new.school_id and teacher_id = new.user_id;
    delete from public.parent_links where school_id = new.school_id and (parent_id = new.user_id or student_id = new.user_id);
    delete from public.student_codes where school_id = new.school_id and student_id = new.user_id;
  end if;
  if new.role = 'student' and new.status = 'active' then
    insert into public.student_codes (school_id, student_id) values (new.school_id, new.user_id) on conflict do nothing;
  end if;
  select name into sname from public.schools where id = new.school_id;
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform app.notify(a.user_id, new.school_id, 'adhesion', 'Nouvelle demande d’inscription', coalesce((select full_name from public.profiles where id = new.user_id), ''), '#/gestion/membres')
      from public.school_members a where a.school_id = new.school_id and a.role = 'school_admin' and a.status = 'active';
    end if;
    perform app.audit(new.school_id, 'ajout', 'membre', new.user_id::text, jsonb_build_object('role', new.role, 'statut', new.status));
  elsif new.status <> old.status or new.role <> old.role then
    if new.status = 'active' and old.status <> 'active' then
      perform app.notify(new.user_id, new.school_id, 'adhesion', 'Inscription acceptée', sname, '#/accueil');
    end if;
    perform app.audit(new.school_id, 'modification', 'membre', new.user_id::text, jsonb_build_object('role', new.role, 'statut', new.status));
  end if;
  return new;
end $$;
create trigger after_member after insert or update or delete on public.school_members for each row execute function app.after_member();

create or replace function app.check_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'class_members' then
    if not exists (select 1 from public.school_members where school_id = new.school_id and user_id = new.student_id and role = 'student') then raise exception 'pas_un_eleve'; end if;
  elsif tg_table_name = 'teacher_assignments' then
    if not exists (select 1 from public.school_members where school_id = new.school_id and user_id = new.teacher_id and role = 'teacher') then raise exception 'pas_un_professeur'; end if;
  else
    if not exists (select 1 from public.school_members where school_id = new.school_id and user_id = new.parent_id and role = 'parent')
       or not exists (select 1 from public.school_members where school_id = new.school_id and user_id = new.student_id and role = 'student') then raise exception 'lien_invalide'; end if;
  end if;
  return new;
end $$;
create trigger check_role before insert or update on public.class_members for each row execute function app.check_role();
create trigger check_role before insert or update on public.teacher_assignments for each row execute function app.check_role();
create trigger check_role before insert or update on public.parent_links for each row execute function app.check_role();

create or replace function app.log_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform app.audit(r.school_id, lower(tg_op), tg_table_name, r.id::text, to_jsonb(r) - 'id' - 'school_id');
  if tg_table_name = 'parent_links' and tg_op <> 'DELETE' then
    if r.status = 'active' then
      perform app.notify(r.parent_id, r.school_id, 'parent', 'Enfant associé à votre compte', coalesce((select full_name from public.profiles where id = r.student_id), ''), '#/accueil');
    end if;
  end if;
  return r;
end $$;
create trigger log_link after insert or update or delete on public.teacher_assignments for each row execute function app.log_link();
create trigger log_link after insert or update or delete on public.parent_links for each row execute function app.log_link();

-- SOS
create or replace function app.guard_sos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 then
    new.school_id := old.school_id; new.student_id := old.student_id; new.teacher_id := old.teacher_id;
    new.class_id := old.class_id; new.subject_id := old.subject_id; new.description := old.description; new.created_at := old.created_at;
    if auth.uid() = old.student_id and new.status = 'in_progress' and old.status = 'pending' then new.status := old.status; end if;
  end if;
  if new.status <> old.status then
    new.updated_at := now();
    new.resolved_at := case when new.status = 'resolved' then now() end;
  end if;
  return new;
end $$;
create trigger guard_sos before update on public.sos_requests for each row execute function app.guard_sos();

create or replace function app.after_sos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.notify(new.teacher_id, new.school_id, 'sos', 'Nouvelle demande SOS', new.description, '#/sos/' || new.id);
  elsif new.status = 'resolved' and old.status <> 'resolved' then
    perform app.notify(case when auth.uid() = new.teacher_id then new.student_id else new.teacher_id end, new.school_id, 'sos', 'Demande SOS résolue', new.description, '#/sos/' || new.id);
  end if;
  return new;
end $$;
create trigger after_sos after insert or update on public.sos_requests for each row execute function app.after_sos();

create or replace function app.after_sos_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.sos_requests%rowtype;
begin
  select * into r from public.sos_requests where id = new.sos_id;
  update public.sos_requests set updated_at = now(),
    status = case when new.sender_id = r.teacher_id and r.status = 'pending' then 'in_progress'
                  when new.sender_id = r.student_id and r.status = 'resolved' then 'in_progress'
                  else r.status end
  where id = r.id;
  perform app.notify(case when new.sender_id = r.teacher_id then r.student_id else r.teacher_id end, r.school_id, 'sos', 'Réponse à une demande SOS', coalesce(nullif(new.body, ''), new.attachment_name), '#/sos/' || r.id);
  return new;
end $$;
create trigger after_sos_message after insert on public.sos_messages for each row execute function app.after_sos_message();

-- Messagerie : l'horodatage vient du serveur.
create or replace function app.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin new.created_at := now(); return new; end $$;
create trigger stamp before insert on public.messages for each row execute function app.stamp();
create trigger stamp before insert on public.sos_messages for each row execute function app.stamp();

create or replace function app.after_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.conversations%rowtype;
begin
  update public.conversations set last_message_at = now() where id = new.conversation_id returning * into c;
  perform app.notify(case when c.member_a = new.sender_id then c.member_b else c.member_a end, c.school_id, 'message',
    'Message de ' || coalesce((select full_name from public.profiles where id = new.sender_id), ''), coalesce(nullif(new.body, ''), new.attachment_name), '#/messages/' || c.id);
  return new;
end $$;
create trigger after_message after insert on public.messages for each row execute function app.after_message();

-- Devoirs : un élève ne peut jamais écrire sa note ; une copie corrigée est figée.
create or replace function app.guard_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assignments%rowtype;
begin
  if auth.uid() is null then return new; end if;
  select * into a from public.assignments where id = new.assignment_id;
  if tg_op = 'UPDATE' then
    new.assignment_id := old.assignment_id; new.student_id := old.student_id; new.school_id := old.school_id;
  end if;
  if not exists (select 1 from public.class_members where class_id = a.class_id and student_id = new.student_id) then raise exception 'eleve_hors_classe'; end if;
  if app.can_manage_assignment(new.assignment_id) then
    if tg_op = 'UPDATE' then
      new.body := old.body; new.file_path := old.file_path; new.file_name := old.file_name; new.submitted_at := old.submitted_at;
    else
      new.body := ''; new.file_path := null; new.file_name := null; new.submitted_at := null;
    end if;
    if new.score is not null and (new.score < 0 or new.score > a.max_score) then raise exception 'note_hors_bareme'; end if;
    if new.correction_path is not null and (tg_op = 'INSERT' or new.correction_path is distinct from old.correction_path)
       and split_part(new.correction_path, '/', 4) <> auth.uid()::text then raise exception 'fichier_invalide'; end if;
    if new.score is not null or new.feedback <> '' or new.correction_path is not null then
      new.graded_at := now(); new.graded_by := auth.uid();
    else new.graded_at := null; new.graded_by := null; end if;
  else
    if tg_op = 'UPDATE' and old.graded_at is not null then raise exception 'copie_deja_corrigee'; end if;
    new.score := null; new.feedback := ''; new.correction_path := null; new.correction_name := null; new.graded_at := null; new.graded_by := null;
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger guard_submission before insert or update on public.submissions for each row execute function app.guard_submission();

create or replace function app.after_submission() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.assignments%rowtype;
begin
  select * into a from public.assignments where id = new.assignment_id;
  if new.graded_at is not null and (tg_op = 'INSERT' or new.score is distinct from old.score or new.feedback <> old.feedback or new.correction_path is distinct from old.correction_path) then
    perform app.notify(new.student_id, new.school_id, 'note', 'Travail corrigé', a.title, '#/devoirs/' || a.id);
    perform app.notify(l.parent_id, new.school_id, 'note', 'Nouveau résultat pour votre enfant', a.title, '#/suivi/' || new.student_id)
    from public.parent_links l where l.school_id = new.school_id and l.student_id = new.student_id and l.status = 'active';
  elsif new.submitted_at is not null and new.graded_at is null and (tg_op = 'INSERT' or new.submitted_at is distinct from old.submitted_at) then
    perform app.notify(a.teacher_id, new.school_id, 'copie', 'Copie reçue', a.title, '#/devoirs/' || a.id);
  end if;
  return new;
end $$;
create trigger after_submission after insert or update on public.submissions for each row execute function app.after_submission();

create or replace function app.after_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    perform app.notify(c.student_id, new.school_id, 'devoir', case new.kind when 'devoir' then 'Nouveau devoir' when 'examen' then 'Examen annoncé' else 'Interrogation annoncée' end, new.title, '#/devoirs/' || new.id)
    from public.class_members c where c.class_id = new.class_id;
  end if;
  return new;
end $$;
create trigger after_assignment after insert or update on public.assignments for each row execute function app.after_assignment();

create or replace function app.after_announcement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.notify(m.user_id, new.school_id, 'annonce', new.title, new.body, '#/annonces')
  from public.school_members m
  where m.school_id = new.school_id and m.status = 'active'
    and (new.audience = 'all' or (new.audience = 'students' and m.role = 'student') or (new.audience = 'teachers' and m.role = 'teacher') or (new.audience = 'parents' and m.role = 'parent'))
    and (new.class_id is null
      or exists (select 1 from public.class_members c where c.class_id = new.class_id and c.student_id = m.user_id)
      or exists (select 1 from public.teacher_assignments t where t.class_id = new.class_id and t.teacher_id = m.user_id)
      or exists (select 1 from public.parent_links l join public.class_members c on c.student_id = l.student_id and c.school_id = l.school_id
                 where c.class_id = new.class_id and l.parent_id = m.user_id and l.status = 'active'));
  return new;
end $$;
create trigger after_announcement after insert on public.announcements for each row execute function app.after_announcement();

create or replace function app.guard_notification() returns trigger
language plpgsql set search_path = '' as $$
begin
  old.read_at := new.read_at; return old;
end $$;
create trigger guard_notification before update on public.notifications for each row execute function app.guard_notification();

-- ===== Opérations (RPC) =====

create or replace function public.list_schools() returns table (id uuid, name text, city text, motto text, logo_path text)
language sql stable security definer set search_path = '' as $$
  select id, name, city, motto, logo_path from public.schools where status = 'active' order by name;
$$;

-- Un responsable inscrit son école ; elle reste en attente de validation.
create or replace function public.request_school(school_name text, school_city text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if auth.uid() is null then raise exception 'non_connecte'; end if;
  if exists (select 1 from public.schools where created_by = auth.uid() and status = 'pending') then raise exception 'demande_deja_en_cours'; end if;
  insert into public.schools (name, city, status, created_by) values (trim(school_name), trim(school_city), 'pending', auth.uid()) returning id into sid;
  insert into public.school_members (school_id, user_id, role, status) values (sid, auth.uid(), 'school_admin', 'active');
  perform app.notify(user_id, sid, 'ecole', 'Établissement à valider', trim(school_name), '#/super') from public.platform_admins;
  return sid;
end $$;

create or replace function public.super_set_admin(school uuid, admin_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if not app.is_super() then raise exception 'interdit'; end if;
  select id into who from auth.users where lower(email) = lower(trim(admin_email));
  if who is null then raise exception 'compte_introuvable'; end if;
  insert into public.school_members (school_id, user_id, role, status) values (school, who, 'school_admin', 'active')
  on conflict (school_id, user_id) do update set role = 'school_admin', status = 'active';
end $$;

create or replace function public.super_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_super() then raise exception 'interdit'; end if;
  return jsonb_build_object(
    'accounts', (select count(*) from public.profiles),
    'schools', coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select s.id, s.name, s.city, s.status, s.logo_path, s.created_at,
        (select count(*) from public.school_members m where m.school_id = s.id and m.role = 'student' and m.status = 'active') as students,
        (select count(*) from public.school_members m where m.school_id = s.id and m.role = 'teacher' and m.status = 'active') as teachers,
        (select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id, 'name', p.full_name, 'email', m.email, 'status', m.status)), '[]'::jsonb)
           from public.school_members m join public.profiles p on p.id = m.user_id where m.school_id = s.id and m.role = 'school_admin') as admins
      from public.schools s) x), '[]'::jsonb));
end $$;

create or replace function public.list_contacts(school uuid) returns table (user_id uuid, full_name text, role text, detail text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.full_name, m.role,
    case when m.role = 'teacher' then coalesce((select string_agg(distinct s.name, ', ') from public.teacher_assignments t join public.subjects s on s.id = t.subject_id where t.school_id = school and t.teacher_id = m.user_id), '')
         when m.role = 'student' then coalesce((select string_agg(c.name, ', ') from public.class_members x join public.classes c on c.id = x.class_id where x.school_id = school and x.student_id = m.user_id), '')
         else '' end,
    p.avatar_path
  from public.school_members m join public.profiles p on p.id = m.user_id
  where m.school_id = school and m.status = 'active' and app.can_contact(school, m.user_id)
  order by p.full_name;
$$;

create or replace function public.start_conversation(school uuid, other uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid; a uuid := least(auth.uid(), other); b uuid := greatest(auth.uid(), other);
begin
  if not app.can_contact(school, other) then raise exception 'contact_non_autorise'; end if;
  select id into cid from public.conversations where school_id = school and member_a = a and member_b = b;
  if cid is null then
    insert into public.conversations (school_id, member_a, member_b) values (school, a, b)
    on conflict (school_id, member_a, member_b) do update set last_message_at = public.conversations.last_message_at returning id into cid;
  end if;
  return cid;
end $$;

create or replace function public.mark_read(conversation uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.in_conversation(conversation) then raise exception 'interdit'; end if;
  update public.messages set read_at = now() where conversation_id = conversation and sender_id <> auth.uid() and read_at is null;
  update public.notifications set read_at = now() where user_id = auth.uid() and link = '#/messages/' || conversation and read_at is null;
end $$;

create or replace function public.request_parent_link(school uuid, student_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare child uuid;
begin
  if app.role_in(school) is distinct from 'parent' then raise exception 'interdit'; end if;
  if (select count(*) from public.parent_links where school_id = school and parent_id = auth.uid() and status = 'pending') >= 5 then raise exception 'trop_de_demandes'; end if;
  select student_id into child from public.student_codes where school_id = school and code = upper(trim(student_code));
  if child is null then raise exception 'code_inconnu'; end if;
  insert into public.parent_links (school_id, parent_id, student_id) values (school, auth.uid(), child) on conflict do nothing;
  perform app.notify(user_id, school, 'parent', 'Lien parent à valider', coalesce((select full_name from public.profiles where id = auth.uid()), ''), '#/gestion/parents')
  from public.school_members where school_id = school and role = 'school_admin' and status = 'active';
end $$;

create or replace function public.start_quiz(quiz uuid) returns public.quiz_attempts
language plpgsql security definer set search_path = '' as $$
declare q public.quizzes%rowtype; t public.quiz_attempts%rowtype;
begin
  select * into q from public.quizzes where id = quiz;
  if q.id is null or not q.published or not app.in_class(q.class_id) then raise exception 'quiz_indisponible'; end if;
  if not exists (select 1 from public.quiz_questions where quiz_id = quiz) then raise exception 'quiz_vide'; end if;
  select * into t from public.quiz_attempts where quiz_id = quiz and student_id = auth.uid() and finished_at is null
    and (q.duration_minutes is null or started_at + make_interval(mins => q.duration_minutes) > now())
  order by started_at desc limit 1;
  if t.id is null then
    insert into public.quiz_attempts (school_id, quiz_id, student_id) values (q.school_id, quiz, auth.uid()) returning * into t;
  end if;
  return t;
end $$;

create or replace function public.submit_quiz(attempt uuid, given jsonb) returns public.quiz_attempts
language plpgsql security definer set search_path = '' as $$
declare
  t public.quiz_attempts%rowtype; q public.quizzes%rowtype; r record;
  total numeric := 0; got numeric := 0; review boolean := false; det jsonb := '[]'::jsonb; ans jsonb; earned numeric;
begin
  select * into t from public.quiz_attempts where id = attempt and student_id = auth.uid() for update;
  if t.id is null or not app.is_member(t.school_id) then raise exception 'interdit'; end if;
  if t.finished_at is not null then return t; end if;
  select * into q from public.quizzes where id = t.quiz_id;
  for r in select x.*, k.correct, k.explanation from public.quiz_questions x left join public.quiz_keys k on k.question_id = x.id where x.quiz_id = t.quiz_id order by x.position, x.id loop
    ans := given -> r.id::text; earned := 0; total := total + r.points;
    if r.kind = 'choice' then
      if ans is not null and jsonb_typeof(ans) = 'number' and (ans #>> '{}')::numeric = r.correct then earned := r.points; end if;
    elsif ans is not null and coalesce(ans #>> '{}', '') <> '' then review := true;
    end if;
    got := got + earned;
    det := det || jsonb_build_object('id', r.id, 'kind', r.kind, 'prompt', r.prompt, 'options', r.options, 'answer', ans, 'correct', r.correct, 'explanation', coalesce(r.explanation, ''), 'earned', earned, 'points', r.points);
  end loop;
  update public.quiz_attempts set finished_at = now(), answers = coalesce(given, '{}'::jsonb), details = det, score = got, max_score = total, needs_review = review,
    late = (q.duration_minutes is not null and now() > t.started_at + make_interval(mins => q.duration_minutes, secs => 90))
  where id = t.id returning * into t;
  if review then perform app.notify(q.teacher_id, q.school_id, 'quiz', 'Réponses ouvertes à corriger', q.title, '#/quiz/' || q.id); end if;
  return t;
end $$;

create or replace function public.grade_attempt(attempt uuid, points_by_question jsonb) returns public.quiz_attempts
language plpgsql security definer set search_path = '' as $$
declare t public.quiz_attempts%rowtype; item jsonb; det jsonb := '[]'::jsonb; got numeric := 0; v numeric;
begin
  select * into t from public.quiz_attempts where id = attempt for update;
  if t.id is null or t.finished_at is null or not app.can_manage_quiz(t.quiz_id) then raise exception 'interdit'; end if;
  for item in select * from jsonb_array_elements(t.details) loop
    if item ->> 'kind' = 'open' and points_by_question ? (item ->> 'id') then
      v := least(greatest((points_by_question ->> (item ->> 'id'))::numeric, 0), (item ->> 'points')::numeric);
      item := jsonb_set(item, '{earned}', to_jsonb(v));
    end if;
    got := got + (item ->> 'earned')::numeric; det := det || item;
  end loop;
  update public.quiz_attempts set details = det, score = got, needs_review = false where id = t.id returning * into t;
  perform app.notify(t.student_id, t.school_id, 'quiz', 'Quiz corrigé', (select title from public.quizzes where id = t.quiz_id), '#/quiz/' || t.quiz_id);
  return t;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.list_schools() to anon, authenticated;
grant execute on function public.request_school(text, text), public.super_set_admin(uuid, text), public.super_overview(),
  public.list_contacts(uuid), public.start_conversation(uuid, uuid), public.mark_read(uuid), public.request_parent_link(uuid, text),
  public.start_quiz(uuid), public.submit_quiz(uuid, jsonb), public.grade_attempt(uuid, jsonb) to authenticated;
revoke all on all functions in schema app from public;
grant execute on all functions in schema app to authenticated, service_role;
revoke execute on function app.notify(uuid, uuid, text, text, text, text), app.audit(uuid, text, text, text, jsonb) from authenticated;
