import { promises as fs, readdirSync, unlinkSync } from 'fs'
import path from 'path'
import type Database from 'better-sqlite3'
import { safeNamePart } from './routes/registrations'

/**
 * The id keeps two guests with the same name and day apart. The version (the
 * upload time) makes every upload a new name, so a browser never reuses an
 * image it already decoded for the previous photo's URL.
 */
export function photoFileName(row: {
  id: number; jump_date: string; first_name: string; last_name: string
}, version: number): string {
  return `${row.jump_date} ${safeNamePart(row.first_name)} ${safeNamePart(row.last_name)} (${row.id}) ${version}.jpg`
}

/** Only the JPEG signature: the routes store the bytes, they never decode them. */
export function isJpeg(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
}

export async function deletePhotoFile(photosDir: string, filename: string): Promise<void> {
  try {
    await fs.unlink(path.join(photosDir, filename))
  } catch (err: any) {
    if (err.code !== 'ENOENT') throw err
  }
}

/**
 * Start-up clean-up: a photo only has to live until its day's Tagesabschluss,
 * and the Tagesabschluss itself never touches it, so this is the one place
 * photos of closed days go. It also removes files no registration points to
 * (left by a deleted guest or a crashed upload, including `.tmp` files: no
 * upload can be in flight, as this runs before the server listens).
 *
 * Synchronous on purpose: it runs before listen. The column is cleared first,
 * so a file that cannot be deleted is only an orphan the next start retries.
 * A failure never stops the sweep. Returns the number of files deleted.
 */
export function sweepPhotos(
  db: Database.Database,
  photosDir: string,
  log: (msg: string, err?: unknown) => void,
): number {
  db.prepare(
    'UPDATE registrations SET photo_filename=NULL WHERE jump_date IN (SELECT jump_date FROM day_exports)',
  ).run()

  let names: string[]
  try {
    names = readdirSync(photosDir)
  } catch (err: any) {
    if (err.code !== 'ENOENT') log(`Could not read the photo folder ${photosDir}`, err)
    return 0
  }

  const kept = new Set(
    (db.prepare('SELECT photo_filename FROM registrations WHERE photo_filename IS NOT NULL').all() as
      { photo_filename: string }[]).map((r) => r.photo_filename),
  )
  let deleted = 0
  for (const name of names) {
    if (kept.has(name)) continue
    try {
      unlinkSync(path.join(photosDir, name))
      deleted++
    } catch (err: any) {
      if (err.code !== 'ENOENT') log(`Could not delete the photo ${name}`, err)
    }
  }
  return deleted
}
