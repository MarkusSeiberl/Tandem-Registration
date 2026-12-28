import { test, expect } from 'vitest'
import { testServer } from './helpers/testServer'
import { writeVoucherFile } from './helpers/voucherFile'
import { clearVoucherListCache } from '../src/server/voucherList'
import { today } from '../src/server/day'
import type { TopupFree } from '../src/server/pricing'

// The jump day is the server's today, so the voucher dates are built from its
// year: one voucher issued this year, one issued last year. Both were sold for
// 245 €; the jump costs 270 € today, so a charged top-up is 25 €.
const YEAR = Number(today().slice(0, 4))
const THIS_YEAR = '26-001'
const LAST_YEAR = '25-001'

const validBody = (voucher_number: string) => ({
  first_name: 'A', last_name: 'B', gender: 'female', age: 30,
  height_cm: 170, weight_kg: 80,
  street: 'X 1', postal_code: '4240', city: 'Freistadt',
  email: 'a@b.de', phone: '0660',
  signature_png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', accepted_terms: true, privacy_ack: true,
  voucher_number,
})

async function setup(voucherTopupFree: TopupFree) {
  clearVoucherListCache()
  const voucherListPath = await writeVoucherFile([
    { lfdNr: THIS_YEAR, ausstellDat: new Date(Date.UTC(YEAR, 0, 10)), einzahlDat: new Date(Date.UTC(YEAR, 0, 12)), art: 'Tandem', betrag: 245 },
    { lfdNr: LAST_YEAR, ausstellDat: new Date(Date.UTC(YEAR - 1, 0, 10)), einzahlDat: new Date(Date.UTC(YEAR - 1, 0, 12)), art: 'Tandem', betrag: 245 },
  ])
  return testServer({ voucherListPath, voucherTopupFree })
}

type App = Awaited<ReturnType<typeof setup>>['app']

async function register(app: App, number: string): Promise<number> {
  const res = await app.inject({ method: 'POST', url: '/api/registrations', payload: validBody(number) })
  return res.json().id as number
}

async function load(app: App, id: number) {
  const all = (await app.inject({ method: 'GET', url: '/api/registrations' })).json() as any[]
  return all.find((r) => r.id === id)
}

async function patch(app: App, id: number, payload: Record<string, unknown>) {
  return (await app.inject({ method: 'PATCH', url: `/api/registrations/${id}`, payload })).json()
}

// A voucher row with the top-up box ticked, as the manifest saves it.
const withTopup = { payment_method: 'voucher', voucher_service: 'jump', voucher_topup: 1, voucher_amount: 245 }

test('the list load stores the voucher date and its exemption, and the top-up is not charged', async () => {
  const { app } = await setup('this_year')
  const id = await register(app, THIS_YEAR)
  const loaded = await load(app, id)
  expect(loaded.voucher_dated_on).toBe(`${YEAR}-01-10`)
  expect(loaded.voucher_topup_exempt).toBe(1)

  const saved = await patch(app, id, withTopup)
  expect(saved.voucher_topup_exempt).toBe(1)
  expect(saved.price).toBe(0)
  await app.close()
})

test('a voucher from an earlier year still pays the ticked top-up', async () => {
  const { app } = await setup('this_year')
  const id = await register(app, LAST_YEAR)
  const loaded = await load(app, id)
  expect(loaded.voucher_dated_on).toBe(`${YEAR - 1}-01-10`)
  expect(loaded.voucher_topup_exempt).toBe(0)

  expect((await patch(app, id, withTopup)).price).toBe(25)
  await app.close()
})

test('a new number takes its own date and exemption', async () => {
  const { app } = await setup('this_year')
  const id = await register(app, THIS_YEAR)
  await load(app, id)
  expect((await patch(app, id, withTopup)).price).toBe(0)

  const moved = await patch(app, id, { voucher_number: LAST_YEAR })
  expect(moved.voucher_dated_on).toBe(`${YEAR - 1}-01-10`)
  expect(moved.voucher_topup_exempt).toBe(0)
  expect(moved.price).toBe(25)
  await app.close()
})

test('a collected row keeps the exemption it was collected under', async () => {
  const { app, cfgRef } = await setup('this_year')
  const id = await register(app, THIS_YEAR)
  await load(app, id)
  await patch(app, id, withTopup)
  const collected = await patch(app, id, { paid: true })
  expect(collected.voucher_topup_exempt).toBe(1)
  expect(collected.price).toBe(0)

  cfgRef.current.voucherTopupFree = 'never'
  const later = await load(app, id)
  expect(later.voucher_topup_exempt).toBe(1)
  expect(later.price).toBe(0)
  await app.close()
})

test('a collected top-up stays charged when every voucher becomes exempt later', async () => {
  const { app, cfgRef } = await setup('this_year')
  const id = await register(app, LAST_YEAR)
  await load(app, id)
  await patch(app, id, withTopup)
  expect((await patch(app, id, { paid: true })).price).toBe(25)

  cfgRef.current.voucherTopupFree = 'always'
  expect((await load(app, id)).price).toBe(25)
  // An edit of a collected row ("Bereits kassiert — Speichern ändert die Kassa")
  // reprices it under the verdict it was collected with.
  const edited = await patch(app, id, { weight_surcharge: 'none', notes: 'x' })
  expect(edited.voucher_topup_exempt).toBe(0)
  expect(edited.price).toBe(25)
  await app.close()
})

test('a row set back to open is judged again by the current setting', async () => {
  const { app, cfgRef } = await setup('this_year')
  const id = await register(app, LAST_YEAR)
  await load(app, id)
  await patch(app, id, withTopup)
  await patch(app, id, { paid: true })

  cfgRef.current.voucherTopupFree = 'always'
  const reopened = await patch(app, id, { paid: false })
  expect(reopened.voucher_topup_exempt).toBe(1)
  expect(reopened.price).toBe(0)
  await app.close()
})

test('the date and the exemption are never taken from a client', async () => {
  const { app } = await setup('this_year')
  const id = await register(app, LAST_YEAR)
  await load(app, id)
  const saved = await patch(app, id, { ...withTopup, voucher_topup_exempt: 1, voucher_dated_on: `${YEAR}-06-01` })
  expect(saved.voucher_topup_exempt).toBe(0)
  expect(saved.voucher_dated_on).toBe(`${YEAR - 1}-01-10`)
  expect(saved.price).toBe(25)
  await app.close()
})

async function putSetting(app: App, voucherTopupFree: TopupFree) {
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherTopupFree } })
  expect(res.statusCode).toBe(200)
}

test('saving the setting reprices the open rows at once', async () => {
  const { app } = await setup('never')
  const id = await register(app, THIS_YEAR)
  await load(app, id)
  expect((await patch(app, id, withTopup)).price).toBe(25)

  await putSetting(app, 'this_year')
  const exempt = await load(app, id)
  expect(exempt.voucher_topup_exempt).toBe(1)
  expect(exempt.price).toBe(0)

  await putSetting(app, 'never')
  const charged = await load(app, id)
  expect(charged.voucher_topup_exempt).toBe(0)
  expect(charged.price).toBe(25)
  await app.close()
})

test('saving the setting leaves collected rows and manual prices alone', async () => {
  const { app } = await setup('never')
  const collected = await register(app, THIS_YEAR)
  const manual = await register(app, THIS_YEAR)
  await load(app, collected)
  await patch(app, collected, withTopup)
  await patch(app, collected, { paid: true })
  await patch(app, manual, { ...withTopup, price: 99 })

  await putSetting(app, 'always')
  const get = (id: number) => load(app, id)
  expect((await get(collected)).price).toBe(25)
  expect((await get(collected)).voucher_topup_exempt).toBe(0)
  expect((await get(manual)).price).toBe(99)
  await app.close()
})

test('the day tables tell the manifest the current setting', async () => {
  const { app } = await setup('two_years')
  const res = await app.inject({ method: 'GET', url: `/api/day-tables/${today()}` })
  expect(res.json().voucherTopupFree).toBe('two_years')
  await app.close()
})
