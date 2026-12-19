import type { AdminAccount } from '../api/admin'

export type MemberSort = 'used' | 'files' | 'name'
export const MEMBER_SORTS: readonly MemberSort[] = ['used', 'files', 'name']

/** Days a deleted member's files stay in the Trash (spec/backend.md). */
export const RETENTION_DAYS = 7

const SORT_KEY = 'ch.admin.sort'

/** The sort choice, remembered per device. */
export function loadSort(): MemberSort {
  const stored = localStorage.getItem(SORT_KEY)
  return MEMBER_SORTS.find((sort) => sort === stored) ?? 'used'
}

export function saveSort(sort: MemberSort): void {
  localStorage.setItem(SORT_KEY, sort)
}

export const isDeleted = (account: AdminAccount): boolean => account.deleted_at !== null

/** Everything the account holds on the drive: files in use and its Trash. */
export const usedBytes = (account: AdminAccount): number => account.bytes_files + account.bytes_trash

export interface MemberGroups {
  waiting: AdminAccount[]
  members: AdminAccount[]
  /** Rejected and deleted accounts. */
  inactive: AdminAccount[]
}

/** Splits by what needs doing: waiting first, people in use, then rejected and deleted. */
export function groupAccounts(accounts: readonly AdminAccount[], sort: MemberSort, locale: string): MemberGroups {
  const byName = (a: AdminAccount, b: AdminAccount) => a.username.localeCompare(b.username, locale)
  const order: Record<MemberSort, (a: AdminAccount, b: AdminAccount) => number> = {
    used: (a, b) => usedBytes(b) - usedBytes(a) || byName(a, b),
    files: (a, b) => b.file_count - a.file_count || byName(a, b),
    name: byName,
  }
  const waiting = accounts.filter((a) => !isDeleted(a) && a.approval_status === 'pending')
  const members = accounts.filter((a) => !isDeleted(a) && a.approval_status === 'approved').sort(order[sort])
  const inactive = accounts.filter((a) => isDeleted(a) || a.approval_status === 'rejected')
  return { waiting, members, inactive }
}

/** The typed confirmation of an irreversible action: the member's name, ignoring case and surrounding spaces. */
export const typedMatches = (typed: string, name: string): boolean => typed.trim().toLowerCase() === name.trim().toLowerCase() && name.trim() !== ''
