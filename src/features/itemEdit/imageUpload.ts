// Checks and cleans a picture before it is uploaded: only JPEG, PNG, WebP and GIF (decided from the file's first bytes, not its name or declared type), and a re-encode in the browser that drops camera and location data (GIF is sent as is, because re-encoding would end its animation).
export type UploadType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

/** The picture type of a file from its first bytes, or null when it is not one of the four allowed kinds (an SVG is refused). */
export function sniffImageType(b: Uint8Array): UploadType | null {
  const at = (i: number, ...v: number[]) => v.every((x, n) => b[i + n] === x)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  return null
}

export async function sniffFile(file: Blob): Promise<UploadType | null> {
  return sniffImageType(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
}

/** The file ready to send: re-drawn through a canvas in the same type (no metadata survives), GIF untouched. Throws when it cannot be decoded. */
export async function cleanForUpload(file: File, type: UploadType): Promise<File> {
  if (type === 'image/gif') return file
  const bmp = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(bmp, 0, 0)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.95))
    if (!blob || blob.type !== type) throw new Error('could not re-encode')
    return new File([blob], file.name, { type })
  } finally {
    bmp.close()
  }
}
