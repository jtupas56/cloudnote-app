import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const { getSession, onAuthStateChange } = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}))

vi.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession,
      onAuthStateChange,
    },
  },
}))

describe('App', () => {
  beforeEach(() => {
    getSession.mockResolvedValue({ data: { session: null }, error: null })
    onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    })
  })

  it('renders the sign-in form and switches to account creation', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Sign in to Cloudnote' })).toBeTruthy()
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Authentication mode' })).getByRole(
        'button',
        { name: 'Create account' },
      ),
    )

    expect(
      await screen.findByRole('heading', { name: 'Create your account' }),
    ).toBeTruthy()
  })

  it('toggles the color theme', async () => {
    window.localStorage.removeItem('cloudnote-theme')
    render(<App />)

    const toggle = await screen.findByRole('button', {
      name: 'Switch to dark mode',
    })
    fireEvent.click(toggle)

    expect(
      screen.getByRole('button', { name: 'Switch to light mode' }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(document.documentElement.getAttribute('data-bs-theme')).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(window.localStorage.getItem('cloudnote-theme')).toBe('dark')
  })
})
