import { test, expect } from '@playwright/test'
import { pdfText } from '../helpers/pdfText'

// Phone-sized screen, as on the club phone the photo app is made for.
test.use({ viewport: { width: 412, height: 915 }, hasTouch: true })

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const guestBody = (first_name: string) => ({
  first_name, last_name: 'Fotogast', gender: 'female', age: 28,
  height_cm: 168, weight_kg: 60, street: 'Teststraße 1', postal_code: '4240', city: 'Freistadt',
  email: 'foto@example.at', phone: '0660 111', signature_png: SIGNATURE,
  accepted_terms: true, privacy_ack: true,
})

// The template draws its own logo, so images are counted, not just looked for.
const doCount = (text: string) => (text.match(/ Do\b/g) ?? []).length

test('a phone photo lands on the Urkunde, shrunk to 2000 px', async ({ page, request }) => {
  const created = await request.post('/api/registrations', { data: guestBody('Paula') })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const plain = await request.post('/api/registrations', { data: guestBody('Pia') })
  const plainPdf = await request.get(`/api/registrations/${(await plain.json()).id}/urkunde.pdf`)
  const baseline = doCount(await pdfText(await plainPdf.body()))

  await page.goto('/foto/')
  const row = page.getByRole('button', { name: 'Paula Fotogast kein Foto' })
  await expect(row).toBeVisible()

  // A 4000x3000 JPEG made in the page, as big as a phone photo.
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4000
    canvas.height = 3000
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3366cc'
    ctx.fillRect(0, 0, 4000, 3000)
    ctx.fillStyle = '#ffcc00'
    ctx.fillRect(1000, 750, 2000, 1500)
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  })
  const buffer = Buffer.from(base64, 'base64')

  const chooser = page.waitForEvent('filechooser')
  await row.tap()
  await (await chooser).setFiles({ name: 'big.jpg', mimeType: 'image/jpeg', buffer })

  await expect(page.getByRole('heading', { name: 'Paula Fotogast' })).toBeVisible()
  await expect(page.getByRole('img')).toBeVisible()
  await page.getByRole('button', { name: 'Speichern' }).tap()
  await expect(page.getByRole('button', { name: 'Paula Fotogast Foto ✓' })).toBeVisible()

  const size = await page.evaluate(async (url) => {
    const img = new Image()
    img.src = url
    await img.decode()
    return { width: img.naturalWidth, height: img.naturalHeight }
  }, `/api/registrations/${id}/photo.jpg`)
  expect(size).toEqual({ width: 2000, height: 1500 })

  const pdf = await request.get(`/api/registrations/${id}/urkunde.pdf`)
  expect(pdf.status()).toBe(200)
  expect(doCount(await pdfText(await pdf.body()))).toBe(baseline + 1)
})
