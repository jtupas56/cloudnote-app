import { useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

export type Theme = 'light' | 'dark'
export type BackendAccount = { id: string; email: string | null }

type Note = {
  id: string
  user_id: string
  title: string
  content: string
}

type NotesWorkspaceProps = {
  user: User
  theme: Theme
  authError: string | null
  backendAccount: BackendAccount | null
  backendError: string | null
  checkingBackend: boolean
  signOutLoading: boolean
  onToggleTheme: () => void
  onVerifyBackendAccount: () => void
  onSignOut: () => void
}

function isNote(value: unknown): value is Note {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'user_id' in value &&
    typeof value.user_id === 'string' &&
    'title' in value &&
    typeof value.title === 'string' &&
    'content' in value &&
    typeof value.content === 'string'
  )
}

function isNoteList(value: unknown): value is Note[] {
  return Array.isArray(value) && value.every(isNote)
}

function responseDetail(value: unknown) {
  return typeof value === 'object' &&
    value !== null &&
    'detail' in value &&
    typeof value.detail === 'string'
    ? value.detail
    : null
}

async function responseError(response: Response, fallback: string) {
  try {
    return responseDetail(await response.json()) ?? fallback
  } catch (error) {
    if (error instanceof SyntaxError) return fallback
    throw error
  }
}

async function getAccessToken() {
  if (!supabase) throw new Error('Supabase is not configured.')

  const { data, error } = await supabase.auth.getSession()
  if (error) throw error
  const token = data.session?.access_token
  if (!token) throw new Error('Your session expired. Please sign in again.')
  return token
}

function NotesWorkspace({
  user,
  theme,
  authError,
  backendAccount,
  backendError,
  checkingBackend,
  signOutLoading,
  onToggleTheme,
  onVerifyBackendAccount,
  onSignOut,
}: NotesWorkspaceProps) {
  const [notes, setNotes] = useState<Note[]>([])
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [loadingNotes, setLoadingNotes] = useState(true)
  const [savingNote, setSavingNote] = useState(false)
  const [updatingNote, setUpdatingNote] = useState(false)
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reloadCount, setReloadCount] = useState(0)
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savePromise = useRef<Promise<boolean> | null>(null)
  const creatingNote = useRef(false)

  useEffect(() => {
    let active = true

    async function loadNotes() {
      setLoadingNotes(true)
      setLoadError(null)

      try {
        const token = await getAccessToken()
        const response = await fetch('/notes', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!response.ok) {
          throw new Error(await responseError(response, 'Could not load your notes.'))
        }

        const result: unknown = await response.json()
        if (!isNoteList(result)) {
          throw new Error('The backend returned an invalid notes list.')
        }
        if (!active) return

        setNotes(result)
        setSelectedNoteId(result[0]?.id ?? null)
        setIsCreating(result.length === 0)
        setDraftTitle(result[0]?.title ?? '')
        setDraftContent(result[0]?.content ?? '')
        setSaveStatus('saved')
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'Could not load your notes.',
          )
        }
      } finally {
        if (active) setLoadingNotes(false)
      }
    }

    void loadNotes()
    return () => {
      active = false
    }
  }, [user.id, reloadCount])

  useEffect(() => {
    if (saveStatus !== 'pending' && saveStatus !== 'saving') return

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [saveStatus])

  async function createNote(nextTitle: string, nextContent: string) {
    if (creatingNote.current) return
    creatingNote.current = true
    setActionError(null)
    setSavingNote(true)

    try {
      const token = await getAccessToken()
      const noteTitle = nextTitle.trim() ? nextTitle : 'Untitled note'
      const response = await fetch('/notes', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: noteTitle, content: nextContent }),
      })
      if (!response.ok) {
        throw new Error(await responseError(response, 'Could not create the note.'))
      }

      const result: unknown = await response.json()
      if (!isNote(result)) throw new Error('The backend returned an invalid note.')

      setNotes((current) => [result, ...current])
      setSelectedNoteId(result.id)
      setIsCreating(false)
      setDraftTitle(result.title)
      setDraftContent(result.content)
      setTitle(result.title)
      setContent(result.content)
      setSaveStatus('saved')
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not create the note.',
      )
    } finally {
      creatingNote.current = false
      setSavingNote(false)
    }
  }

  async function persistNote(noteId: string, nextTitle: string, nextContent: string) {
    if (savePromise.current) return savePromise.current

    const request = (async () => {
      setUpdatingNote(true)
      setSaveStatus('saving')
      setActionError(null)

      try {
        const token = await getAccessToken()
        const response = await fetch(`/notes/${encodeURIComponent(noteId)}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ title: nextTitle, content: nextContent }),
        })
        if (!response.ok) {
          throw new Error(await responseError(response, 'Could not save your changes.'))
        }

        const result: unknown = await response.json()
        if (!isNote(result)) throw new Error('The backend returned an invalid note.')

        setNotes((current) =>
          current.map((note) => (note.id === result.id ? result : note)),
        )
        if (selectedNoteId === noteId) {
          setDraftTitle(result.title)
          setDraftContent(result.content)
          setSaveStatus('saved')
        }
        return true
      } catch (error) {
        setActionError(
          error instanceof Error ? error.message : 'Could not save your changes.',
        )
        if (selectedNoteId === noteId) setSaveStatus('error')
        return false
      } finally {
        setUpdatingNote(false)
      }
    })()

    savePromise.current = request
    const saved = await request
    savePromise.current = null
    return saved
  }

  function scheduleAutoSave(noteId: string, nextTitle: string, nextContent: string) {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current)
    setSaveStatus('pending')
    setActionError(null)
    autoSaveTimer.current = setTimeout(() => {
      autoSaveTimer.current = null
      void persistNote(noteId, nextTitle, nextContent)
    }, 700)
  }

  async function flushCurrentNote() {
    const selectedNote = notes.find((note) => note.id === selectedNoteId)
    if (!selectedNote || isCreating) return true
    if (savePromise.current) return savePromise.current

    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current)
      autoSaveTimer.current = null
    }

    if (
      draftTitle === selectedNote.title &&
      draftContent === selectedNote.content
    ) {
      return true
    }

    return persistNote(selectedNote.id, draftTitle, draftContent)
  }

  async function handleStartNewNote() {
    if (!(await flushCurrentNote())) return
    setActionError(null)
    setTitle('Untitled note')
    setContent('')
    setIsCreating(true)
    await createNote('Untitled note', '')
  }

  async function handleSelectNote(note: Note) {
    if (!(await flushCurrentNote())) return
    setSelectedNoteId(note.id)
    setDraftTitle(note.title)
    setDraftContent(note.content)
    setSaveStatus('saved')
    setIsCreating(false)
    setActionError(null)
  }

  async function handleDeleteNote(note: Note) {
    setActionError(null)
    if (savePromise.current && !(await savePromise.current)) return
    if (note.id === selectedNoteId && autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current)
      autoSaveTimer.current = null
    }
    setDeletingNoteId(note.id)

    try {
      const token = await getAccessToken()
      const response = await fetch(`/notes/${encodeURIComponent(note.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        throw new Error(await responseError(response, 'Could not delete the note.'))
      }

      const remainingNotes = notes.filter((item) => item.id !== note.id)
      setNotes(remainingNotes)
      if (selectedNoteId === note.id) {
        const nextNote = remainingNotes[0] ?? null
        setSelectedNoteId(nextNote?.id ?? null)
        setDraftTitle(nextNote?.title ?? '')
        setDraftContent(nextNote?.content ?? '')
        setSaveStatus('saved')
        setIsCreating(remainingNotes.length === 0)
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not delete the note.',
      )
    } finally {
      setDeletingNoteId(null)
    }
  }

  async function handleSignOut() {
    if (!(await flushCurrentNote())) return
    onSignOut()
  }

  const selectedNote = notes.find((note) => note.id === selectedNoteId) ?? null

  return (
    <main className="container-fluid min-vh-100 bg-2" data-bs-theme={theme}>
      <div className="row min-vh-100">
        <aside className="col-12 md:col-3 border-end p-3 d-flex flex-column">
          <div className="mb-4 d-flex align-items-center justify-content-between">
            <div>
              <p className="mb-0 fs-5 fw-bold">Cloudnote</p>
              <p className="mb-0 small fg-secondary">Your notes</p>
            </div>
            <button
              className="btn btn-outline theme-secondary btn-sm rounded-pill"
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-pressed={theme === 'dark'}
            >
              <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
              {' '}
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>

          <button
            className="btn btn-solid theme-primary w-100 mb-4"
            type="button"
            disabled={loadingNotes || savingNote || updatingNote || deletingNoteId !== null}
            onClick={() => void handleStartNewNote()}
          >
            + New note
          </button>

          <p className="mb-2 small fw-semibold text-uppercase fg-secondary">
            Notes <span className="ms-1">({notes.length})</span>
          </p>
          {loadingNotes ? (
            <p className="small fg-secondary" role="status">Loading notes…</p>
          ) : loadError ? (
            <div>
              <p className="small fg-danger" role="alert">{loadError}</p>
              <button
                className="btn btn-outline theme-secondary btn-sm"
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                Try again
              </button>
            </div>
          ) : notes.length === 0 ? (
            <p className="small fg-secondary">No notes yet.</p>
          ) : (
            <nav className="overflow-y-auto" aria-label="Notes">
              <ul className="list-unstyled d-grid gap-2">
                {notes.map((note) => (
                  <li
                    className={`d-flex align-items-center rounded-3 ${selectedNoteId === note.id && !isCreating ? 'bg-3' : ''}`}
                    key={note.id}
                  >
                    <button
                      className="btn btn-text text-start flex-grow-1 text-truncate"
                      type="button"
                      onClick={() => void handleSelectNote(note)}
                      disabled={updatingNote || deletingNoteId !== null}
                      aria-pressed={selectedNoteId === note.id && !isCreating}
                    >
                      <span className="d-block fw-semibold text-truncate">
                        {note.title || 'Untitled note'}
                      </span>
                      <span className="d-block small fg-secondary text-truncate">
                        {note.content || 'No content'}
                      </span>
                    </button>
                    <button
                      className="btn btn-text theme-danger btn-sm"
                      type="button"
                      onClick={() => void handleDeleteNote(note)}
                      disabled={deletingNoteId !== null || updatingNote}
                      aria-label={`Delete ${note.title || 'untitled note'}`}
                      title="Delete note"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <div className="mt-auto pt-3 border-top">
            <p className="mb-2 small text-break">{user.email}</p>
            {authError && (
              <p className="small fg-danger" role="alert">{authError}</p>
            )}
            <details className="mb-2 small">
              <summary className="fg-secondary">Account check</summary>
              <div className="mt-2">
                <button
                  className="btn btn-outline theme-secondary btn-sm"
                  type="button"
                  onClick={onVerifyBackendAccount}
                  disabled={checkingBackend}
                >
                  {checkingBackend ? 'Checking…' : 'Test FastAPI account lookup'}
                </button>
                {backendAccount && (
                  <p className="mt-2 mb-0 text-break" role="status">
                    Verified {backendAccount.email} (ID: {backendAccount.id})
                  </p>
                )}
                {backendError && (
                  <p className="mt-2 mb-0 fg-danger" role="alert">{backendError}</p>
                )}
              </div>
            </details>
            <button
              className="btn btn-outline theme-secondary btn-sm w-100"
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signOutLoading || updatingNote}
            >
              {signOutLoading ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </aside>

        <section className="col-12 md:col-9 p-4 md:p-5 min-vh-100">
          <div className="d-flex flex-column h-100">
            {actionError && (
              <div className="alert theme-danger" role="alert">
                {actionError}
              </div>
            )}
            {loadingNotes ? (
              <p className="fg-secondary" role="status">Loading your notes…</p>
            ) : isCreating || !selectedNote ? (
              <div className="d-flex flex-column">
                <input
                  autoFocus
                  aria-label="Note title"
                  className="form-control border-0 shadow-none bg-transparent px-0 fs-2 fw-bold mb-3"
                  maxLength={200}
                  onChange={(event) => {
                    const nextTitle = event.target.value
                    setTitle(nextTitle)
                    if (nextTitle.trim() || content.trim()) {
                      void createNote(nextTitle, content)
                    }
                  }}
                  placeholder="Untitled note"
                  disabled={savingNote}
                  value={title}
                />
                <textarea
                  aria-label="Note content"
                  className="form-control border-0 shadow-none bg-transparent px-0 flex-grow-1"
                  maxLength={100_000}
                  onChange={(event) => {
                    const nextContent = event.target.value
                    setContent(nextContent)
                    if (title.trim() || nextContent.trim()) {
                      void createNote(title, nextContent)
                    }
                  }}
                  placeholder="Start writing…"
                  rows={16}
                  style={{ minHeight: '60vh', resize: 'none' }}
                  disabled={savingNote}
                  value={content}
                />
                {savingNote && (
                  <p className="mt-3 small fg-secondary" role="status">
                    Creating note…
                  </p>
                )}
              </div>
            ) : (
              <div className="d-flex flex-column">
                <input
                  aria-label="Note title"
                  className="form-control border-0 shadow-none bg-transparent px-0 fs-2 fw-bold mb-3"
                  maxLength={200}
                  onChange={(event) => {
                    const nextTitle = event.target.value
                    setDraftTitle(nextTitle)
                    scheduleAutoSave(selectedNote.id, nextTitle, draftContent)
                  }}
                  placeholder="Untitled note"
                  disabled={updatingNote}
                  value={draftTitle}
                />
                <textarea
                  aria-label="Note content"
                  className="form-control border-0 shadow-none bg-transparent px-0 flex-grow-1"
                  maxLength={100_000}
                  onChange={(event) => {
                    const nextContent = event.target.value
                    setDraftContent(nextContent)
                    scheduleAutoSave(selectedNote.id, draftTitle, nextContent)
                  }}
                  placeholder="Start writing…"
                  rows={16}
                  style={{ minHeight: '60vh', resize: 'none' }}
                  disabled={updatingNote}
                  value={draftContent}
                />
                <div className="mt-3 d-flex align-items-center gap-3">
                  <span className="small fg-secondary" role="status">
                    {saveStatus === 'pending'
                      ? 'Saving soon…'
                      : saveStatus === 'saving'
                        ? 'Saving…'
                        : saveStatus === 'error'
                          ? 'Could not save'
                          : 'Saved'}
                  </span>
                  {saveStatus === 'error' && (
                    <button
                      className="btn btn-outline theme-secondary btn-sm"
                      type="button"
                      onClick={() =>
                        scheduleAutoSave(selectedNote.id, draftTitle, draftContent)
                      }
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}

export default NotesWorkspace
