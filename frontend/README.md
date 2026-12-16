# FastAPI + React

## Configure Supabase Auth

The frontend uses Supabase's built-in email and password authentication. Copy
`.env.example` to `.env.local` and set the project URL and publishable key from
your Supabase project's API settings:

```bash
cp .env.example .env.local
```

In the Supabase dashboard, enable the Email provider and add the Vite local URL
(`http://localhost:5173/**`) under **Authentication → URL Configuration →
Redirect URLs**. Email confirmation follows your project's Supabase Auth
settings; when confirmation is required, the app asks the user to check their
email.

## GitHub Actions keep-alive

The `public.notes` table must exist with row-level security enabled. The
backend uses the signed-in user's session token for note access, so policies
must restrict each user to their own rows. The workflow's anonymous query can
check that the table exists but cannot read users' notes. If your table only
has `id`, `title`, and `content`, add the `user_id` ownership column and
owner-only RLS policies in the Supabase SQL Editor before using the app.

After signing in, the app lists notes in the left sidebar. **New note** creates
a blank note; when the account has no notes, typing in the editor creates its
first note automatically. Title and content edits auto-save through the FastAPI
backend, and the sidebar delete button removes notes.

The Contact link opens a short form that prepares an email draft in the
visitor's email app. The visitor chooses the recipient and sends the message;
Cloudnote does not store or send contact submissions.

Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as GitHub Actions repository
secrets. Then run **Actions → Supabase keep-alive → Run workflow** to verify it.

## Run locally

Start the backend from the `backend` directory:

```bash
uv run fastapi dev
```

In another terminal, start the frontend from the `frontend` directory:

```bash
npm run dev
```

Open the frontend URL printed by Vite. The Vite development server forwards
requests for `/notes` to the FastAPI server at `http://127.0.0.1:8000`.

## Tests

Run backend API integration tests from `backend` with `uv run pytest -q`, and
frontend unit tests from `frontend` with `npm test`. Run Playwright end-to-end
tests from `frontend` with `npm run test:e2e`; install its browser once with
`npx playwright install chromium`. The E2E suite covers the sign-in screen and
a mocked signed-in note CRUD flow. Its session and API are local test fixtures,
so it does not require Supabase credentials or change database data.

## Deployment

The GitHub Actions workflow runs tests on pushes and pull requests. A push to
`main` deploys the frontend and backend together to FastAPI Cloud after CI
passes. Configure the repository secrets `FASTAPI_CLOUD_TOKEN`,
`FASTAPI_CLOUD_APP_ID`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`.
Set the repository Actions variable `FASTAPI_CLOUD_DEPLOY_ENABLED` to `true`
to enable deployments after the app and secrets are configured.
Configure `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as runtime secrets in
the FastAPI Cloud app as well.
