import { api } from './client'

/** The one chat app of this box (`CHAT_PROVIDER`); `none` when the owner has not set one up. */
export type ChatProviderId = 'none' | 'telegram' | 'line'

export interface ChatStatus {
  provider: ChatProviderId
  /** False when the owner has not set up a chat provider (CHAT_PROVIDER=none). */
  configured: boolean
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
  /** `credentials_rejected`: the box cannot send messages right now (the administrator sees why). */
  state: 'off' | 'ok' | 'credentials_rejected' | 'temporary_failure'
  /** LINE connect progress: friend added, code not yet received (`awaiting_code`; Telegram starts here), or this LINE account belongs to another account (`chat_in_use`). Null once linked or when off. */
  stage: ChatStage | null
}

export type ChatStage = 'awaiting_friend' | 'awaiting_code' | 'chat_in_use'

export interface ChatLink {
  provider: 'telegram' | 'line'
  /** The Telegram bot username, or the LINE Official Account basic id, without the `@`. */
  bot_username: string
  code: string
  /** Telegram: the `https://t.me/<bot>?start=<code>` deep link (QR and Open Telegram). LINE: the `oaMessage` link that opens the chat with the code filled in (Send Code in LINE). */
  link: string
  /** LINE only: the permanent add-as-friend link (the QR and Add as Friend); null for Telegram. */
  friend_link: string | null
  expires_at: string
}

export const getChat = (signal?: AbortSignal) => api<ChatStatus>('/me/chat', { signal })

/** Issues a new one-time code; an earlier unused code stops working. */
export const createChatLink = () => api<ChatLink>('/me/chat/link', { method: 'POST' })

export const disconnectChat = () => api<{ ok: true }>('/me/chat', { method: 'DELETE' })
