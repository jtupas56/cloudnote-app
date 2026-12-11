# Cloudnote backend

FastAPI validates signed-in Supabase sessions at `GET /auth/me` and provides
user-scoped note CRUD at `/notes`. The notes endpoints forward the user's
bearer token and the publishable key to Supabase PostgREST, so the existing
row-level security policies apply. No service-role key is needed.

The `public.notes` table must already exist with `id`, `user_id`, `title`,
`content`, `created_at`, and `updated_at` columns. Enable row-level security
and restrict reads and writes to the authenticated owner (`user_id = auth.uid()`).

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/notes` | Create a note (`title`, `content`) |
| `GET` | `/notes` | List the signed-in user's notes |
| `GET` | `/notes/{note_id}` | Get one note |
| `PUT` | `/notes/{note_id}` | Replace a note's title and content |
| `DELETE` | `/notes/{note_id}` | Delete a note |

All note endpoints require `Authorization: Bearer <Supabase access token>`.

## Run locally

```bash
uv run fastapi dev
```

Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `backend/.env.local`.
Run `uv run pytest` to test the CRUD API and check that Supabase can read the
notes table using the configured publishable key. The database check is
read-only.
