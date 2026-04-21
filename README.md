# Book & Friends — Web app

This folder is the **Vite + React + TypeScript** client. For a full **project and source-code overview**, read the repository **[README.md](../README.md)** at the repo root.

## Quick start

```bash
npm install
cp .env.example .env
```

Set in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
```

```bash
npm run dev
```

```bash
npm run build    # production bundle
npm run lint
```

## Supabase SQL (run in order)

1. **`supabase_v1_schema.sql`** — Schema, trigger, RLS.
2. **`supabase_profiles_insert_rls.sql`** — Profile `INSERT` policy (fixes RLS on `profiles` upsert when no row exists).
3. **`supabase_storage_avatars.sql`** — Storage bucket `avatars` for profile photo uploads.

## Notes

- Out of scope for V1: notifications, private sessions, search (see root spec).
- Profile photos require the Storage script above; profile RLS fix may be required if saves fail with an RLS error on `profiles`.
