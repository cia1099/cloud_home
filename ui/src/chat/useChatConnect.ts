import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import { createChatLink, getChat, type ChatLink, type ChatStatus } from '../api/chat'

/** The server does not push: while a code is shown the page asks for the state this often. */
const POLL_MS = 2000

export type ChatView =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'off' }
  | { kind: 'linked'; status: ChatStatus }
  | { kind: 'link'; link: ChatLink; status: ChatStatus }

/**
 * Loads the chat state and, when not connected, issues a one-time code and polls until the person taps Start.
 * Polling stops on unmount, when the code expires and while the tab is hidden.
 */
export function useChatConnect(onLinked: (provider: ChatLink['provider']) => void) {
  const [view, setView] = useState<ChatView>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const run = async () => {
      setView({ kind: 'loading' })
      setExpired(false)
      try {
        const status = await getChat(controller.signal)
        if (!status.configured) return setView({ kind: 'off' })
        if (status.linked) return setView({ kind: 'linked', status })
        setView({ kind: 'link', link: await createChatLink(), status })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.code === 'CHAT_NOT_CONFIGURED') setView({ kind: 'off' })
        else setView({ kind: 'error', error })
      }
    }
    void run()
    return () => controller.abort()
  }, [attempt])

  const link = view.kind === 'link' ? view.link : null
  const expiresAt = link ? Date.parse(link.expires_at) : 0

  useEffect(() => {
    if (!link || expired) return
    const controller = new AbortController()
    let busy = false
    const poll = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const status = await getChat(controller.signal)
        if (status.linked) {
          setView({ kind: 'linked', status })
          onLinked(link.provider)
        } else {
          // The stage (friend added, chat in use) and the paused state follow the poll; an unchanged answer does not re-render.
          setView((current) => (current.kind === 'link' && (current.status.stage !== status.stage || current.status.state !== status.state) ? { ...current, status } : current))
        }
      } catch {
        // A failed poll is not shown: the next one tries again, and the code stays usable.
      } finally {
        busy = false
      }
    }
    const pollTimer = window.setInterval(() => void poll(), POLL_MS)
    const expiry = window.setTimeout(() => setExpired(true), Math.max(0, expiresAt - Date.now()))
    document.addEventListener('visibilitychange', poll)
    return () => {
      controller.abort()
      window.clearInterval(pollTimer)
      window.clearTimeout(expiry)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [link, expired, expiresAt, onLinked])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { view, expired, expiresAt, reload }
}
