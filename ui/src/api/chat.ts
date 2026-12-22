import { api } from './client'

export interface ChatStatus {
  /** False when the owner has not set up a chat provider (CHAT_PROVIDER=none). */
  configured: boolean
  linked: boolean
  /** The display name of the linked chat, masked by the server. */
  chat_name: string | null
  linked_at: string | null
  /** The box cannot message this chat (the bot was blocked or deleted) until the person presses Start in the bot. */
  unreachable: boolean
}

export interface ChatLink {
  bot_username: string
  code: string
  /** The `https://t.me/<bot>?start=<code>` deep link; the QR and the Open Telegram button carry the same one. */
  link: string
  expires_at: string
}

export const getChat = (signal?: AbortSignal) => api<ChatStatus>('/me/chat', { signal })

/** Issues a new one-time code; an earlier unused code stops working. */
export const createChatLink = () => api<ChatLink>('/me/chat/link', { method: 'POST' })

export const disconnectChat = () => api<{ ok: true }>('/me/chat', { method: 'DELETE' })
