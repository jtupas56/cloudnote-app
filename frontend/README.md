# FastAPI + React

## Configure Supabase Auth

The frontend uses Supabase's built-in email and password authentication.
Create `frontend/.env.local` and set `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` from your Supabase project's API settings.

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

The Contact link opens a short form. Submitting it shows an in-page
confirmation; messages are not delivered or stored.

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
requests for `/notes` and `/account` to the FastAPI server at
`http://127.0.0.1:8000`.

## Tests

Run backend API integration tests from `backend` with `uv run pytest -q`.
From `frontend`, run unit tests with `npm test`, check the build with
`npm run build`, and lint with `npm run lint`.

To watch the E2E flow in a browser and generate a report, run these commands
from `frontend`:

```bash
npm run test:e2e -- --headed --reporter=html
npx playwright show-report
```

Install the browser once if needed with `npx playwright install chromium`.
The E2E suite covers account creation, sign-in and sign-out, account deletion
confirmation, note CRUD, and note search using mocked Supabase Auth and API
responses. It does not create real Supabase accounts, require credentials, or
change database data.

## Deployment

The GitHub Actions workflow runs tests on pushes and pull requests. A push to
`main` deploys the frontend and backend together to FastAPI Cloud after CI
passes. Configure the repository secrets `FASTAPI_CLOUD_TOKEN`,
`FASTAPI_CLOUD_APP_ID`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY`.
Set the repository Actions variable `FASTAPI_CLOUD_DEPLOY_ENABLED` to `true`
to enable deployments after the app and secrets are configured.
Configure `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as runtime secrets in
the FastAPI Cloud app as well. Add `SUPABASE_SECRET_KEY` as a runtime secret
there to enable account deletion; do not add it to frontend variables or expose
it in the browser.
