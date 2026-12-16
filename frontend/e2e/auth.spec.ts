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
  await expect(dialog.getByRole('button', { name: 'Open email app' })).toBeVisible()
})
