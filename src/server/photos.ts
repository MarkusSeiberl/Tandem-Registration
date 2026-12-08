import { promises as fs } from 'fs'
import path from 'path'
import { safeNamePart } from './routes/registrations'

/** The id keeps two guests with the same name and day apart. */
export function photoFileName(row: {
  id: number; jump_date: string; first_name: string; last_name: string
}): string {
  return `${row.jump_date} ${safeNamePart(row.first_name)} ${safeNamePart(row.last_name)} (${row.id}).jpg`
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
