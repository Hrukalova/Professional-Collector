begin;

create table public.profiles (
  owner_id uuid primary key default auth.uid()
    references auth.users (id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  contacts jsonb not null
    default '{"phone":"","email":"","city":"","links":[]}'::jsonb
    check (jsonb_typeof(contacts) = 'object'),
  education jsonb not null default '[]'::jsonb
    check (jsonb_typeof(education) = 'array'),
  work_experience jsonb not null default '[]'::jsonb
    check (jsonb_typeof(work_experience) = 'array'),
  updated_at timestamptz not null default now()
);

create table public.cases (
  owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  id text not null check (btrim(id) <> ''),
  title text not null check (btrim(title) <> ''),
  role text not null check (btrim(role) <> ''),
  problem text not null default '',
  actions text not null default '',
  result text not null default '',
  tags text[] not null default '{}',
  evidence jsonb not null default '[]'::jsonb
    check (jsonb_typeof(evidence) = 'array'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, id)
);

create table public.resumes (
  owner_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  id text not null check (btrim(id) <> ''),
  created_at timestamptz not null default now(),
  vacancy_text text not null default '',
  selected_case_ids text[] not null default '{}',
  generated_text jsonb not null
    check (jsonb_typeof(generated_text) = 'object'),
  docx_name text not null check (btrim(docx_name) <> ''),
  primary key (owner_id, id)
);

create index cases_owner_created_idx
  on public.cases (owner_id, created_at desc, id);

create index resumes_owner_created_idx
  on public.resumes (owner_id, created_at desc, id);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['profiles', 'cases', 'resumes']
  loop
    execute format(
      'alter table public.%I enable row level security', table_name
    );
    execute format(
      'revoke all on table public.%I from public, anon, authenticated',
      table_name
    );
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated',
      table_name
    );
    execute format(
      'create policy own_rows on public.%I
        for all to authenticated
        using ((select auth.uid()) = owner_id)
        with check ((select auth.uid()) = owner_id)',
      table_name
    );
  end loop;
end $$;

commit;
