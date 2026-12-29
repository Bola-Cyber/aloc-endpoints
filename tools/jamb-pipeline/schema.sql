-- Separate staging table. Review and publish through the existing application workflow.
create table if not exists public.jamb_import_questions (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  source_repository text not null,
  source_path text not null,
  source_revision text,
  source_question jsonb not null,
  subject text not null,
  exam_year integer,
  topic text,
  question_text text not null,
  options jsonb not null check (jsonb_typeof(options) = 'object'),
  correct_option text not null check (correct_option in ('A','B','C','D','E')),
  explanation_steps jsonb not null check (jsonb_typeof(explanation_steps) = 'array'),
  review_notes text not null,
  answer_changed boolean not null,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);
