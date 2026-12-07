import { test, expect } from '@playwright/test'
import { E2E_MAIL, E2E_MAIL_MISSING } from './env'

// The camera flyer mail goes out through Gmail for real: the account is the
// developer's own, and the flyer's address is that same account, so the mail
// lands in the developer's inbox. Nothing is faked on the server side.

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('closing the day mails the camera flyer their guests', async ({ page, request }) => {
  test.skip(!E2E_MAIL, `real mail test needs ${E2E_MAIL_MISSING}`)
  test.setTimeout(90_000)
  const mail = E2E_MAIL!

  // --- Seed: one flyer with an address, one guest who booked video with them ---
  const flyer = await (await request.post('/api/flyers', {
    data: { name: 'Erika E2E', email: mail.address },
  })).json()
  const created = await request.post('/api/registrations', {
    data: {
      first_name: 'Vera', last_name: 'Video', gender: 'female', age: 28,
      height_cm: 168, weight_kg: 60, street: 'Teststraße 1', postal_code: '4240', city: 'Freistadt',
      email: 'vera@example.at', phone: '0660 111', signature_png: SIGNATURE,
      accepted_terms: true, privacy_ack: true,
    },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const patched = await request.patch(`/api/registrations/${id}`, {
    data: { extra_booking: 'video', camera_flyer_id: flyer.id, payment_method: 'cash', paid: true },
  })
  expect(patched.status()).toBe(200)

  // --- Close the day through the dialog ---
  await page.goto('/manifest/')
  await page.getByRole('button', { name: 'Manifest' }).click()
  await page.getByRole('button', { name: 'Tagesabschluss' }).click()
  const closing = page.getByRole('dialog', { name: 'Tagesabschluss' })
  await closing.getByRole('button', { name: 'Weiter' }).click()
  await closing.getByRole('button', { name: 'Weiter' }).click()
  await closing.getByLabel('Betriebsleiter').fill('Max Muster')
  await closing.getByRole('button', { name: 'Weiter' }).click()

  await expect(closing.getByRole('heading', { name: 'Kameraflieger' })).toBeVisible()
  const tick = closing.getByRole('checkbox', { name: 'Erika E2E' })
  await expect(tick).toBeChecked()
  await expect(closing.getByText('1 Gast')).toBeVisible()
  await closing.getByRole('button', { name: 'Weiter' }).click()
  await expect(closing.getByRole('definition', { name: 'E-Mails' })).toContainText('Erika E2E')

  const [sent] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/api/flyer-mails/') && r.request().method() === 'POST',
      { timeout: 60_000 },
    ),
    closing.getByRole('button', { name: 'Tagesabschluss durchführen' }).click(),
  ])
  expect(sent.status(), await sent.text()).toBe(200)
  await expect(closing.getByRole('heading', { name: 'Tag abgeschlossen' })).toBeVisible()
  await expect(closing.getByText('1 E-Mail gesendet')).toBeVisible()

  // Opened again, the flyer who has their mail is no longer ticked.
  await closing.getByRole('button', { name: 'Schließen' }).click()
  await page.getByRole('button', { name: 'Tagesabschluss' }).click()
  for (let i = 0; i < 3; i++) {
    if (i === 2) await closing.getByLabel('Betriebsleiter').fill('Max Muster')
    await closing.getByRole('button', { name: 'Weiter' }).click()
  }
  await expect(closing.getByRole('checkbox', { name: 'Erika E2E' })).not.toBeChecked()
  await expect(closing.getByText(/^gesendet am .* \(1 Gast\)$/)).toBeVisible()
})
