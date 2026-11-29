import type { SmartFilter } from '../api/collections'
import { CATEGORIES, type Category } from '../api/photos'

/** The smart album form as typed: empty strings mean "no condition". */
export interface Draft {
  name: string
  from: string
  to: string
  camera: string
  place: string
  category: string
  folder: string
  favorite: boolean
}

export const EMPTY_DRAFT: Draft = { name: '', from: '', to: '', camera: '', place: '', category: '', folder: '', favorite: false }

export function draftOf(name: string, filter: SmartFilter | null): Draft {
  return {
    name,
    from: filter?.from ?? '',
    to: filter?.to ?? '',
    camera: filter?.camera ?? '',
    place: filter?.place ?? '',
    category: filter?.category ?? '',
    folder: filter?.folder ?? '',
    favorite: filter?.favorite ?? false,
  }
}

const isCategory = (value: string): value is Category => (CATEGORIES as readonly string[]).includes(value)

/** The conditions of a draft; fields that are empty are left out. */
export function filterOf(draft: Draft): SmartFilter {
  const filter: SmartFilter = {}
  if (draft.from) filter.from = draft.from
  if (draft.to) filter.to = draft.to
  if (draft.camera) filter.camera = draft.camera
  if (draft.place) filter.place = draft.place
  if (isCategory(draft.category)) filter.category = draft.category
  if (draft.folder) filter.folder = draft.folder
  if (draft.favorite) filter.favorite = true
  return filter
}

export const hasCondition = (filter: SmartFilter): boolean => Object.keys(filter).length > 0

/** `YYYY-MM-DD` strings compare as dates. */
export const datesReversed = (draft: Draft): boolean => draft.from !== '' && draft.to !== '' && draft.to < draft.from

/** Whether the form can be saved: a name, at least one condition and sensible dates. */
export const canSave = (draft: Draft): boolean => draft.name.trim() !== '' && hasCondition(filterOf(draft)) && !datesReversed(draft)
