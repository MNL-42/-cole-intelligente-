-- Test d'étanchéité : deux écoles fictives, tous les rôles.
-- Le bloc se termine volontairement par une erreur « RESULTATS » qui annule tout :
-- rien ne reste dans la base.
do $$
declare
  sup uuid := gen_random_uuid(); adma uuid := gen_random_uuid(); admb uuid := gen_random_uuid();
  prof uuid := gen_random_uuid(); profb uuid := gen_random_uuid();
  el uuid := gen_random_uuid(); el2 uuid := gen_random_uuid(); elb uuid := gen_random_uuid();
  par uuid := gen_random_uuid(); ext uuid := gen_random_uuid();
  a uuid; b uuid; c6 uuid; c5 uuid; cb uuid; math uuid; mathb uuid; crs uuid; brouillon uuid;
  sos uuid; conv uuid; dev uuid; qz uuid; q1 uuid; q2 uuid; att public.quiz_attempts; code text; nv uuid := gen_random_uuid(); mid uuid; txt text;
  n int; ok int := 0; ko text[] := '{}'; u uuid; v numeric; st text;
begin
  foreach u in array array[sup, adma, admb, prof, profb, el, el2, elb, par, ext, nv] loop
    insert into auth.users (id, email, raw_user_meta_data) values (u, u::text || '@test.invalid', jsonb_build_object('full_name', 'Test ' || left(u::text, 4)));
  end loop;
  select count(*) into n from public.profiles where id in (sup, adma, el); if n = 3 then ok := ok + 1; else ko := ko || 'profils créés'::text; end if;
  insert into public.platform_admins (user_id) values (sup);

  -- Inscription des écoles
  perform set_config('role', 'authenticated', true), set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  a := public.request_school('Institut Test A', 'Kinshasa');
  select status into st from public.schools where id = a;
  if st = 'active' then ok := ok + 1; else ko := ko || 'école créée non active'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sup)::text, true);
  update public.schools set status = 'suspended' where id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  begin insert into public.classes (school_id, name) values (a, 'trop tôt'); ko := ko || 'école suspendue peut écrire'::text; exception when others then ok := ok + 1; end;
  update public.schools set status = 'active' where id = a; select status into st from public.schools where id = a;
  if st = 'suspended' then ok := ok + 1; else ko := ko || 'auto-réactivation de son école'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', admb)::text, true);
  b := public.request_school('Collège Test B', 'Lubumbashi');
  perform set_config('request.jwt.claims', json_build_object('sub', sup)::text, true);
  update public.schools set status = 'active' where id in (a, b);
  get diagnostics n = row_count; if n = 2 then ok := ok + 1; else ko := ko || 'super valide les écoles'::text; end if;

  -- Demandes d'adhésion
  foreach u in array array[prof, el, el2, par] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
    insert into public.school_members (school_id, user_id, role) values (a, u, case when u = prof then 'teacher' when u = par then 'parent' else 'student' end);
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', ext)::text, true);
  begin insert into public.school_members (school_id, user_id, role, status) values (a, ext, 'school_admin', 'active'); ko := ko || 'auto-nomination administrateur'::text; exception when others then ok := ok + 1; end;
  begin insert into public.school_members (school_id, user_id, role, status) values (a, ext, 'teacher', 'active'); ko := ko || 'auto-activation professeur'::text; exception when others then ok := ok + 1; end;
  begin insert into public.platform_admins (user_id) values (ext); ko := ko || 'auto super admin'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  update public.school_members set status = 'active' where user_id = el; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'élève s''active seul'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', admb)::text, true);
  update public.school_members set status = 'active' where school_id = a; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'admin B modifie école A'::text; end if;
  select count(*) into n from public.school_members where school_id = a; if n = 0 then ok := ok + 1; else ko := ko || 'admin B lit membres A'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  update public.school_members set status = 'active' where school_id = a and status = 'pending'; get diagnostics n = row_count; if n = 4 then ok := ok + 1; else ko := ko || ('admin A approuve ' || n); end if;
  begin update public.school_members set role = 'school_admin' where school_id = a and user_id = prof; ko := ko || 'admin école nomme un admin'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', profb)::text, true);
  insert into public.school_members (school_id, user_id, role) values (b, profb, 'teacher');
  perform set_config('request.jwt.claims', json_build_object('sub', elb)::text, true);
  insert into public.school_members (school_id, user_id, role) values (b, elb, 'student');
  perform set_config('request.jwt.claims', json_build_object('sub', admb)::text, true);
  update public.school_members set status = 'active' where school_id = b and status = 'pending';
  insert into public.classes (school_id, name) values (b, '6e B') returning id into cb;
  insert into public.subjects (school_id, name) values (b, 'Mathématiques') returning id into mathb;
  begin insert into public.class_members (school_id, class_id, student_id) values (b, cb, el); ko := ko || 'élève A inscrit dans B'::text; exception when others then ok := ok + 1; end;

  -- Structure de l'école A
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  insert into public.classes (school_id, name) values (a, '6e A') returning id into c6;
  insert into public.classes (school_id, name) values (a, '5e A') returning id into c5;
  insert into public.subjects (school_id, name) values (a, 'Mathématiques') returning id into math;
  insert into public.class_members (school_id, class_id, student_id) values (a, c6, el), (a, c5, el2);
  insert into public.teacher_assignments (school_id, teacher_id, class_id, subject_id) values (a, prof, c6, math);
  begin insert into public.teacher_assignments (school_id, teacher_id, class_id, subject_id) values (a, prof, cb, math); ko := ko || 'classe B liée à A'::text; exception when others then ok := ok + 1; end;
  begin insert into public.class_members (school_id, class_id, student_id) values (a, c6, prof); ko := ko || 'professeur inscrit comme élève'::text; exception when others then ok := ok + 1; end;

  delete from public.school_members where school_id = a and user_id = el2; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'compte actif supprimé'::text; end if;

  -- Cours
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  insert into public.courses (school_id, class_id, subject_id, teacher_id, title, published) values (a, c6, math, prof, 'Équations', true) returning id into crs;
  insert into public.courses (school_id, class_id, subject_id, teacher_id, title) values (a, c6, math, prof, 'Brouillon') returning id into brouillon;
  insert into public.lessons (school_id, course_id, title) values (a, crs, 'Leçon 1');
  begin insert into public.courses (school_id, class_id, subject_id, teacher_id, title) values (a, c5, math, prof, 'Hors attribution'); ko := ko || 'professeur hors de sa classe'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select count(*) into n from public.courses; if n = 1 then ok := ok + 1; else ko := ko || ('élève voit ' || n || ' cours'); end if;
  begin insert into public.courses (school_id, class_id, subject_id, teacher_id, title) values (a, c6, math, el, 'x'); ko := ko || 'élève crée un cours'::text; exception when others then ok := ok + 1; end;
  update public.lessons set title = 'piraté'; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'élève modifie une leçon'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', el2)::text, true);
  select count(*) into n from public.courses; if n = 0 then ok := ok + 1; else ko := ko || 'autre classe voit le cours'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', elb)::text, true);
  select (select count(*) from public.courses) + (select count(*) from public.lessons) + (select count(*) from public.classes where school_id = a) into n; if n = 0 then ok := ok + 1; else ko := ko || 'élève B voit A'::text; end if;
  select count(*) into n from public.profiles where id in (el, prof, adma); if n = 0 then ok := ok + 1; else ko := ko || 'élève B voit des profils A'::text; end if;

  -- SOS
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  insert into public.sos_requests (school_id, student_id, teacher_id, class_id, subject_id, description) values (a, el, prof, c6, math, 'Je bloque') returning id into sos;
  perform set_config('request.jwt.claims', json_build_object('sub', el2)::text, true);
  begin insert into public.sos_requests (school_id, student_id, teacher_id, class_id, subject_id, description) values (a, el2, prof, c6, math, 'x'); ko := ko || 'SOS hors classe'::text; exception when others then ok := ok + 1; end;
  select count(*) into n from public.sos_requests; if n = 0 then ok := ok + 1; else ko := ko || 'camarade voit le SOS'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', profb)::text, true);
  select count(*) into n from public.sos_requests; if n = 0 then ok := ok + 1; else ko := ko || 'professeur B voit SOS A'::text; end if;
  begin insert into public.sos_messages (school_id, sos_id, sender_id, body) values (a, sos, profb, 'intrus'); ko := ko || 'professeur B répond au SOS A'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  select count(*) into n from public.notifications where kind = 'sos'; if n = 1 then ok := ok + 1; else ko := ko || 'notification SOS'::text; end if;
  insert into public.sos_messages (school_id, sos_id, sender_id, body) values (a, sos, prof, 'Isole x');
  select status into st from public.sos_requests where id = sos; if st = 'in_progress' then ok := ok + 1; else ko := ko || ('statut après réponse ' || st); end if;
  update public.sos_requests set status = 'resolved', description = 'modifié' where id = sos;
  select count(*) into n from public.sos_requests where id = sos and status = 'resolved' and description = 'Je bloque' and resolved_at is not null; if n = 1 then ok := ok + 1; else ko := ko || 'résolution SOS'::text; end if;

  -- Messagerie
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  conv := public.start_conversation(a, prof);
  insert into public.messages (school_id, conversation_id, sender_id, body) values (a, conv, el, 'Bonjour');
  begin perform public.start_conversation(a, el2); ko := ko || 'élève contacte élève'::text; exception when others then ok := ok + 1; end;
  begin perform public.start_conversation(a, profb); ko := ko || 'contact vers autre école'::text; exception when others then ok := ok + 1; end;
  begin insert into public.messages (school_id, conversation_id, sender_id, body) values (a, conv, prof, 'usurpé'); ko := ko || 'message au nom d''un autre'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', elb)::text, true);
  begin perform public.start_conversation(a, prof); ko := ko || 'élève B contacte école A'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  select count(*) into n from public.messages; if n = 0 then ok := ok + 1; else ko := ko || 'admin lit une discussion privée'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  perform public.mark_read(conv);
  select count(*) into n from public.messages where read_at is not null; if n = 1 then ok := ok + 1; else ko := ko || 'accusé de lecture'::text; end if;

  -- Devoirs
  insert into public.assignments (school_id, class_id, subject_id, teacher_id, title, due_at) values (a, c6, math, prof, 'Devoir 1', now() + interval '2 days') returning id into dev;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  insert into public.submissions (school_id, assignment_id, student_id, body, score, feedback, file_path, file_name)
    values (a, dev, el, 'ma réponse', 20, 'parfait', a || '/submissions/' || dev || '/' || el || '/copie.jpg', 'copie.jpg');
  if app.can_delete_file(a || '/submissions/' || dev || '/' || el || '/copie.jpg') then ok := ok + 1; else ko := ko || 'élève retire un fichier non corrigé'::text; end if;
  select count(*) into n from public.submissions where score is null and feedback = '' and submitted_at is not null; if n = 1 then ok := ok + 1; else ko := ko || 'élève écrit sa note'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', el2)::text, true);
  begin insert into public.submissions (school_id, assignment_id, student_id, body) values (a, dev, el2, 'x'); ko := ko || 'copie hors classe'::text; exception when others then ok := ok + 1; end;
  select count(*) into n from public.submissions; if n = 0 then ok := ok + 1; else ko := ko || 'camarade voit la copie'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  begin update public.submissions set score = 25 where assignment_id = dev; ko := ko || 'note hors barème'::text; exception when others then ok := ok + 1; end;
  update public.submissions set score = 15, feedback = 'Bien', body = 'réécrit' where assignment_id = dev;
  select count(*) into n from public.submissions where score = 15 and body = 'ma réponse' and graded_at is not null; if n = 1 then ok := ok + 1; else ko := ko || 'correction'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  update public.submissions set body = 'après correction' where assignment_id = dev; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'copie corrigée modifiable'::text; end if;
  if not app.can_delete_file(a || '/submissions/' || dev || '/' || el || '/copie.jpg') then ok := ok + 1; else ko := ko || 'fichier corrigé supprimable'::text; end if;

  -- Quiz
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  insert into public.quizzes (school_id, class_id, subject_id, teacher_id, title, published, duration_minutes) values (a, c6, math, prof, 'Quiz', true, 10) returning id into qz;
  insert into public.quiz_questions (school_id, quiz_id, position, prompt, options, points) values (a, qz, 1, '2x = 4', '["1","2"]', 2) returning id into q1;
  insert into public.quiz_questions (school_id, quiz_id, position, kind, prompt, points) values (a, qz, 2, 'open', 'Explique', 3) returning id into q2;
  insert into public.quiz_keys (question_id, school_id, correct, explanation) values (q1, a, 1, 'x = 2');
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select count(*) into n from public.quiz_keys; if n = 0 then ok := ok + 1; else ko := ko || 'élève lit les réponses'::text; end if;
  select count(*) into n from public.quiz_questions; if n = 0 then ok := ok + 1; else ko := ko || 'questions lues avant le départ'::text; end if;
  att := public.start_quiz(qz);
  select count(*) into n from public.quiz_questions; if n = 2 then ok := ok + 1; else ko := ko || 'questions après le départ'::text; end if;
  att := public.submit_quiz(att.id, jsonb_build_object(q1::text, 1, q2::text, 'car'));
  if att.score = 2 and att.max_score = 5 and att.needs_review then ok := ok + 1; else ko := ko || ('score quiz ' || att.score); end if;
  begin insert into public.quiz_attempts (school_id, quiz_id, student_id, score) values (a, qz, el, 100); ko := ko || 'tentative fabriquée'::text; exception when others then ok := ok + 1; end;
  begin perform public.grade_attempt(att.id, jsonb_build_object(q2::text, 3)); ko := ko || 'élève se corrige'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  att := public.grade_attempt(att.id, jsonb_build_object(q2::text, 99));
  if att.score = 5 and not att.needs_review then ok := ok + 1; else ko := ko || ('correction ouverte ' || att.score); end if;

  -- Parent
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  select s.code into code from public.student_codes s where s.student_id = el;
  perform set_config('request.jwt.claims', json_build_object('sub', par)::text, true);
  select count(*) into n from public.student_codes; if n = 0 then ok := ok + 1; else ko := ko || 'parent lit les codes'::text; end if;
  perform public.request_parent_link(a, code);
  select count(*) into n from public.submissions; if n = 0 then ok := ok + 1; else ko := ko || 'parent non validé voit les notes'::text; end if;
  update public.parent_links set status = 'active'; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'parent se valide seul'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  update public.parent_links set status = 'active' where parent_id = par;
  insert into public.absences (school_id, class_id, student_id, recorded_by) values (a, c6, el, adma), (a, c5, el2, adma);
  perform set_config('request.jwt.claims', json_build_object('sub', par)::text, true);
  select (select count(*) from public.submissions) * 100 + (select count(*) from public.absences) * 10 + (select count(*) from public.profiles where id = el2) into n;
  if n = 110 then ok := ok + 1; else ko := ko || ('périmètre parent ' || n); end if;

  -- Fichiers
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  insert into storage.objects (bucket_id, name) values ('school-files', a || '/sos/' || sos || '/' || el || '/photo.jpg');
  begin insert into storage.objects (bucket_id, name) values ('school-files', a || '/sos/' || sos || '/' || prof || '/faux.jpg'); ko := ko || 'écrit dans le dossier d''un autre'::text; exception when others then ok := ok + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('school-files', b || '/avatars/me/' || el || '/x.jpg'); ko := ko || 'écrit dans l''école B'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  select count(*) into n from storage.objects where name like a || '/sos/%'; if n = 1 then ok := ok + 1; else ko := ko || 'professeur lit la photo SOS'::text; end if;
  insert into public.resources (school_id, owner_id, title, category, visibility, class_id, file_path)
    values (a, prof, 'Fiche 6e', 'fiche', 'class', c6, a || '/resources/lib/' || prof || '/f.pdf');
  insert into storage.objects (bucket_id, name) values ('school-files', a || '/resources/lib/' || prof || '/f.pdf');
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select count(*) into n from storage.objects where name like a || '/resources/%'; if n = 1 then ok := ok + 1; else ko := ko || 'élève de la classe lit la fiche'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', el2)::text, true);
  select (select count(*) from storage.objects) + (select count(*) from public.resources) into n; if n = 0 then ok := ok + 1; else ko := ko || ('autre classe lit des fichiers ' || n); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', elb)::text, true);
  select (select count(*) from storage.objects) + (select count(*) from public.resources) + (select count(*) from public.messages)
       + (select count(*) from public.assignments) + (select count(*) from public.quizzes) + (select count(*) from public.announcements) into n;
  if n = 0 then ok := ok + 1; else ko := ko || ('élève B voit des données A ' || n); end if;

  -- Plusieurs administrateurs : seul le fondateur nomme et retire
  perform set_config('role', 'authenticated', true), set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  select id into mid from public.school_members where school_id = a and user_id = prof;
  perform public.set_member_role(mid, 'school_admin');
  select role into st from public.school_members where id = mid; if st = 'school_admin' then ok := ok + 1; else ko := ko || 'fondateur ne nomme pas un administrateur'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  begin insert into public.classes (school_id, name) values (a, 'Créée par le second administrateur'); ok := ok + 1; exception when others then ko := ko || 'second administrateur ne gère pas l’école'::text; end;
  begin perform public.add_school_admin(a, nv::text || '@test.invalid'); ko := ko || 'un administrateur non fondateur en nomme un autre'::text; exception when others then ok := ok + 1; end;
  begin perform public.set_member_role((select id from public.school_members where school_id = a and user_id = adma), 'teacher'); ko := ko || 'le fondateur est rétrogradé'::text; exception when others then ok := ok + 1; end;
  begin update public.school_members set role = 'school_admin' where school_id = a and user_id = el; get diagnostics n = row_count; if n = 0 then ok := ok + 1; else ko := ko || 'promotion directe par un administrateur'::text; end if; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  begin perform public.set_member_role(mid, 'teacher'); ko := ko || 'un élève change un rôle'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  perform public.add_school_admin(a, nv::text || '@test.invalid');
  select role into st from public.school_members where school_id = a and user_id = nv; if st = 'school_admin' then ok := ok + 1; else ko := ko || 'ajout d’administrateur par e-mail'::text; end if;
  begin perform public.add_school_admin(a, el::text || '@test.invalid'); ko := ko || 'un élève devient administrateur'::text; exception when others then ok := ok + 1; end;
  begin perform public.add_school_admin(a, 'inconnu@test.invalid'); ko := ko || 'compte inexistant accepté'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', admb)::text, true);
  begin perform public.set_member_role(mid, 'teacher'); ko := ko || 'le fondateur d’une autre école change un rôle'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  perform public.set_member_role(mid, 'teacher');
  select role into st from public.school_members where id = mid; if st = 'teacher' then ok := ok + 1; else ko := ko || 'retrait du rôle administrateur'::text; end if;

  -- Messages : l'interlocuteur affiche son rôle, la notification aussi
  perform set_config('request.jwt.claims', json_build_object('sub', prof)::text, true);
  select detail into txt from public.conversation_peers(a) where conversation_id = conv; if txt like 'Élève%' then ok := ok + 1; else ko := ko || ('rôle élève non affiché ' || coalesce(txt, 'vide'))::text; end if;
  select title into txt from public.notifications where user_id = prof and kind = 'message' order by created_at desc limit 1; if txt like '%(Élève)' then ok := ok + 1; else ko := ko || ('notification sans rôle ' || coalesce(txt, 'vide'))::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select detail into txt from public.conversation_peers(a) where conversation_id = conv; if txt like 'Professeur%' then ok := ok + 1; else ko := ko || ('rôle professeur non affiché ' || coalesce(txt, 'vide'))::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', elb)::text, true);
  select count(*) into n from public.conversation_peers(a); if n = 0 then ok := ok + 1; else ko := ko || 'interlocuteurs d’une autre école visibles'::text; end if;

  -- Annonces, super administration, journaux
  perform set_config('request.jwt.claims', json_build_object('sub', adma)::text, true);
  insert into public.announcements (school_id, author_id, title, body, audience) values (a, adma, 'Réunion', 'Vendredi', 'parents');
  select count(*) into n from public.audit_logs where school_id = b; if n = 0 then ok := ok + 1; else ko := ko || 'admin A lit journaux B'::text; end if;
  begin perform public.super_overview(); ko := ko || 'admin accède à la super vue'::text; exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select count(*) into n from public.announcements; if n = 0 then ok := ok + 1; else ko := ko || 'élève voit annonce parents'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', sup)::text, true);
  if jsonb_array_length(public.super_overview() -> 'schools') >= 2 then ok := ok + 1; else ko := ko || 'super vue'::text; end if;
  select (select count(*) from public.messages) + (select count(*) from public.sos_messages) into n; if n = 0 then ok := ok + 1; else ko := ko || 'super lit les messages privés'::text; end if;
  update public.schools set status = 'suspended' where id = a;
  perform set_config('request.jwt.claims', json_build_object('sub', el)::text, true);
  select (select count(*) from public.courses) + (select count(*) from public.sos_requests) + (select count(*) from public.messages) into n;
  if n = 0 then ok := ok + 1; else ko := ko || ('école suspendue encore lisible ' || n); end if;

  -- Visiteur non connecté
  perform set_config('role', 'anon', true), set_config('request.jwt.claims', '{}', true);
  begin select count(*) into n from public.schools; ko := ko || 'anonyme lit les tables'::text; exception when others then ok := ok + 1; end;
  select count(*) into n from public.list_schools() where id in (a, b); if n = 1 then ok := ok + 1; else ko := ko || 'annuaire public'::text; end if;
  begin perform public.request_school('x x', 'y'); ko := ko || 'anonyme crée une école'::text; exception when others then ok := ok + 1; end;

  raise exception 'RESULTATS reussis=% echecs=%', ok, ko;
end $$;
