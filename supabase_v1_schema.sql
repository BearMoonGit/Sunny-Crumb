-- Book & Friends V1 schema (public sessions only)
-- Run in Supabase SQL editor.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  book_title text not null,
  book_author text not null,
  total_chapters int not null check (total_chapters > 0),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.session_members (
  session_id uuid not null references public.reading_sessions(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (session_id, member_id)
);

create table if not exists public.session_progress (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.reading_sessions(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  chapter_number int not null check (chapter_number >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.session_comments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.reading_sessions(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

create table if not exists public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.session_comments(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (comment_id, member_id, emoji)
);

create index if not exists idx_reading_sessions_created_at on public.reading_sessions(created_at desc);
create index if not exists idx_session_members_member_id on public.session_members(member_id);
create index if not exists idx_session_progress_session_id_created_at on public.session_progress(session_id, created_at desc);
create index if not exists idx_session_comments_session_id_created_at on public.session_comments(session_id, created_at asc);
create index if not exists idx_comment_reactions_comment_id on public.comment_reactions(comment_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.reading_sessions enable row level security;
alter table public.session_members enable row level security;
alter table public.session_progress enable row level security;
alter table public.session_comments enable row level security;
alter table public.comment_reactions enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
on public.profiles for select
to authenticated
using (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- Upsert from the client can INSERT when no row exists yet (e.g. trigger not run).
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles for insert
to authenticated
with check (id = auth.uid());

drop policy if exists "reading_sessions_select_all_authenticated" on public.reading_sessions;
create policy "reading_sessions_select_all_authenticated"
on public.reading_sessions for select
to authenticated
using (true);

drop policy if exists "reading_sessions_insert_owner" on public.reading_sessions;
create policy "reading_sessions_insert_owner"
on public.reading_sessions for insert
to authenticated
with check (created_by = auth.uid());

drop policy if exists "session_members_select_all_authenticated" on public.session_members;
create policy "session_members_select_all_authenticated"
on public.session_members for select
to authenticated
using (true);

drop policy if exists "session_members_insert_self" on public.session_members;
create policy "session_members_insert_self"
on public.session_members for insert
to authenticated
with check (member_id = auth.uid());

drop policy if exists "session_members_delete_self" on public.session_members;
create policy "session_members_delete_self"
on public.session_members for delete
to authenticated
using (member_id = auth.uid());

drop policy if exists "session_progress_select_joined" on public.session_progress;
create policy "session_progress_select_joined"
on public.session_progress for select
to authenticated
using (
  exists (
    select 1
    from public.session_members sm
    where sm.session_id = session_progress.session_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "session_progress_insert_self_joined" on public.session_progress;
create policy "session_progress_insert_self_joined"
on public.session_progress for insert
to authenticated
with check (
  member_id = auth.uid()
  and exists (
    select 1
    from public.session_members sm
    where sm.session_id = session_progress.session_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "session_comments_select_joined" on public.session_comments;
create policy "session_comments_select_joined"
on public.session_comments for select
to authenticated
using (
  exists (
    select 1
    from public.session_members sm
    where sm.session_id = session_comments.session_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "session_comments_insert_self_joined" on public.session_comments;
create policy "session_comments_insert_self_joined"
on public.session_comments for insert
to authenticated
with check (
  member_id = auth.uid()
  and exists (
    select 1
    from public.session_members sm
    where sm.session_id = session_comments.session_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "session_comments_update_own" on public.session_comments;
create policy "session_comments_update_own"
on public.session_comments for update
to authenticated
using (member_id = auth.uid())
with check (member_id = auth.uid());

drop policy if exists "session_comments_delete_own" on public.session_comments;
create policy "session_comments_delete_own"
on public.session_comments for delete
to authenticated
using (member_id = auth.uid());

drop policy if exists "comment_reactions_select_joined" on public.comment_reactions;
create policy "comment_reactions_select_joined"
on public.comment_reactions for select
to authenticated
using (
  exists (
    select 1
    from public.session_comments sc
    join public.session_members sm on sm.session_id = sc.session_id
    where sc.id = comment_reactions.comment_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "comment_reactions_insert_self_joined" on public.comment_reactions;
create policy "comment_reactions_insert_self_joined"
on public.comment_reactions for insert
to authenticated
with check (
  member_id = auth.uid()
  and exists (
    select 1
    from public.session_comments sc
    join public.session_members sm on sm.session_id = sc.session_id
    where sc.id = comment_reactions.comment_id
      and sm.member_id = auth.uid()
  )
);

drop policy if exists "comment_reactions_delete_own" on public.comment_reactions;
create policy "comment_reactions_delete_own"
on public.comment_reactions for delete
to authenticated
using (member_id = auth.uid());
