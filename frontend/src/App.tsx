import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

type AuthMode = 'sign-in' | 'sign-up'
type Theme = 'light' | 'dark'
type BackendAccount = { id: string; email: string | null }

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function isBackendAccount(value: unknown): value is BackendAccount {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'email' in value &&
    (typeof value.email === 'string' || value.email === null)
  )
}

function responseDetail(value: unknown) {
  return typeof value === 'object' &&
    value !== null &&
    'detail' in value &&
    typeof value.detail === 'string'
    ? value.detail
    : null
}

function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    window.localStorage.getItem('cloudnote-theme') === 'dark' ? 'dark' : 'light',
  )
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [initializing, setInitializing] = useState(Boolean(supabase))
  const [backendAccount, setBackendAccount] = useState<BackendAccount | null>(null)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [checkingBackend, setCheckingBackend] = useState(false)

  useEffect(() => {
    window.localStorage.setItem('cloudnote-theme', theme)
  }, [theme])

  useEffect(() => {
    if (!supabase) {
      return
    }

    const client = supabase
    let active = true
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null)
    })

    async function loadSession() {
      try {
        const { data, error: sessionError } = await client.auth.getSession()
        if (!active) return
        if (sessionError) throw sessionError
        setUser(data.session?.user ?? null)
      } catch (caughtError) {
        if (active) setError(errorMessage(caughtError, 'Could not load your session.'))
      } finally {
        if (active) setInitializing(false)
      }
    }

    void loadSession()
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return

    setError(null)
    setNotice(null)
    setLoading(true)

    try {
      const request =
        mode === 'sign-up'
          ? supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: window.location.origin },
            })
          : supabase.auth.signInWithPassword({
              email,
              password,
            })
      const { data, error } = await request
      if (error) throw error
      if (mode === 'sign-up' && !data.session) {
        setNotice('Check your email for a confirmation link to finish signing up.')
      }
    } catch (caughtError) {
      setError(errorMessage(caughtError, 'The authentication request could not be completed.'))
    } finally {
      setLoading(false)
    }
  }

  async function handleSignOut() {
    if (!supabase) return

    setError(null)
    setLoading(true)
    try {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError
      setBackendAccount(null)
      setBackendError(null)
    } catch (caughtError) {
      setError(errorMessage(caughtError, 'Could not sign out.'))
    } finally {
      setLoading(false)
    }
  }

  async function verifyBackendAccount() {
    if (!supabase) return

    setCheckingBackend(true)
    setBackendAccount(null)
    setBackendError(null)
    try {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      const accessToken = data.session?.access_token
      if (!accessToken) throw new Error('Sign in before checking the backend.')

      const response = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const result: unknown = await response.json()
      if (!response.ok)
        throw new Error(responseDetail(result) ?? 'The backend could not verify the account.')
      if (!isBackendAccount(result)) throw new Error('The backend returned an invalid account.')
      setBackendAccount(result)
    } catch (caughtError) {
      setBackendError(errorMessage(caughtError, 'The backend account check failed.'))
    } finally {
      setCheckingBackend(false)
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError(null)
    setNotice(null)
  }

  return (
    <main
      className="container-fluid d-flex min-vh-100 align-items-center justify-content-center bg-2 py-4"
      data-bs-theme={theme}
    >
      <div className="w-100 px-3" style={{ maxWidth: '26rem' }}>
        <header className="mb-4 d-flex align-items-center justify-content-between">
          <div>
            <p className="mb-0 fs-5 fw-bold">Cloudnote</p>
            <p className="mb-0 small fg-secondary">A quieter place for your thoughts</p>
          </div>
          <button
            className="btn btn-outline theme-secondary btn-sm rounded-pill"
            type="button"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            aria-pressed={theme === 'dark'}
          >
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            {' '}
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
        </header>

        {!supabase ? (
          <div className="alert theme-danger" role="alert">
            Supabase is not configured. Add VITE_SUPABASE_URL and
            VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.local, then restart
            the frontend.
          </div>
        ) : initializing ? (
          <div className="card border-0 rounded-4 shadow" aria-live="polite">
            <div className="card-body p-4">Loading your account…</div>
          </div>
        ) : user ? (
          <section className="card border-0 rounded-4 shadow" aria-live="polite">
            <div className="card-body d-grid gap-3 p-4">
              <div>
                <h1 className="h4 mb-2 fw-bold">Your account is ready</h1>
                <p className="mb-0 fg-secondary text-break">{user.email}</p>
              </div>
              <button
                className="btn btn-solid theme-primary"
                type="button"
                onClick={() => void verifyBackendAccount()}
                disabled={checkingBackend}
              >
                {checkingBackend
                  ? 'Checking backend…'
                  : 'Test FastAPI account lookup'}
              </button>
              {backendAccount && (
                <div className="alert theme-success mb-0" role="status">
                  FastAPI verified: {backendAccount.email} (ID:{' '}
                  {backendAccount.id})
                </div>
              )}
              {backendError && (
                <div className="alert theme-danger mb-0" role="alert">
                  {backendError}
                </div>
              )}
              <button
                className="btn btn-outline theme-secondary"
                type="button"
                onClick={() => void handleSignOut()}
                disabled={loading}
              >
                {loading ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </section>
        ) : (
          <section className="card border-0 rounded-4 shadow">
            <div className="card-body p-4">
              <h1 className="h3 mb-2 fw-bold">
                {mode === 'sign-in' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="mb-4 fg-secondary">
                {mode === 'sign-in'
                  ? 'Sign in to continue to your notes.'
                  : 'Get started with your personal notes.'}
              </p>
              <div
                className="btn-group w-100"
                role="group"
                aria-label="Authentication mode"
              >
                <button
                  className={`btn ${mode === 'sign-in' ? 'btn-solid theme-primary' : 'btn-outline theme-primary'}`}
                  type="button"
                  onClick={() => changeMode('sign-in')}
                  aria-pressed={mode === 'sign-in'}
                >
                  Sign in
                </button>
                <button
                  className={`btn ${mode === 'sign-up' ? 'btn-solid theme-primary' : 'btn-outline theme-primary'}`}
                  type="button"
                  onClick={() => changeMode('sign-up')}
                  aria-pressed={mode === 'sign-up'}
                >
                  Create account
                </button>
              </div>

              <form className="mt-4" onSubmit={(event) => void handleSubmit(event)}>
                <div className="mb-3">
                  <label className="form-label fw-semibold" htmlFor="email">
                    Email
                  </label>
                  <input
                    autoComplete="email"
                    className="form-control"
                    id="email"
                    name="email"
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    type="email"
                    value={email}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label fw-semibold" htmlFor="password">
                    Password
                  </label>
                  <input
                    autoComplete={
                      mode === 'sign-up' ? 'new-password' : 'current-password'
                    }
                    className="form-control"
                    id="password"
                    name="password"
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    type="password"
                    value={password}
                  />
                </div>

                {error && (
                  <div className="alert theme-danger" role="alert">
                    {error}
                  </div>
                )}
                {notice && (
                  <div className="alert theme-success" role="status">
                    {notice}
                  </div>
                )}

                <button
                  className="btn btn-solid theme-primary w-100"
                  type="submit"
                  disabled={loading}
                >
                  {loading
                    ? 'Please wait…'
                    : mode === 'sign-up'
                      ? 'Create account'
                      : 'Sign in'}
                </button>
              </form>

              <p className="mb-0 mt-4 text-center fg-secondary">
                {mode === 'sign-in'
                  ? 'New to Cloudnote?'
                  : 'Already have an account?'}{' '}
                <button
                  className="btn btn-text theme-primary p-0 fw-semibold text-decoration-none"
                  type="button"
                  onClick={() =>
                    changeMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
                  }
                >
                  {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
                </button>
              </p>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default App
