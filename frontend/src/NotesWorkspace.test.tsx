import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { User } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NotesWorkspace from './NotesWorkspace'

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(),
}))

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: { getSession },
  },
}))

const note = {
  id: 'note-1',
  user_id: 'user-1',
  title: 'A note',
  content: 'Starting text',
}

describe('NotesWorkspace autosave', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token' } },
      error: null,
    })

  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps the editor active and saves the latest draft while a save is in flight', async () => {
    const putResolvers: Array<(response: Response) => void> = []
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Promise<Response>((resolve) => putResolvers.push(resolve))
      }
      return Promise.resolve(
        new Response(JSON.stringify([note]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <NotesWorkspace
        user={{ id: 'user-1', email: 'person@example.com' } as User}
        theme="light"
        authError={null}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />,
    )

    const editor = await screen.findByRole('textbox', { name: 'Note content' })
    vi.useFakeTimers()

    fireEvent.change(editor, { target: { value: 'First draft' } })
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(putResolvers).toHaveLength(1)
    expect((editor as HTMLTextAreaElement).disabled).toBe(false)

    fireEvent.change(editor, { target: { value: 'Latest draft' } })
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    await act(async () => {
      putResolvers[0](
        new Response(JSON.stringify({ ...note, content: 'First draft' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(putResolvers).toHaveLength(2)
    const secondRequest = fetchMock.mock.calls[2]?.[1]
    expect(JSON.parse(String(secondRequest?.body))).toEqual({
      title: 'A note',
      content: 'Latest draft',
    })

    await act(async () => {
      putResolvers[1](
        new Response(JSON.stringify({ ...note, content: 'Latest draft' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByText('All changes saved')).toBeTruthy()
    expect((editor as HTMLTextAreaElement).value).toBe('Latest draft')
  })

  it('prevents signing out while a new note is being created', async () => {
    let resolveCreate: ((response: Response) => void) | undefined
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve
        })
      }
      return Promise.resolve(
        new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <NotesWorkspace
        user={{ id: 'user-1', email: 'person@example.com' } as User}
        theme="light"
        authError={null}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />,
    )

    fireEvent.change(await screen.findByRole('textbox', { name: 'Note title' }), {
      target: { value: 'Pending note' },
    })
    await screen.findByText('Creating note…')
    expect(
      (screen.getByRole('button', { name: 'Sign out' }) as HTMLButtonElement).disabled,
    ).toBe(true)

    await act(async () => {
      resolveCreate?.(
        new Response(
          JSON.stringify({
            id: 'note-2',
            user_id: 'user-1',
            title: 'Pending note',
            content: '',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      await Promise.resolve()
      await Promise.resolve()
    })
  })
})

describe('Note editor keyboard navigation', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token' } },
      error: null,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each([
    { scenario: 'creating a note', notes: [] as (typeof note)[] },
    { scenario: 'editing a note', notes: [note] },
  ])('moves focus from the title to the content while $scenario', async ({ notes }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify(notes), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    )

    render(
      <NotesWorkspace
        user={{ id: 'user-1', email: 'person@example.com' } as User}
        theme="light"
        authError={null}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />,
    )

    const title = await screen.findByRole('textbox', { name: 'Note title' })
    const content = await screen.findByRole('textbox', { name: 'Note content' })
    fireEvent.keyDown(title, { key: 'Enter' })

    expect(document.activeElement).toBe(content)
  })
})

describe('NotesWorkspace search', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token' } },
      error: null,
    })
  })

  describe('NotesWorkspace account deletion', () => {
    beforeEach(() => {
      getSession.mockResolvedValue({
        data: { session: { access_token: 'session-token' } },
        error: null,
      })
      HTMLDialogElement.prototype.showModal = function () {
        this.open = true
      }
      HTMLDialogElement.prototype.close = function () {
        this.open = false
        this.dispatchEvent(new Event('close'))
      }
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('requires typing DELETE before account deletion and signs out after success', async () => {
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (input === '/notes') {
          return Promise.resolve(
            new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }),
          )
        }
        if (input === '/account' && init?.method === 'DELETE') {
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        return Promise.reject(new Error(`Unexpected request: ${String(input)}`))
      })
      const onAccountDeleted = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      render(
        <NotesWorkspace
          user={{ id: 'user-1', email: 'person@example.com' } as User}
          theme="light"
          authError={null}
          signOutLoading={false}
          onToggleTheme={vi.fn()}
          onSignOut={vi.fn()}
          onAccountDeleted={onAccountDeleted}
        />,
      )

      fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }))
      const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' })
      expect(
        within(dialog).getByText(/account and all associated notes will be permanently deleted/i),
      ).toBeTruthy()
      const confirmationInput = within(dialog).getByLabelText('Enter DELETE to confirm')
      const confirmButton = within(dialog).getByRole('button', { name: 'Delete my account' })
      expect((confirmButton as HTMLButtonElement).disabled).toBe(true)

      fireEvent.change(confirmationInput, { target: { value: 'delete' } })
      expect((confirmButton as HTMLButtonElement).disabled).toBe(true)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(onAccountDeleted).not.toHaveBeenCalled()

      fireEvent.change(confirmationInput, { target: { value: 'DELETE' } })
      expect((confirmButton as HTMLButtonElement).disabled).toBe(false)
      fireEvent.click(confirmButton)

      await act(async () => {
        await Promise.resolve()
        await Promise.resolve()
      })

      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(fetchMock.mock.calls[1]?.[0]).toBe('/account')
      expect(onAccountDeleted).toHaveBeenCalledOnce()

      fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }))
      const reopenedDialog = await screen.findByRole('dialog', { name: 'Delete your account?' })
      fireEvent.click(within(reopenedDialog).getByRole('button', { name: 'Cancel' }))
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('filters notes by title or content without case sensitivity', async () => {
    const secondNote = {
      id: 'note-2',
      user_id: 'user-1',
      title: 'Weekend plans',
      content: 'Pick up groceries on Saturday',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify([note, secondNote]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    )

    render(
      <NotesWorkspace
        user={{ id: 'user-1', email: 'person@example.com' } as User}
        theme="light"
        authError={null}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />,
    )

    const search = await screen.findByRole('searchbox', { name: 'Search notes' })
    fireEvent.change(search, { target: { value: 'SATURDAY' } })

    expect(screen.getByText('Weekend plans')).toBeTruthy()
    expect(screen.queryByText('A note')).toBeNull()

    fireEvent.change(search, { target: { value: 'not found' } })
    expect(screen.getByText(/No results for/)).toBeTruthy()
  })
})
