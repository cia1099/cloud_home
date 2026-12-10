import { dismissChatUnlinkedNotice } from '../api/auth'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useSession } from '../session/useSession'
import './notice.css'

/** Tells the member, once, that an administrator removed their chat link (R-103); closing it clears the flag on the server. */
export function ChatUnlinkedNotice() {
  const { t } = useI18n()
  const { session, setUser } = useSession()
  if (session.phase !== 'authed' || !session.user.chat_unlinked_by_admin) return null
  const user = session.user
  return (
    <div className="notice-bar" role="status">
      <Icon name="info" size={18} />
      <span>{t('chat.unlinked_by_admin')}</span>
      <button
        type="button"
        className="btn plain"
        onClick={() => {
          setUser({ ...user, chat_unlinked_by_admin: false })
          void dismissChatUnlinkedNotice().catch(() => setUser(user))
        }}
      >
        {t('chat.unlinked_dismiss')}
      </button>
    </div>
  )
}
