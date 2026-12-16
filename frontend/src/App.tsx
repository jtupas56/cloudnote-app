import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import NotesWorkspace from './NotesWorkspace'
import type { BackendAccount, Theme } from './NotesWorkspace'

type AuthMode = 'sign-in' | 'sign-up'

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
    document.documentElement.setAttribute('data-bs-theme', theme)
    document.documentElement.style.colorScheme = theme
    document.body.dataset.bsTheme = theme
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

      const response = await fetch('/auth/me', {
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

  if (supabase && !initializing && user) {
    return (
      <NotesWorkspace
        user={user}
        theme={theme}
        authError={error}
        backendAccount={backendAccount}
        backendError={backendError}
        checkingBackend={checkingBackend}
        signOutLoading={loading}
        onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        onVerifyBackendAccount={() => void verifyBackendAccount()}
        onSignOut={() => void handleSignOut()}
      />
    )
  }

  return (
    <main className="auth-page" data-bs-theme={theme}>
      <section className="auth-showcase" aria-label="About Cloudnote">
        <div className="auth-showcase-inner">
          <a className="brand-lockup" href="/" aria-label="Cloudnote home">
            <span className="brand-mark" aria-hidden="true">c</span>
            <span>cloudnote</span>
          </a>
          <div className="showcase-copy">
            <span className="eyebrow">A little more room to think</span>
            <h1>Your thoughts,<br />beautifully gathered.</h1>
            <p>A calm, private space for the ideas you want to keep.</p>
          </div>
          <div className="note-preview" aria-hidden="true">
            <div className="preview-topline">
              <span className="preview-dot" />
              <span>MONDAY, 9:41 AM</span>
              <span className="preview-menu">•••</span>
            </div>
            <p className="preview-title">Small things worth remembering</p>
            <p className="preview-body">
              Take the long way home.<br />
              Call Maya about Saturday.<br />
              Make time for the things that matter.
            </p>
            <div className="preview-footer"><span>Personal</span><span>Just now</span></div>
          </div>
          <p className="showcase-caption">A softer place for your everyday notes.</p>
        </div>
      </section>

      <section className="auth-content">
        <header className="auth-topbar">
          <a className="brand-lockup mobile-brand" href="/" aria-label="Cloudnote home">
            <span className="brand-mark" aria-hidden="true">c</span>
            <span>cloudnote</span>
          </a>
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            aria-pressed={theme === 'dark'}
          >
            <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
            <span>{theme === 'light' ? 'Dark' : 'Light'} mode</span>
          </button>
        </header>

        {!supabase ? (
          <div className="alert theme-danger auth-alert" role="alert">
            Supabase is not configured. Add VITE_SUPABASE_URL and
            VITE_SUPABASE_PUBLISHABLE_KEY to frontend/.env.local, then restart
            the frontend.
          </div>
        ) : initializing ? (
          <div className="auth-form-wrap" aria-live="polite">
            <p className="eyebrow">Just a moment</p>
            <h2>Getting your notes ready…</h2>
          </div>
        ) : (
          <section className="auth-form-wrap">
            <div className="auth-heading">
              <p className="eyebrow">{mode === 'sign-in' ? 'Welcome back' : 'Get started'}</p>
              <h2>
                {mode === 'sign-in' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p>
                {mode === 'sign-in'
                  ? 'Sign in to continue to your notes.'
                  : 'Get started with your personal notes.'}
              </p>
              <div
                className="auth-mode-switch"
                role="group"
                aria-label="Authentication mode"
              >
                <button
                  className={mode === 'sign-in' ? 'active' : ''}
                  type="button"
                  onClick={() => changeMode('sign-in')}
                  aria-pressed={mode === 'sign-in'}
                >
                  Sign in
                </button>
                <button
                  className={mode === 'sign-up' ? 'active' : ''}
                  type="button"
                  onClick={() => changeMode('sign-up')}
                  aria-pressed={mode === 'sign-up'}
                >
                  Create account
                </button>
              </div>
            </div>

            <form className="auth-form" onSubmit={(event) => void handleSubmit(event)}>
              <div className="auth-field">
                <label htmlFor="email">Email address</label>
                <input
                  autoComplete="email"
                  className="form-control"
                  id="email"
                  name="email"
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                  type="email"
                  value={email}
                />
              </div>

              <div className="auth-field">
                <label htmlFor="password">Password</label>
                <input
                  autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
                  className="form-control"
                  id="password"
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                  type="password"
                  value={password}
                />
              </div>

              {error && <div className="alert theme-danger" role="alert">{error}</div>}
              {notice && <div className="alert theme-success" role="status">{notice}</div>}

              <button className="auth-submit" type="submit" disabled={loading}>
                {loading
                  ? 'Please wait…'
                  : mode === 'sign-up'
                    ? 'Create account'
                    : 'Sign in'}
                {!loading && <span aria-hidden="true">→</span>}
              </button>
            </form>

            <p className="auth-switch-prompt">
                {mode === 'sign-in'
                  ? 'New to Cloudnote?'
                  : 'Already have an account?'}{' '}
                <button
                  className="auth-link"
                  type="button"
                  onClick={() =>
                    changeMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
                  }
                >
                  {mode === 'sign-in' ? 'Create an account' : 'Sign in'}
                </button>
            </p>
            <p className="auth-privacy-note">
              <span aria-hidden="true">✦</span> Your notes are private and just for you.
            </p>
          </section>
        )}
      </section>
    </main>
  )
}

export default App
