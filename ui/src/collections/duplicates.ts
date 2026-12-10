import type { DuplicateGroup } from '../api/collections'
import type { Photo } from '../api/photos'

/** The key of a group in the page's state: its oldest copy's id never changes while the group exists. */
export const groupKey = (group: DuplicateGroup): string => group.items[0].id

/** The photos of the group that go to the Trash when `keepId` is kept. */
export const othersOf = (group: DuplicateGroup, keepId: string): Photo[] => group.items.filter((p) => p.id !== keepId)

/** The copies to move to the Trash across groups, given each group's chosen copy. Only valid once every group has a choice. */
export const discards = (groups: readonly DuplicateGroup[], keep: Readonly<Record<string, string>>): Photo[] => groups.flatMap((group) => othersOf(group, keep[groupKey(group)]))

/** Whether the person has chosen the copy to keep in every group. */
export const allChosen = (groups: readonly DuplicateGroup[], keep: Readonly<Record<string, string>>): boolean => groups.every((group) => keep[groupKey(group)] !== undefined)
