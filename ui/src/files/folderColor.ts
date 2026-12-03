import type { MessageKey } from '../i18n/messages/en'

/** The fixed palette (design/folder-colors-spec.md), in picker order. `null` means "None": the default blue. */
export const FOLDER_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'gray'] as const
export type FolderColor = (typeof FOLDER_COLORS)[number]

export const COLOR_NAME_KEY: Record<FolderColor | 'none', MessageKey> = {
  none: 'fc.none',
  red: 'fc.red',
  orange: 'fc.orange',
  yellow: 'fc.yellow',
  green: 'fc.green',
  blue: 'fc.blue',
  purple: 'fc.purple',
  gray: 'fc.gray',
}

/** The server value as a palette colour; anything unknown (a future palette entry) renders as None. */
export function folderColorOf(value: unknown): FolderColor | null {
  return FOLDER_COLORS.find((color) => color === value) ?? null
}

/** The colour all folders share, `null` for None, or `'mixed'` when they differ. */
export function sharedColor(items: readonly { color?: string | null }[]): FolderColor | null | 'mixed' {
  const first = folderColorOf(items[0]?.color)
  return items.every((item) => folderColorOf(item.color) === first) ? first : 'mixed'
}
