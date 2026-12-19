import { INSTALLED_FROM_CHAT } from '../api/update'
import type { I18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'

/** The three messages that name who installed: a member (`{name}`), the administrator chat, or nobody (an automatic update). */
export interface InstallerMessages {
  member: MessageKey
  chat: MessageKey
  auto: MessageKey
}

/** Reads `started_by` / `last_installed_by`: a member name, the literal `chat`, or null for an automatic update. */
export function installerText(t: I18n['t'], by: string | null, messages: InstallerMessages, extra: Record<string, string | number> = {}): string {
  if (by === null) return t(messages.auto, extra)
  if (by === INSTALLED_FROM_CHAT) return t(messages.chat, extra)
  return t(messages.member, { name: by, ...extra })
}
