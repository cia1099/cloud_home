import type { DuplicateGroup } from '../api/collections'
import type { Photo } from '../api/photos'
import { PHOTOS_FOLDER } from '../photos/upload'

/** Whether a photo lives in the Photos folder (the root `Photos` or anything below it). */
export const inPhotosFolder = (photo: Pick<Photo, 'folder_path'>): boolean => photo.folder_path === PHOTOS_FOLDER || photo.folder_path.startsWith(`${PHOTOS_FOLDER}/`)

/** The copy kept by default: the one in the Photos folder if there is one, otherwise the oldest (the server lists the earliest first). */
export function defaultKeep(group: DuplicateGroup): string {
  return (group.items.find(inPhotosFolder) ?? group.items[0]).id
}

/** The key of a group in the page's state: its oldest copy's id never changes while the group exists. */
export const groupKey = (group: DuplicateGroup): string => group.items[0].id

/** The photos of the group that go to the Trash when `keepId` is kept. */
export const othersOf = (group: DuplicateGroup, keepId: string): Photo[] => group.items.filter((p) => p.id !== keepId)

/** The copies to move to the Trash across groups, given each group's choice (`keep` falls back to the default). */
export function discards(groups: readonly DuplicateGroup[], keep: Readonly<Record<string, string>>): Photo[] {
  return groups.flatMap((group) => othersOf(group, keep[groupKey(group)] ?? defaultKeep(group)))
}
