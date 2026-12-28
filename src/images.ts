export interface Photo {
  id: string
  name: string
}

/** Each entry needs public/images/<id>.jpg (1920x1280, 3:2) and <id>-thumb.jpg (720x480). */
export const PHOTOS: readonly Photo[] = [
  { id: 'venice-canal', name: 'Venice canal' },
  { id: 'lexington-market', name: 'Lexington market' },
]

export const photoIds = PHOTOS.map((p) => p.id)
export const photoName = (id: string): string => PHOTOS.find((p) => p.id === id)?.name ?? 'Removed photo'
export const photoUrl = (id: string): string => `${import.meta.env.BASE_URL}images/${id}.jpg`
export const thumbUrl = (id: string): string => `${import.meta.env.BASE_URL}images/${id}-thumb.jpg`

export async function loadPhoto(id: string): Promise<HTMLImageElement> {
  const img = new Image()
  img.src = photoUrl(id)
  await img.decode()
  return img
}
