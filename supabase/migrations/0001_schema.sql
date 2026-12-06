-- École Intelligente : tables. Chaque donnée scolaire porte son school_id,
-- et les clés étrangères composées empêchent de relier deux écoles entre elles.

create schema if not exists app;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  phone text not null default '' check (char_length(phone) <= 30),
  avatar_path text,
  created_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  city text not null default '' check (char_length(city) <= 80),
  motto text not null default '' check (char_length(motto) <= 160),
  logo_path text,
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  students_can_message boolean not null default true,
  parents_can_message_teachers boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.school_members (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('student', 'teacher', 'school_admin', 'parent')),
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  note text not null default '' check (char_length(note) <= 300),
  email text,
  created_at timestamptz not null default now(),
  unique (school_id, user_id)
);
create index on public.school_members (user_id);

create table public.student_codes (
  school_id uuid not null,
  student_id uuid not null,
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  primary key (school_id, student_id),
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  level text not null default 'Secondaire' check (level in ('Primaire', 'Secondaire', 'Université')),
  section text not null default '' check (char_length(section) <= 80),
  year text not null default '' check (char_length(year) <= 20),
  unique (id, school_id),
  unique (school_id, name, year)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  color text not null default '#10B981' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  coefficient numeric(4,1) not null default 1 check (coefficient > 0 and coefficient <= 20),
  unique (id, school_id),
  unique (school_id, name)
);

create table public.class_members (
  school_id uuid not null,
  class_id uuid not null,
  student_id uuid not null constraint class_members_student_profile references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.class_members (student_id);

create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  teacher_id uuid not null constraint teacher_assignments_teacher_profile references public.profiles (id) on delete cascade,
  class_id uuid not null,
  subject_id uuid not null,
  unique (teacher_id, class_id, subject_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade,
  foreign key (school_id, teacher_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.teacher_assignments (class_id);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  subject_id uuid not null,
  teacher_id uuid not null constraint courses_teacher_profile references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  description text not null default '' check (char_length(description) <= 2000),
  objectives text not null default '' check (char_length(objectives) <= 4000),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade,
  foreign key (school_id, teacher_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.courses (class_id);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  course_id uuid not null,
  chapter text not null default '' check (char_length(chapter) <= 140),
  position int not null default 1,
  title text not null check (char_length(title) between 1 and 140),
  objectives text not null default '' check (char_length(objectives) <= 4000),
  content text not null default '' check (char_length(content) <= 60000),
  summary text not null default '' check (char_length(summary) <= 6000),
  key_points text not null default '' check (char_length(key_points) <= 6000),
  exercises text not null default '' check (char_length(exercises) <= 20000),
  corrections text not null default '' check (char_length(corrections) <= 20000),
  video_url text not null default '' check (video_url = '' or video_url ~* '^https://'),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (course_id, school_id) references public.courses (id, school_id) on delete cascade
);
create index on public.lessons (course_id);

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  owner_id uuid not null constraint resources_owner_profile references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  author text not null default '' check (char_length(author) <= 120),
  category text not null check (category in ('manuel', 'livre', 'pdf', 'examen', 'annale', 'exercice_corrige', 'fiche', 'pedagogique')),
  subject_id uuid,
  class_id uuid,
  lesson_id uuid,
  visibility text not null default 'school' check (visibility in ('school', 'class', 'staff')),
  file_path text,
  file_name text,
  mime text,
  size bigint not null default 0,
  external_url text check (external_url is null or external_url ~* '^https://'),
  created_at timestamptz not null default now(),
  unique (id, school_id),
  check (file_path is not null or external_url is not null),
  check (visibility <> 'class' or class_id is not null),
  check (file_path is null or file_path like school_id::text || '/resources/%'),
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete set null (subject_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (lesson_id, school_id) references public.lessons (id, school_id) on delete cascade
);
create index on public.resources (school_id, created_at desc);
create index on public.resources (file_path);

create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  resource_id uuid not null,
  school_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, resource_id),
  foreign key (resource_id, school_id) references public.resources (id, school_id) on delete cascade
);

create table public.reading_history (
  user_id uuid not null references public.profiles (id) on delete cascade,
  resource_id uuid not null,
  school_id uuid not null,
  last_page int not null default 1,
  last_read_at timestamptz not null default now(),
  primary key (user_id, resource_id),
  foreign key (resource_id, school_id) references public.resources (id, school_id) on delete cascade
);

create table public.lesson_progress (
  student_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null,
  school_id uuid not null,
  completed_at timestamptz not null default now(),
  primary key (student_id, lesson_id),
  foreign key (lesson_id, school_id) references public.lessons (id, school_id) on delete cascade
);

create table public.sos_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  student_id uuid not null constraint sos_student_profile references public.profiles (id) on delete cascade,
  teacher_id uuid not null constraint sos_teacher_profile references public.profiles (id) on delete cascade,
  class_id uuid not null,
  subject_id uuid not null,
  description text not null check (char_length(description) between 1 and 4000),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade,
  foreign key (school_id, teacher_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.sos_requests (teacher_id, status);
create index on public.sos_requests (student_id);

create table public.sos_messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  sos_id uuid not null,
  sender_id uuid not null constraint sos_messages_sender_profile references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 6000),
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  created_at timestamptz not null default now(),
  check (body <> '' or attachment_path is not null),
  check (attachment_path is null or attachment_path like school_id::text || '/sos/' || sos_id::text || '/' || sender_id::text || '/%'),
  foreign key (sos_id, school_id) references public.sos_requests (id, school_id) on delete cascade
);
create index on public.sos_messages (sos_id, created_at);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  member_a uuid not null constraint conversations_a_profile references public.profiles (id) on delete cascade,
  member_b uuid not null constraint conversations_b_profile references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (id, school_id),
  unique (school_id, member_a, member_b),
  check (member_a < member_b),
  foreign key (school_id, member_a) references public.school_members (school_id, user_id) on delete cascade,
  foreign key (school_id, member_b) references public.school_members (school_id, user_id) on delete cascade
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  conversation_id uuid not null,
  sender_id uuid not null constraint messages_sender_profile references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 6000),
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (body <> '' or attachment_path is not null),
  check (attachment_path is null or attachment_path like school_id::text || '/messages/' || conversation_id::text || '/' || sender_id::text || '/%'),
  foreign key (conversation_id, school_id) references public.conversations (id, school_id) on delete cascade
);
create index on public.messages (conversation_id, created_at);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  subject_id uuid not null,
  teacher_id uuid not null constraint assignments_teacher_profile references public.profiles (id) on delete cascade,
  kind text not null default 'devoir' check (kind in ('devoir', 'interrogation', 'examen')),
  title text not null check (char_length(title) between 1 and 140),
  instructions text not null default '' check (char_length(instructions) <= 10000),
  due_at timestamptz not null,
  max_score numeric(6,2) not null default 20 check (max_score > 0 and max_score <= 1000),
  attachment_path text check (attachment_path is null or attachment_path like school_id::text || '/assignments/%'),
  attachment_name text,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade,
  foreign key (school_id, teacher_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.assignments (class_id, due_at);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  assignment_id uuid not null,
  student_id uuid not null constraint submissions_student_profile references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 20000),
  file_path text check (file_path is null or file_path like school_id::text || '/submissions/' || assignment_id::text || '/' || student_id::text || '/%'),
  file_name text,
  submitted_at timestamptz,
  score numeric(6,2),
  feedback text not null default '' check (char_length(feedback) <= 6000),
  correction_path text check (correction_path is null or correction_path like school_id::text || '/corrections/%'),
  correction_name text,
  graded_at timestamptz,
  graded_by uuid references public.profiles (id) on delete set null,
  unique (assignment_id, student_id),
  foreign key (assignment_id, school_id) references public.assignments (id, school_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.submissions (student_id);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  subject_id uuid not null,
  teacher_id uuid not null constraint quizzes_teacher_profile references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  description text not null default '' check (char_length(description) <= 2000),
  duration_minutes int check (duration_minutes between 1 and 240),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, school_id),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade,
  foreign key (school_id, teacher_id) references public.school_members (school_id, user_id) on delete cascade
);

create table public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  quiz_id uuid not null,
  position int not null default 1,
  kind text not null default 'choice' check (kind in ('choice', 'open')),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  points numeric(5,2) not null default 1 check (points > 0 and points <= 100),
  unique (id, school_id),
  foreign key (quiz_id, school_id) references public.quizzes (id, school_id) on delete cascade
);
create index on public.quiz_questions (quiz_id, position);

-- Les bonnes réponses sont séparées : les élèves ne peuvent pas les lire.
create table public.quiz_keys (
  question_id uuid primary key,
  school_id uuid not null,
  correct int,
  explanation text not null default '' check (char_length(explanation) <= 2000),
  foreign key (question_id, school_id) references public.quiz_questions (id, school_id) on delete cascade
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  quiz_id uuid not null,
  student_id uuid not null constraint quiz_attempts_student_profile references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  answers jsonb not null default '{}'::jsonb,
  details jsonb not null default '[]'::jsonb,
  score numeric(7,2),
  max_score numeric(7,2),
  needs_review boolean not null default false,
  late boolean not null default false,
  foreign key (quiz_id, school_id) references public.quizzes (id, school_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);
create index on public.quiz_attempts (student_id, quiz_id);

create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  subject_id uuid not null,
  teacher_id uuid constraint timetables_teacher_profile references public.profiles (id) on delete set null,
  weekday int not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  room text not null default '' check (char_length(room) <= 40),
  check (end_time > start_time),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete cascade
);
create index on public.timetables (class_id, weekday);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  author_id uuid not null constraint announcements_author_profile references public.profiles (id) on delete cascade,
  class_id uuid,
  audience text not null default 'all' check (audience in ('all', 'students', 'teachers', 'parents')),
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 6000),
  created_at timestamptz not null default now(),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade
);
create index on public.announcements (school_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid references public.schools (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text not null default '',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.notifications (user_id, created_at desc);

create table public.parent_links (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  parent_id uuid not null constraint parent_links_parent_profile references public.profiles (id) on delete cascade,
  student_id uuid not null constraint parent_links_student_profile references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active')),
  created_at timestamptz not null default now(),
  unique (school_id, parent_id, student_id),
  foreign key (school_id, parent_id) references public.school_members (school_id, user_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);

create table public.absences (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  class_id uuid not null,
  student_id uuid not null constraint absences_student_profile references public.profiles (id) on delete cascade,
  date date not null default current_date,
  justified boolean not null default false,
  note text not null default '' check (char_length(note) <= 300),
  recorded_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (student_id, class_id, date),
  foreign key (class_id, school_id) references public.classes (id, school_id) on delete cascade,
  foreign key (school_id, student_id) references public.school_members (school_id, user_id) on delete cascade
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  school_id uuid,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (school_id, created_at desc);
