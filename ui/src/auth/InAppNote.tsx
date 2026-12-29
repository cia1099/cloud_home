import { useState } from 'react'
import { useCopy } from '../copy/useCopy'
import { useI18n } from '../i18n/useI18n'
import { inChatBrowser } from './inApp'

/** Shown only inside a chat app's in-app browser: suggests continuing in the real browser, by opening `url` or copying it. */
export function InAppNote({ url }: { url: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const { copy, manual } = useCopy()
  if (!inChatBrowser()) return null
  return (
    <div className="inapp-note" role="note">
      <p>{t('reset.inapp_x')}</p>
      <div className="inapp-actions">
        <a className="btn plain" href={url} target="_blank" rel="noopener noreferrer">
          {t('reset.inapp_open')}
        </a>
        <button type="button" className="btn plain" onClick={(event) => void copy(event.currentTarget, url, { text: t('reset.inapp_copied') }, null, () => setCopied(true))}>
          {copied ? t('reset.inapp_copied') : t('reset.inapp_copy')}
        </button>
      </div>
      {manual}
    </div>
  )
}
