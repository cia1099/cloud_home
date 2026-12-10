import type { Photo } from '../api/photos'

/** A photo for tests: a plain 400 x 300 JPEG of 10 bytes, overridden field by field. */
export const testPhoto = (overrides: Partial<Photo> = {}): Photo => ({
  id: 'p1',
  name: 'p1.jpg',
  mime_type: 'image/jpeg',
  size_bytes: 10,
  folder_id: null,
  folder_path: '',
  width: 400,
  height: 300,
  taken_at: '2026-01-01T10:00:00Z',
  taken_source: 'exif',
  favorite: false,
  hidden: false,
  camera: null,
  place: null,
  place_name: null,
  gps: null,
  animated: false,
  ...overrides,
})
