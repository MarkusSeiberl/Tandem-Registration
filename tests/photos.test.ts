import { test, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { openDb } from '../src/server/db'
import { sweepPhotos } from '../src/server/photos'

let dir: string
let db: ReturnType<typeof openDb>
const log = (() => {
  const calls: string[] = []
  const fn = (msg: string) => { calls.push(msg) }
  fn.calls = calls
  return fn
})()

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-photos-'))
  db = openDb(':memory:')
  log.calls.length = 0
})
afterEach(() => {
  db.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

function addGuest(jumpDate: string, photo: string | null, writeFile = true) {
  db.prepare('INSERT INTO registrations (first_name, last_name, jump_date, photo_filename) VALUES (?,?,?,?)')
    .run('A', 'B', jumpDate, photo)
  if (photo && writeFile) fs.writeFileSync(path.join(dir, photo), 'x')
}
const closeDay = (d: string) =>
  db.prepare('INSERT INTO day_exports (jump_date, exported_at) VALUES (?,?)').run(d, 'now')
const column = (name: string) =>
  (db.prepare('SELECT photo_filename AS p FROM registrations WHERE first_name=?').get(name) as { p: string | null }).p

test('deletes photos of exported days and clears the column', () => {
  addGuest('2026-05-01', 'one.jpg')
  closeDay('2026-05-01')
  expect(sweepPhotos(db, dir, log)).toBe(1)
  expect(fs.existsSync(path.join(dir, 'one.jpg'))).toBe(false)
  expect(column('A')).toBeNull()
})

test('keeps photos of days not exported yet', () => {
  addGuest('2026-05-01', 'one.jpg')
  expect(sweepPhotos(db, dir, log)).toBe(0)
  expect(fs.existsSync(path.join(dir, 'one.jpg'))).toBe(true)
  expect(column('A')).toBe('one.jpg')
})

test('deletes files no registration points to', () => {
  fs.writeFileSync(path.join(dir, 'orphan.jpg'), 'x')
  expect(sweepPhotos(db, dir, log)).toBe(1)
  expect(fs.readdirSync(dir)).toEqual([])
})

test('deletes .tmp files a crashed upload left behind', () => {
  fs.writeFileSync(path.join(dir, 'half.jpg.tmp'), 'x')
  expect(sweepPhotos(db, dir, log)).toBe(1)
  expect(fs.readdirSync(dir)).toEqual([])
})

test('a missing fotos folder is not an error', () => {
  expect(sweepPhotos(db, path.join(dir, 'nope'), log)).toBe(0)
  expect(log.calls).toEqual([])
})

test('a file already gone still clears the column', () => {
  addGuest('2026-05-01', 'gone.jpg', false)
  closeDay('2026-05-01')
  expect(sweepPhotos(db, dir, log)).toBe(0)
  expect(column('A')).toBeNull()
})

test('a failed deletion is logged and the sweep goes on', () => {
  fs.mkdirSync(path.join(dir, 'stuck.jpg'))
  fs.writeFileSync(path.join(dir, 'orphan.jpg'), 'x')
  expect(sweepPhotos(db, dir, log)).toBe(1)
  expect(log.calls).toHaveLength(1)
  expect(fs.existsSync(path.join(dir, 'orphan.jpg'))).toBe(false)
})
