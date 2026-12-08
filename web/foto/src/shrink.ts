/**
 * Scales a camera photo down to at most `longEdge` pixels on its long side and
 * re-encodes it as JPEG. A phone photo is several MB; the Urkunde needs far less.
 * `from-image` bakes the EXIF rotation into the pixels, so width and height are
 * the photo as the guest will see it.
 */
export async function shrinkPhoto(
  file: Blob, longEdge = 2000, quality = 0.85,
): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, longEdge / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No canvas context')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
        'image/jpeg',
        quality,
      )
    })
    return { blob, width: canvas.width, height: canvas.height }
  } finally {
    bitmap.close()
  }
}
