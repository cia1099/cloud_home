/**
 * True only when Telegram has injected its `TelegramWebviewProxy` bridge, which its Android and iOS in-app
 * web views do. Weak signals (user agent strings) are deliberately not used: a wrong guess would only add noise.
 */
export function inChatBrowser(): boolean {
  try {
    return typeof window !== 'undefined' && 'TelegramWebviewProxy' in window
  } catch {
    return false
  }
}
