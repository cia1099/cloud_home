import { api } from './client'

/** The chat apps a box can run side by side; the order is the order of the cards. */
export const CHAT_APPS = ['telegram', 'line'] as const
export type ChatApp = (typeof CHAT_APPS)[number]

/** The health of one app: `credentials_rejected` pauses it (the administrator sees why), `temporary_failure` is a short outage. */
export type ChatAppState = 'off' | 'ok' | 'credentials_rejected' | 'temporary_failure'

/** LINE connect progress: friend added, code not yet received (`awaiting_code`; Telegram starts here), or this LINE account belongs to another account (`chat_in_use`). */
export type ChatStage = 'awaiting_friend' | 'awaiting_code' | 'chat_in_use'

/** The LINE allowance warning one member sees while it applies: `low` (80%), `reserve_only` (only the reserve is left), `used_up`. `resets_at` is `YYYY-MM-DD`. */
export interface ChatQuotaWarning {
  level: 'low' | 'reserve_only' | 'used_up'
  resets_at: string
}

/** One app as the signed-in person sees it. */
export interface ChatAppStatus {
  app: ChatApp
  /** False when the box has no keys for the app; a link the person made earlier is kept (`linked`) and works again when the app is back. */
  enabled: boolean
  linked: boolean
  /** The display name of the linked chat, masked by the server. */
  chat_name: string | null
  linked_at: string | null
  /** The box cannot message this chat (the bot was blocked or deleted) until the person presses Start in the bot. */
  unreachable: boolean
  /** The bot or Official Account id without `@`; null until the box has looked it up. */
  bot_username: string | null
  /** The bot or Official Account display name; null before the first poll. */
  agent_name: string | null
  state: ChatAppState
  stage: ChatStage | null
  /** LINE only; null for Telegram and while the allowance is fine. */
  quota_warning: ChatQuotaWarning | null
}

export interface ChatOverview {
  apps: ChatAppStatus[]
  /** Linked on at least one enabled app and every such link is unreachable (R-119). */
  all_unreachable: boolean
}

export interface ChatLink {
  app: ChatApp
  /** The Telegram bot username, or the LINE Official Account basic id, without the `@`. */
  bot_username: string
  code: string
  /** Telegram: the `https://t.me/<bot>?start=<code>` deep link (QR and Open Telegram). LINE: the `oaMessage` link that opens the chat with the code filled in (Send Code in LINE). */
  link: string
  /** LINE only: the permanent add-as-friend link (the QR and Add as Friend); null for Telegram. */
  friend_link: string | null
  expires_at: string
}

export const getChat = (signal?: AbortSignal) => api<ChatOverview>('/me/chat', { signal })

/** Issues a new one-time code for the app; an earlier unused code stops working. */
export const createChatLink = (app: ChatApp) => api<ChatLink>('/me/chat/link', { method: 'POST', body: { app } })

/** Removes this person's link in one app; the others stay. */
export const unlinkChat = (app: ChatApp) => api<{ ok: true }>(`/me/chat/${app}`, { method: 'DELETE' })

/** An app that is on, or that the person still has a link to; an app with neither carries nothing to show. */
export const visibleApps = (overview: ChatOverview): ChatAppStatus[] => overview.apps.filter((status) => status.enabled || status.linked)
