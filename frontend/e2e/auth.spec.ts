import { expect, test } from '@playwright/test'

test('opens the sign-in screen and switches to account creation', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page
    .getByRole('group', { name: 'Authentication mode' })
    .getByRole('button', { name: 'Create account' })
    .click()
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
})

test('opens the compact contact form without leaving the sign-in screen', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Contact' }).click()

  const dialog = page.getByRole('dialog', { name: 'Contact Cloudnote' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Your name')).toBeVisible()
  await expect(dialog.getByLabel('Email address')).toBeVisible()
  await expect(dialog.getByLabel('Message')).toBeVisible()
  await expect(dialog.getByText('Messages aren’t sent or stored.')).toBeVisible()

  const pageUrl = page.url()
  await dialog.getByLabel('Your name').fill('Alex Example')
  await dialog.getByLabel('Email address').fill('alex@example.com')
  await dialog.getByLabel('Message').fill('A quick test message.')
  await dialog.getByRole('button', { name: 'Send message' }).click()

  await expect(dialog.getByRole('heading', { name: 'Thanks, Alex Example!' })).toBeVisible()
  await expect(dialog.getByText('Your message wasn’t sent or saved.')).toBeVisible()
  expect(page.url()).toBe(pageUrl)
  expect(page.context().pages()).toHaveLength(1)
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).not.toBeVisible()
})
