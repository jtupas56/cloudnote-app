import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import ContactDialog from './ContactDialog'
import NotesWorkspace from './NotesWorkspace'
import type { Theme } from './NotesWorkspace'

type AuthMode = 'sign-in' | 'sign-up'

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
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
        setNotice('Check your inbox for a confirmation link to complete registration.')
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
    } catch (caughtError) {
      setError(errorMessage(caughtError, 'Could not sign out.'))
    } finally {
      setLoading(false)
    }
  }

  async function handleAccountDeleted() {
    if (!supabase) return

    const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
    if (signOutError) throw signOutError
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
        signOutLoading={loading}
        onToggleTheme={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        onSignOut={() => void handleSignOut()}
        onAccountDeleted={handleAccountDeleted}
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
            <span className="eyebrow">YOUR IDEAS, IN ONE PLACE</span>
            <h1> Capture thoughts.<br />Stay organized.</h1>
            <p>Keep notes, plans, and reminders together in a private workspace.</p>
          </div>
          <div className="note-preview" aria-hidden="true">
            <div className="preview-topline">
              <span className="preview-dot" />
              <span>MONDAY, 9:41 AM</span>
              <span className="preview-menu">•••</span>
            </div>
            <p className="preview-title">Weekly priorities</p>
            <p className="preview-body">
              Confirm the project scope.<br />
              Capture decisions and next steps.<br />
              Keep key details in one place.
            </p>
            <div className="preview-footer"><span>Personal</span><span>Just now</span></div>
          </div>
          <p className="showcase-caption">A simple workspace for everyday notes.</p>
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
            <p className="eyebrow">PREPARING YOUR WORKSPACE</p>
            <h2>Loading your workspace…</h2>
          </div>
        ) : (
          <section className="auth-form-wrap">
            <div className="auth-heading">
              <p className="eyebrow">{mode === 'sign-in' ? 'ACCOUNT ACCESS' : 'GET STARTED'}</p>
              <h2>
                {mode === 'sign-in' ? 'Sign in to Cloudnote' : 'Create your account'}
              </h2>
              <p>
                {mode === 'sign-in'
                  ? 'Access your notes and continue where you left off.'
                  : 'Create your workspace and keep your notes organized.'}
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
              <span aria-hidden="true">✦</span> Your notes are private to your account.
            </p>
            <div className="auth-contact">
              <ContactDialog placement="auth" />
            </div>
          </section>
        )}
      </section>
    </main>
  )
}

export default App
