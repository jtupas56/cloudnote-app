import { act, fireEvent, render, screen } from '@testing-library/react'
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
        backendAccount={null}
        backendError={null}
        checkingBackend={false}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onVerifyBackendAccount={vi.fn()}
        onSignOut={vi.fn()}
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
})

describe('NotesWorkspace search', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'session-token' } },
      error: null,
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
        backendAccount={null}
        backendError={null}
        checkingBackend={false}
        signOutLoading={false}
        onToggleTheme={vi.fn()}
        onVerifyBackendAccount={vi.fn()}
        onSignOut={vi.fn()}
      />,
    )

    const search = await screen.findByRole('searchbox', { name: 'Search notes' })
    fireEvent.change(search, { target: { value: 'SATURDAY' } })

    expect(screen.getByText('Weekend plans')).toBeTruthy()
    expect(screen.queryByText('A note')).toBeNull()

    fireEvent.change(search, { target: { value: 'not found' } })
    expect(screen.getByText(/No notes match/)).toBeTruthy()
  })
})
