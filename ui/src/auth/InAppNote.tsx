import { useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { inChatBrowser } from './inApp'

/** Shown only inside a chat app's in-app browser: suggests continuing in the real browser, by opening `url` or copying it. */
export function InAppNote({ url }: { url: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  if (!inChatBrowser()) return null
  return (
    <div className="inapp-note" role="note">
      <p>{t('reset.inapp_x')}</p>
      <div className="inapp-actions">
        <a className="btn plain" href={url} target="_blank" rel="noopener noreferrer">
          {t('reset.inapp_open')}
        </a>
        <button type="button" className="btn plain" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined)}>
          {copied ? t('reset.inapp_copied') : t('reset.inapp_copy')}
        </button>
      </div>
    </div>
  )
}
