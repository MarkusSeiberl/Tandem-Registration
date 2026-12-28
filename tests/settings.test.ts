import { test, expect } from 'vitest'
import { testServer } from './helpers/testServer'

test('get/put settings', async () => {
  const { app, cfgRef } = testServer({ exportDir: '/tmp/x' })
  await app.inject({ method: 'PUT', url: '/api/settings', payload: { exportDir: '/tmp/y', contractText: 'Hallo' } })
  const res = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(res.json().contractText).toBe('Hallo')
  expect(cfgRef.current.exportDir).toBe('/tmp/y')
  await app.close()
})

test('put settings rejects empty exportDir', async () => {
  const { app, cfgRef } = testServer({ exportDir: '/tmp/x' })
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { exportDir: '' } })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('exportDir ungültig')
  expect(cfgRef.current.exportDir).toBe('/tmp/x')
  await app.close()
})

test('put settings accepts valid exportDir', async () => {
  const { app, cfgRef } = testServer({ exportDir: '/tmp/x' })
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { exportDir: '/tmp/z' } })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.exportDir).toBe('/tmp/z')
  await app.close()
})

test('get settings exposes the price table', async () => {
  const { app } = testServer()
  const res = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(res.json().prices).toEqual({
    jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60,
  })
  await app.close()
})

test('put settings stores new prices', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: { prices: { jump: 290, video: 110, video_photo: 130, weight_over_90: 45, weight_over_100: 65 } }
  })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.prices.jump).toBe(290)
  expect(cfgRef.current.prices.weight_over_100).toBe(65)
  await app.close()
})

test('put settings merges prices instead of replacing the whole block', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings', payload: { prices: { jump: 290 } }
  })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.prices.jump).toBe(290)
  // An older client that does not know about the surcharges must not wipe them.
  expect(cfgRef.current.prices.weight_over_90).toBe(40)
  await app.close()
})

test('put settings leaves prices untouched when the body has none', async () => {
  const { app, cfgRef } = testServer()
  await app.inject({ method: 'PUT', url: '/api/settings', payload: { jumpLocation: 'Freistadt' } })
  expect(cfgRef.current.prices.jump).toBe(270)
  await app.close()
})

test('get settings exposes the payout rates', async () => {
  const { app } = testServer()
  const res = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(res.json().payouts).toEqual({
    tandem_master: 45, video: 60, video_photo: 80, weight_over_90: 15, weight_over_100: 25,
  })
  await app.close()
})

test('put settings stores new payout rates', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: {
      payouts: {
        tandem_master: 50, video: 65, video_photo: 85,
        weight_over_90: 20, weight_over_100: 30,
      },
    },
  })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.payouts).toEqual({
    tandem_master: 50, video: 65, video_photo: 85, weight_over_90: 20, weight_over_100: 30,
  })
  await app.close()
})

test('put settings merges payouts instead of replacing the whole block', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings', payload: { payouts: { tandem_master: 50 } },
  })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.payouts.tandem_master).toBe(50)
  expect(cfgRef.current.payouts.video_photo).toBe(80)
  await app.close()
})

test('put settings leaves payouts untouched when the body has none', async () => {
  const { app, cfgRef } = testServer()
  await app.inject({ method: 'PUT', url: '/api/settings', payload: { jumpLocation: 'Freistadt' } })
  expect(cfgRef.current.payouts.tandem_master).toBe(45)
  await app.close()
})

test('put settings rejects a non-numeric or negative payout rate', async () => {
  const { app, cfgRef } = testServer()
  for (const bad of [{ tandem_master: 'viel' }, { tandem_master: -1 }, { video: null }]) {
    const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { payouts: bad } })
    expect(res.statusCode).toBe(400)
  }
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { payouts: 'gratis' } })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('Vergütung ungültig')
  expect(cfgRef.current.payouts.tandem_master).toBe(45)
  await app.close()
})

test('put settings rejects a negative weight bonus and keeps the stored one', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings', payload: { payouts: { weight_over_90: -1 } },
  })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('Vergütung weight_over_90 ungültig')
  expect(cfgRef.current.payouts.weight_over_90).toBe(15)
  await app.close()
})

test('a client that sends only tandem_master does not wipe the weight bonus', async () => {
  const { app, cfgRef } = testServer()
  await app.inject({
    method: 'PUT', url: '/api/settings', payload: { payouts: { tandem_master: 50 } },
  })
  expect(cfgRef.current.payouts.weight_over_100).toBe(25)
  await app.close()
})

test('put settings rejects a non-numeric or negative price', async () => {
  const { app, cfgRef } = testServer()
  for (const bad of [{ jump: 'teuer' }, { jump: -1 }, { video: null }]) {
    const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { prices: bad } })
    expect(res.statusCode).toBe(400)
  }
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { prices: 'kostenlos' } })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('Preise ungültig')
  expect(cfgRef.current.prices.jump).toBe(270)
  await app.close()
})

test('put settings rejects a non-string voucherListPath', async () => {
  const { app, cfgRef } = testServer({ voucherListPath: '' })
  for (const bad of [123, null, { path: 'test' }, ['test']]) {
    const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherListPath: bad } })
    expect(res.statusCode).toBe(400)
  }
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherListPath: 123 } })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('voucherListPath ungültig')
  expect(cfgRef.current.voucherListPath).toBe('')
  await app.close()
})

test('put settings accepts an empty voucherListPath', async () => {
  const { app, cfgRef } = testServer({ voucherListPath: 'C:/Verein/list.xlsx' })
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherListPath: '' } })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.voucherListPath).toBe('')
  await app.close()
})

test('the voucher list path round-trips through the settings', async () => {
  const { app } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: { voucherListPath: 'C:/Verein/Tandemliste.xlsx' },
  })
  expect(res.statusCode).toBe(200)
  expect(res.json().voucherListPath).toBe('C:/Verein/Tandemliste.xlsx')
  await app.close()
})

test('the voucher list path starts out empty, which switches the feature off', async () => {
  const { app } = testServer()
  const res = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(res.json().voucherListPath).toBe('')
  await app.close()
})

// --- mail account -----------------------------------------------------------
// The manifest has no login and GET /api/settings answers any device on the
// club WLAN, so the app password must never travel back out.
const TABLET = '192.168.0.42'
const withMail = (appPassword = 'secretpass') => ({
  mail: { address: 'club@gmail.com', appPassword, senderName: 'HFSC Skydive Freistadt' },
})

test('get settings never contains the app password', async () => {
  const { app } = testServer(withMail())
  const local = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(local.body).not.toContain('secretpass')
  expect(local.json().mail).toEqual({
    address: 'club@gmail.com', senderName: 'HFSC Skydive Freistadt', hasPassword: true, editable: true,
  })
  const tablet = await app.inject({ method: 'GET', url: '/api/settings', remoteAddress: TABLET })
  expect(tablet.json().mail.editable).toBe(false)
  await app.close()
})

test('put mail stores address and password, and the answer hides it', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: { mail: { address: ' club@gmail.com ', appPassword: 'newpass', senderName: 'Club' } },
  })
  expect(res.statusCode).toBe(200)
  expect(res.body).not.toContain('newpass')
  expect(res.json().mail.hasPassword).toBe(true)
  expect(cfgRef.current.mail).toEqual({ address: 'club@gmail.com', appPassword: 'newpass', senderName: 'Club' })
  await app.close()
})

test('an empty app password keeps the stored one', async () => {
  const { app, cfgRef } = testServer(withMail())
  await app.inject({
    method: 'PUT', url: '/api/settings', payload: { mail: { address: 'other@gmail.com', appPassword: '' } },
  })
  expect(cfgRef.current.mail.appPassword).toBe('secretpass')
  expect(cfgRef.current.mail.address).toBe('other@gmail.com')
  await app.close()
})

test('strips whitespace from the app password', async () => {
  const { app, cfgRef } = testServer()
  await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: { mail: { address: 'club@gmail.com', appPassword: 'abcd efgh ijkl mnop' } },
  })
  expect(cfgRef.current.mail.appPassword).toBe('abcdefghijklmnop')
  await app.close()
})

test('an invalid mail address is refused', async () => {
  const { app, cfgRef } = testServer(withMail())
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { mail: { address: 'nope' } } })
  expect(res.statusCode).toBe(400)
  expect(res.json().error).toBe('E-Mail-Adresse ungültig')
  expect(cfgRef.current.mail.address).toBe('club@gmail.com')
  await app.close()
})

test('mail settings cannot be changed from a tablet', async () => {
  const { app, cfgRef } = testServer(withMail())
  const res = await app.inject({
    method: 'PUT', url: '/api/settings', remoteAddress: TABLET,
    payload: { mail: { address: 'thief@gmail.com', appPassword: 'x' } },
  })
  expect(res.statusCode).toBe(403)
  expect(res.json().error).toBe('E-Mail-Einstellungen nur am Manifest-PC änderbar')
  expect(cfgRef.current.mail.address).toBe('club@gmail.com')
  await app.close()
})

test('a non-mail PUT from a tablet still works', async () => {
  const { app, cfgRef } = testServer(withMail())
  const res = await app.inject({
    method: 'PUT', url: '/api/settings', remoteAddress: TABLET, payload: { jumpLocation: 'Freistadt' },
  })
  expect(res.statusCode).toBe(200)
  expect(cfgRef.current.jumpLocation).toBe('Freistadt')
  expect(cfgRef.current.mail.appPassword).toBe('secretpass')
  await app.close()
})

test('clearPassword with an empty address switches mail off', async () => {
  const { app, cfgRef } = testServer(withMail())
  await app.inject({
    method: 'PUT', url: '/api/settings', payload: { mail: { address: '', clearPassword: true } },
  })
  expect(cfgRef.current.mail.address).toBe('')
  expect(cfgRef.current.mail.appPassword).toBe('')
  await app.close()
})

test('an empty sender name falls back to the default, and read-only fields are ignored', async () => {
  const { app, cfgRef } = testServer(withMail())
  await app.inject({
    method: 'PUT', url: '/api/settings',
    payload: { mail: { address: 'club@gmail.com', senderName: '  ', hasPassword: false, editable: false } },
  })
  expect(cfgRef.current.mail).toEqual({
    address: 'club@gmail.com', appPassword: 'secretpass', senderName: 'HFSC Skydive Freistadt',
  })
  await app.close()
})

test('stores the manifest layout', async () => {
  const { app } = testServer()
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { manifestLayout: 'cards' } })
  expect(res.statusCode).toBe(200)
  expect(res.json().manifestLayout).toBe('cards')
  const get = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(get.json().manifestLayout).toBe('cards')
  await app.close()
})

test('refuses an unknown manifest layout', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { manifestLayout: 'grid' } })
  expect(res.statusCode).toBe(400)
  expect(res.json()).toEqual({ error: 'manifestLayout ungültig' })
  expect(cfgRef.current.manifestLayout).toBe('table')
  await app.close()
})

test('the top-up rule starts at never', async () => {
  const { app } = testServer()
  const get = await app.inject({ method: 'GET', url: '/api/settings' })
  expect(get.json().voucherTopupFree).toBe('never')
  await app.close()
})

test('stores how far back vouchers pay no top-up', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherTopupFree: 'two_years' } })
  expect(res.statusCode).toBe(200)
  expect(res.json().voucherTopupFree).toBe('two_years')
  expect(cfgRef.current.voucherTopupFree).toBe('two_years')
  await app.close()
})

test('refuses an unknown top-up rule', async () => {
  const { app, cfgRef } = testServer()
  const res = await app.inject({ method: 'PUT', url: '/api/settings', payload: { voucherTopupFree: 'five' } })
  expect(res.statusCode).toBe(400)
  expect(res.json()).toEqual({ error: 'voucherTopupFree ungültig' })
  expect(cfgRef.current.voucherTopupFree).toBe('never')
  await app.close()
})
