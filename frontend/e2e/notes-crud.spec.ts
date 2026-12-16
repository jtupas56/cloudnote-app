import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function seedSignedInUser(page: Page) {
  await page.addInitScript(() => {
    const now = Math.floor(Date.now() / 1000)
    localStorage.setItem(
      'sb-example-auth-token',
      JSON.stringify({
        access_token: 'e2e-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        refresh_token: 'e2e-refresh-token',
        user: {
          id: 'e2e-user',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'e2e@example.com',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      }),
    )
  })
}

type Note = {
  id: string
  user_id: string
  title: string
  content: string
}

async function mockNotesApi(page: Page, initialNotes: Note[] = []) {
  const notes = [...initialNotes]
  let nextId = 1

  await page.route('**/notes**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const noteId = url.pathname.split('/').at(-1)

    if (request.method() === 'GET' && url.pathname === '/notes') {
      await route.fulfill({ json: notes })
      return
    }

    if (request.method() === 'POST' && url.pathname === '/notes') {
      const payload = request.postDataJSON() as Pick<Note, 'title' | 'content'>
      const note = {
        id: `e2e-note-${nextId++}`,
        user_id: 'e2e-user',
        ...payload,
      }
      notes.unshift(note)
      await route.fulfill({ status: 201, json: note })
      return
    }

    if (request.method() === 'PUT' && noteId) {
      const index = notes.findIndex((note) => note.id === noteId)
      if (index === -1) {
        await route.fulfill({ status: 404, json: { detail: 'Note not found.' } })
        return
      }
      const payload = request.postDataJSON() as Pick<Note, 'title' | 'content'>
      notes[index] = { ...notes[index], ...payload }
      await route.fulfill({ json: notes[index] })
      return
    }

    if (request.method() === 'DELETE' && noteId) {
      const index = notes.findIndex((note) => note.id === noteId)
      if (index !== -1) notes.splice(index, 1)
      await route.fulfill({ status: 204 })
      return
    }

    await route.fulfill({ status: 405, json: { detail: 'Method not allowed.' } })
  })

  return notes
}

test('signed-in user can create, edit, reload, and delete a note', async ({ page }) => {
  const notes = await mockNotesApi(page)

  await seedSignedInUser(page)

  await page.goto('/')
  await expect(page.getByText('e2e@example.com', { exact: true })).toBeVisible()

  await page.getByRole('textbox', { name: 'Note title' }).fill('E2E verification note')
  await expect(page.getByText('E2E verification note')).toBeVisible()

  await page.getByRole('textbox', { name: 'Note content' }).fill('First saved version')
  await expect(page.locator('.save-indicator')).toHaveText('All changes saved')

  await page.getByRole('textbox', { name: 'Note content' }).fill('Updated and persisted')
  await expect(page.locator('.save-indicator')).toHaveText('All changes saved')

  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue(
    'E2E verification note',
  )
  await expect(page.getByRole('textbox', { name: 'Note content' })).toHaveValue(
    'Updated and persisted',
  )

  await page.getByRole('button', { name: 'Delete E2E verification note' }).click()
  await expect(page.getByText('No notes yet. Create your first note to get started.')).toBeVisible()
  expect(notes).toHaveLength(0)
})

test('signed-in user can search notes by title and content without case sensitivity', async ({
  page,
}) => {
  await mockNotesApi(page, [
    {
      id: 'e2e-note-1',
      user_id: 'e2e-user',
      title: 'Weekend plans',
      content: 'Pick up groceries on Saturday',
    },
    {
      id: 'e2e-note-2',
      user_id: 'e2e-user',
      title: 'Work list',
      content: 'Email the team',
    },
  ])
  await seedSignedInUser(page)

  await page.goto('/')
  const search = page.getByRole('searchbox', { name: 'Search notes' })
  await expect(page.getByText('Weekend plans', { exact: true })).toBeVisible()
  await expect(page.getByText('Work list', { exact: true })).toBeVisible()

  await search.fill('WEEKEND')
  await expect(page.getByText('Weekend plans', { exact: true })).toBeVisible()
  await expect(page.getByText('Work list', { exact: true })).toHaveCount(0)

  await search.fill('SATURDAY')
  await expect(page.getByText('Weekend plans', { exact: true })).toBeVisible()
  await expect(page.getByText('Work list', { exact: true })).toHaveCount(0)

  await search.fill('nothing matches')
  await expect(page.getByText(/No results for/)).toBeVisible()
  await expect(page.getByText('Weekend plans', { exact: true })).toHaveCount(0)
})

test('user can create an account, sign in, manage notes, and sign out', async ({ page }) => {
  const email = 'e2e-user@example.test'
  const password = 'e2e-password-123'
  const user = {
    id: 'e2e-user',
    aud: 'authenticated',
    role: 'authenticated',
    email,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  }
  const makeSession = (accessToken: string) => {
    const now = Math.floor(Date.now() / 1000)
    return {
      access_token: accessToken,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: `${accessToken}-refresh`,
      user,
    }
  }

  let registeredCredentials: { email: string; password: string } | undefined
  let signInCount = 0
  let signOutCount = 0

  await page.route('**/auth/v1/signup**', async (route) => {
    const payload = route.request().postDataJSON() as {
      email?: string
      password?: string
    }
    if (payload.email && payload.password) {
      registeredCredentials = { email: payload.email, password: payload.password }
    }
    await route.fulfill({ json: makeSession('e2e-signup-token') })
  })

  await page.route('**/auth/v1/token**', async (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('grant_type') !== 'password') {
      await route.fulfill({ status: 400, json: { message: 'Unexpected token grant.' } })
      return
    }

    const payload = route.request().postDataJSON() as {
      email?: string
      password?: string
    }
    if (
      payload.email !== registeredCredentials?.email ||
      payload.password !== registeredCredentials?.password
    ) {
      await route.fulfill({
        status: 400,
        json: { code: 'invalid_credentials', message: 'Invalid login credentials.' },
      })
      return
    }

    signInCount += 1
    await route.fulfill({ json: makeSession('e2e-signin-token') })
  })

  await page.route('**/auth/v1/logout**', async (route) => {
    signOutCount += 1
    await route.fulfill({ status: 204 })
  })

  const notes = await mockNotesApi(page)

  await page.goto('/')
  await page.getByRole('group', { name: 'Authentication mode' })
    .getByRole('button', { name: 'Create account' })
    .click()
  await page.locator('.auth-form').getByLabel('Email address').fill(email)
  await page.locator('.auth-form').getByLabel('Password').fill(password)
  await page.locator('.auth-form').getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText(email, { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('group', { name: 'Authentication mode' })
    .getByRole('button', { name: 'Sign in' })
    .click()
  await page.locator('.auth-form').getByLabel('Email address').fill(email)
  await page.locator('.auth-form').getByLabel('Password').fill(password)
  await page.locator('.auth-form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText(email, { exact: true })).toBeVisible()

  await page.getByRole('textbox', { name: 'Note title' }).fill('Full-flow note')
  await page.getByRole('textbox', { name: 'Note content' }).fill('First saved version')
  await expect(page.locator('.save-indicator')).toHaveText('All changes saved')
  await page.getByRole('textbox', { name: 'Note content' }).fill('Updated note content')
  await expect(page.locator('.save-indicator')).toHaveText('All changes saved')

  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Full-flow note')
  await expect(page.getByRole('textbox', { name: 'Note content' })).toHaveValue(
    'Updated note content',
  )

  await page.getByRole('button', { name: 'Delete Full-flow note' }).click()
  await expect(page.getByText('No notes yet. Create your first note to get started.')).toBeVisible()
  expect(notes).toHaveLength(0)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in to Cloudnote' })).toBeVisible()
  expect(registeredCredentials).toEqual({ email, password })
  expect(signInCount).toBe(1)
  expect(signOutCount).toBe(2)
})

test('signed-in user can confirm account deletion and is signed out', async ({ page }) => {
  let accountDeleteCount = 0

  await page.route('**/notes**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: [] })
      return
    }
    await route.fulfill({ status: 405 })
  })
  await page.route('**/account', async (route) => {
    if (route.request().method() === 'DELETE') {
      accountDeleteCount += 1
      await route.fulfill({ status: 204 })
      return
    }
    await route.fulfill({ status: 405 })
  })
  await seedSignedInUser(page)

  await page.goto('/')
  await expect(page.getByText('e2e@example.com', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete account' }).click()

  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await expect(
    dialog.getByText(/account and all associated notes will be permanently deleted/i),
  ).toBeVisible()
  const confirmButton = dialog.getByRole('button', { name: 'Delete my account' })
  await expect(confirmButton).toBeDisabled()
  await dialog.getByLabel('Enter DELETE to confirm').fill('delete')
  await expect(confirmButton).toBeDisabled()
  await dialog.getByLabel('Enter DELETE to confirm').fill('DELETE')
  await expect(confirmButton).toBeEnabled()
  await confirmButton.click()

  await expect(page.getByRole('heading', { name: 'Sign in to Cloudnote' })).toBeVisible()
  expect(accountDeleteCount).toBe(1)
})
