-- Run in Supabase SQL Editor if profile save/upsert fails with:
-- "new row violates row-level security policy for table \"profiles\""
--
-- Cause: authenticated clients had no INSERT policy; upsert can insert a row when none exists.

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles for insert
to authenticated
with check (id = auth.uid());
