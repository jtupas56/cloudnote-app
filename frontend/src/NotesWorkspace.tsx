import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import ContactDialog from './ContactDialog'

export type Theme = 'light' | 'dark'

type Note = {
  id: string
  user_id: string
  title: string
  content: string
}

type NoteDraft = {
  id: string
  title: string
  content: string
}

const AUTO_SAVE_DELAY_MS = 300

type NotesWorkspaceProps = {
  user: User
  theme: Theme
  authError: string | null
  signOutLoading: boolean
  onToggleTheme: () => void
  onSignOut: () => void
  onAccountDeleted: () => Promise<void>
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
  signOutLoading,
  onToggleTheme,
  onSignOut,
  onAccountDeleted,
}: NotesWorkspaceProps) {
  const [notes, setNotes] = useState<Note[]>([])
  const [searchQuery, setSearchQuery] = useState('')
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
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteAccountDialogOpen, setDeleteAccountDialogOpen] = useState(false)
  const [deleteAccountConfirmation, setDeleteAccountConfirmation] = useState('')
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reloadCount, setReloadCount] = useState(0)
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savePromise = useRef<Promise<boolean> | null>(null)
  const pendingSave = useRef<NoteDraft | null>(null)
  const creatingNote = useRef(false)
  const deleteAccountDialogRef = useRef<HTMLDialogElement>(null)
  const contentInputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const dialog = deleteAccountDialogRef.current
    if (!dialog) return

    if (deleteAccountDialogOpen && !dialog.open) dialog.showModal()
    if (!deleteAccountDialogOpen && dialog.open) dialog.close()
  }, [deleteAccountDialogOpen])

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
    pendingSave.current = { id: noteId, title: nextTitle, content: nextContent }
    if (savePromise.current) return savePromise.current

    const request = (async () => {
      setUpdatingNote(true)
      setSaveStatus('saving')
      setActionError(null)
      let saved = true

      while (pendingSave.current && !autoSaveTimer.current) {
        const draft = pendingSave.current
        pendingSave.current = null

        try {
          const token = await getAccessToken()
          const response = await fetch(`/notes/${encodeURIComponent(draft.id)}`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ title: draft.title, content: draft.content }),
          })
          if (!response.ok) {
            throw new Error(await responseError(response, 'Could not save your changes.'))
          }

          const result: unknown = await response.json()
          if (!isNote(result)) throw new Error('The backend returned an invalid note.')

          setNotes((current) =>
            current.map((note) => (note.id === result.id ? result : note)),
          )
        } catch (error) {
          setActionError(
            error instanceof Error ? error.message : 'Could not save your changes.',
          )
          pendingSave.current = null
          setSaveStatus('error')
          saved = false
          break
        }
      }

      setUpdatingNote(false)
      if (saved && !autoSaveTimer.current && !pendingSave.current) {
        setSaveStatus('saved')
      }
      return saved
    })()

    savePromise.current = request
    const saved = await request
    savePromise.current = null
    return saved
  }

  function scheduleAutoSave(noteId: string, nextTitle: string, nextContent: string) {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current)
    pendingSave.current = { id: noteId, title: nextTitle, content: nextContent }
    setSaveStatus('pending')
    setActionError(null)
    autoSaveTimer.current = setTimeout(() => {
      autoSaveTimer.current = null
      void persistNote(noteId, nextTitle, nextContent)
    }, AUTO_SAVE_DELAY_MS)
  }

  async function flushCurrentNote() {
    const selectedNote = notes.find((note) => note.id === selectedNoteId)
    if (!selectedNote || isCreating) return true

    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current)
      autoSaveTimer.current = null
    }

    const hasDraftChanges =
      draftTitle !== selectedNote.title || draftContent !== selectedNote.content
    if (hasDraftChanges) {
      return persistNote(selectedNote.id, draftTitle, draftContent)
    }

    return savePromise.current ?? true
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
    if (note.id === selectedNoteId) {
      if (!(await flushCurrentNote())) return
    } else if (savePromise.current && !(await savePromise.current)) {
      return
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

  function openDeleteAccountDialog() {
    setDeleteAccountConfirmation('')
    setDeleteAccountError(null)
    setDeleteAccountDialogOpen(true)
  }

  function closeDeleteAccountDialog() {
    if (deletingAccount) return
    setDeleteAccountDialogOpen(false)
    setDeleteAccountConfirmation('')
    setDeleteAccountError(null)
  }

  async function handleConfirmAccountDeletion() {
    if (deleteAccountConfirmation !== 'DELETE') return
    if (!(await flushCurrentNote())) {
      setDeleteAccountError(
        "We couldn't save your latest changes. Please try again before deleting your account.",
      )
      return
    }

    setActionError(null)
    setDeleteAccountError(null)
    setDeletingAccount(true)
    try {
      const token = await getAccessToken()
      const response = await fetch('/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        throw new Error(await responseError(response, 'Could not delete your account.'))
      }

      setDeleteAccountDialogOpen(false)
      await onAccountDeleted()
    } catch (error) {
      setDeleteAccountError(
        error instanceof Error ? error.message : 'Could not delete your account.',
      )
    } finally {
      setDeletingAccount(false)
    }
  }

  function handleTitleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return

    event.preventDefault()
    contentInputRef.current?.focus()
  }

  const selectedNote = notes.find((note) => note.id === selectedNoteId) ?? null
  const normalizedSearch = searchQuery.trim().toLowerCase()
  const visibleNotes = normalizedSearch
    ? notes.filter(
        (note) =>
          note.title.toLowerCase().includes(normalizedSearch) ||
          note.content.toLowerCase().includes(normalizedSearch),
      )
    : notes

  return (
    <main className="workspace-shell" data-bs-theme={theme}>
        <aside className="workspace-sidebar">
          <div className="workspace-brand-row">
            <a className="brand-lockup" href="/" aria-label="Cloudnote home">
              <span className="brand-mark" aria-hidden="true">c</span>
              <span>cloudnote</span>
            </a>
            <button
              className="theme-toggle"
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-pressed={theme === 'dark'}
            >
              <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
              <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
            </button>
          </div>

          <button
            className="new-note-button"
            type="button"
            disabled={loadingNotes || savingNote || updatingNote || deletingNoteId !== null}
            onClick={() => void handleStartNewNote()}
          >
            <span aria-hidden="true">+</span> New note
          </button>

          {!loadingNotes && !loadError && notes.length > 0 && (
            <div className="note-search">
              <input
                aria-label="Search notes"
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search notes"
                type="search"
                value={searchQuery}
              />
            </div>
          )}

          <div className="notes-list-heading">
            <span>Your notes</span>
            <span className="notes-count">{notes.length}</span>
          </div>
          {loadingNotes ? (
            <p className="sidebar-message" role="status">Loading notes…</p>
          ) : loadError ? (
            <div className="sidebar-error">
              <p role="alert">{loadError}</p>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                Try again
              </button>
            </div>
          ) : notes.length === 0 ? (
            <p className="sidebar-message">
              No notes yet. Create your first note to get started.
            </p>
          ) : visibleNotes.length === 0 ? (
            <p className="sidebar-message" role="status">
              No results for “{searchQuery.trim()}”. Try a different search.
            </p>
          ) : (
            <nav className="notes-list" aria-label="Notes">
              <ul>
                {visibleNotes.map((note) => (
                  <li
                    className={selectedNoteId === note.id && !isCreating ? 'selected' : ''}
                    key={note.id}
                  >
                    <button
                      className="note-list-item"
                      type="button"
                      onClick={() => void handleSelectNote(note)}
                      disabled={updatingNote || deletingNoteId !== null}
                      aria-pressed={selectedNoteId === note.id && !isCreating}
                    >
                      <span className="note-list-title">
                        {note.title || 'Untitled note'}
                      </span>
                      <span className="note-list-excerpt">
                        {note.content || 'No content yet'}
                      </span>
                    </button>
                    <button
                      className="delete-note-button"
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

          <div className="account-footer">
            <div className="account-identity">
              <span className="account-avatar" aria-hidden="true">
                {(user.email?.[0] ?? 'U').toUpperCase()}
              </span>
              <span className="account-email">{user.email}</span>
            </div>
            {authError && (
              <p className="account-error" role="alert">{authError}</p>
            )}
            <div className="account-actions">
              <ContactDialog placement="sidebar" />
              <button
                className="sign-out-button"
                type="button"
                onClick={() => void handleSignOut()}
                disabled={
                  signOutLoading ||
                  savingNote ||
                  updatingNote ||
                  deletingNoteId !== null ||
                  deletingAccount
                }
              >
                {signOutLoading ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
            <button
              className="delete-account-button"
              type="button"
              onClick={openDeleteAccountDialog}
              disabled={
                signOutLoading ||
                savingNote ||
                updatingNote ||
                deletingNoteId !== null ||
                deletingAccount
              }
            >
              Delete account
            </button>
          </div>
        </aside>

        <dialog
          aria-labelledby="delete-account-dialog-title"
          className="contact-dialog delete-account-dialog"
          onCancel={(event) => {
            event.preventDefault()
            closeDeleteAccountDialog()
          }}
          onClose={() => setDeleteAccountDialogOpen(false)}
          ref={deleteAccountDialogRef}
        >
          <div className="contact-dialog-heading">
            <div>
              <p className="eyebrow">ACCOUNT SETTINGS</p>
              <h2 id="delete-account-dialog-title">Delete your account?</h2>
            </div>
            <button
              aria-label="Close delete account dialog"
              className="contact-close"
              onClick={closeDeleteAccountDialog}
              type="button"
              disabled={deletingAccount}
            >
              ×
            </button>
          </div>
          <p className="contact-description">
            Your account and all associated notes will be permanently deleted. This action cannot be undone.
          </p>
          <form
            className="delete-account-form"
            onSubmit={(event) => {
              event.preventDefault()
              void handleConfirmAccountDeletion()
            }}
          >
            <label htmlFor="delete-account-confirmation">
              Enter <strong>DELETE</strong> to confirm
            </label>
            <input
              autoComplete="off"
              autoFocus
              className="delete-account-input"
              id="delete-account-confirmation"
              onChange={(event) => setDeleteAccountConfirmation(event.target.value)}
              placeholder="DELETE"
              spellCheck={false}
              value={deleteAccountConfirmation}
            />
            {deleteAccountError && (
              <p className="delete-account-error" role="alert">{deleteAccountError}</p>
            )}
            <div className="delete-account-actions">
              <button
                className="delete-account-cancel"
                disabled={deletingAccount}
                onClick={closeDeleteAccountDialog}
                type="button"
              >
                Cancel
              </button>
              <button
                className="delete-account-confirm"
                disabled={deleteAccountConfirmation !== 'DELETE' || deletingAccount}
                type="submit"
              >
                {deletingAccount ? 'Deleting…' : 'Delete my account'}
              </button>
            </div>
          </form>
        </dialog>

        <section className="editor-area">
          <div className="editor-topbar">
            <div>
              <p className="editor-kicker">PERSONAL SPACE</p>
              <p className="editor-page-title">Your workspace</p>
            </div>
            <span className={`save-indicator save-${saveStatus}`} role="status">
              <span aria-hidden="true" />
              {saveStatus === 'pending'
                ? 'Unsaved changes'
                : saveStatus === 'saving'
                  ? 'Saving…'
                  : saveStatus === 'error'
                    ? 'Could not save'
                    : 'All changes saved'}
            </span>
          </div>
          <div className="editor-content">
            {actionError && (
              <div className="alert theme-danger editor-alert" role="alert">
                {actionError}
              </div>
            )}
            {loadingNotes ? (
              <p className="editor-loading" role="status">Loading your notes…</p>
            ) : isCreating || !selectedNote ? (
              <div className="note-editor">
                <span className="editor-kicker">NEW NOTE</span>
                <input
                  autoFocus
                  aria-label="Note title"
                  className="note-title-input"
                  maxLength={200}
                  onKeyDown={handleTitleKeyDown}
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
                  className="note-content-input"
                  maxLength={100_000}
                  ref={contentInputRef}
                  onChange={(event) => {
                    const nextContent = event.target.value
                    setContent(nextContent)
                    if (title.trim() || nextContent.trim()) {
                      void createNote(title, nextContent)
                    }
                  }}
                  placeholder="Start writing your note…"
                  rows={16}
                  disabled={savingNote}
                  value={content}
                />
                {savingNote && (
                  <p className="creating-indicator" role="status">
                    Creating note…
                  </p>
                )}
              </div>
            ) : (
              <div className="note-editor">
                <span className="editor-kicker">NOTE</span>
                <input
                  aria-label="Note title"
                  className="note-title-input"
                  maxLength={200}
                  onKeyDown={handleTitleKeyDown}
                  onChange={(event) => {
                    const nextTitle = event.target.value
                    setDraftTitle(nextTitle)
                    scheduleAutoSave(selectedNote.id, nextTitle, draftContent)
                  }}
                  placeholder="Untitled note"
                  value={draftTitle}
                />
                <textarea
                  aria-label="Note content"
                  className="note-content-input"
                  maxLength={100_000}
                  ref={contentInputRef}
                  onChange={(event) => {
                    const nextContent = event.target.value
                    setDraftContent(nextContent)
                    scheduleAutoSave(selectedNote.id, draftTitle, nextContent)
                  }}
                  placeholder="Start writing your note…"
                  rows={16}
                  value={draftContent}
                />
                <div className="editor-actions">
                  {saveStatus === 'error' && (
                    <button
                      className="secondary-button"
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
    </main>
  )
}

export default NotesWorkspace
