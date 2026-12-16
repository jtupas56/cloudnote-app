import { expect, test } from '@playwright/test'

type Note = {
  id: string
  user_id: string
  title: string
  content: string
}

test('signed-in user can create, edit, reload, and delete a note', async ({ page }) => {
  const notes: Note[] = []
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

  await page.goto('/')
  await expect(page.getByText('e2e@example.com')).toBeVisible()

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
  await expect(page.getByText('No notes yet. Create one to get started.')).toBeVisible()
  expect(notes).toHaveLength(0)
})
