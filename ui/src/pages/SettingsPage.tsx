import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon } from '../components/Icon'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useSession } from '../session/useSession'
import { APPEARANCES, type Appearance } from '../theme/theme'
import { useTheme } from '../theme/useTheme'
import { UpdateDot } from '../update/UpdateDot'
import { DownloadSection } from '../settings/DownloadSection'
import { ChatCell } from '../settings/ChatCell'
import { ProfileSection } from '../settings/ProfileSection'
import { MapSettings } from '../settings/MapSettings'
import { PhotosSettings } from '../settings/PhotosSettings'
import { SignInMethods } from '../settings/SignInMethods'

const APPEARANCE_LABELS: Record<Appearance, MessageKey> = {
  auto: 'settings.appearance.auto',
  light: 'settings.appearance.light',
  dark: 'settings.appearance.dark',
}

/** Account things first, technical ones last (R-127): profile, security, ways to sign in (R-012), preferences, then the account. */
export function SettingsPage() {
  const { t } = useI18n()
  const { session, signOut } = useSession()
  const { appearance, setAppearance } = useTheme()
  const [signingOut, setSigningOut] = useState(false)
  const user = session.phase === 'authed' ? session.user : null
  const { hash } = useLocation()

  // "Photos Settings" in Photos mode links to #photos.
  useEffect(() => {
    if (hash === '#photos') document.getElementById('photos')?.scrollIntoView()
  }, [hash])

  return (
    <div className="page">
      <h1 className="h1">{t('settings.title')}</h1>
      {user && (
        <>
          <section>
            <h2 className="group-label">{t('settings.profile')}</h2>
            <ProfileSection key={user.id} user={user} />
          </section>
          <section>
            <h2 className="group-label">{t('chat.security')}</h2>
            <div className="cell-list">
              <ChatCell />
              <Link className="cell" to="/settings/devices">
                <span className="lbl">{t('devices.title')}</span>
                <Icon name="chevR" size={16} />
              </Link>
            </div>
          </section>
          <section>
            <h2 className="group-label">{t('account.methods')}</h2>
            <SignInMethods user={user} />
          </section>
        </>
      )}
      <section>
        <h2 className="group-label">{t('settings.language')}</h2>
        <div className="cell-list">
          <div className="cell">
            <LanguageSwitch />
          </div>
        </div>
      </section>
      <section>
        <h2 className="group-label">{t('settings.appearance')}</h2>
        <div className="cell-list">
          <div className="cell">
            <div className="seg" role="group" aria-label={t('settings.appearance')}>
              {APPEARANCES.map((choice) => (
                <button key={choice} type="button" aria-pressed={choice === appearance} onClick={() => setAppearance(choice)}>
                  {t(APPEARANCE_LABELS[choice])}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
      <DownloadSection />
      <section id="photos">
        <h2 className="group-label">{t('st.photos')}</h2>
        <PhotosSettings />
        <MapSettings />
      </section>
      <section>
        <div className="cell-list">
          <Link className="cell" to="/settings/media">
            <span className="lbl">{t('md.title')}</span>
            <Icon name="chevR" size={16} />
          </Link>
        </div>
      </section>
      <section className="phone-only">
        <div className="cell-list">
          <Link className="cell" to="/storage">
            <span className="lbl">{t('nav.storage')}</span>
            <Icon name="chevR" size={16} />
          </Link>
        </div>
      </section>
      <section className="phone-only">
        <h2 className="group-label">{t('nav.system')}</h2>
        <div className="cell-list">
          <Link className="cell" to="/update">
            <span className="lbl">{t('nav.update')}</span>
            <UpdateDot />
            <Icon name="chevR" size={16} />
          </Link>
          <Link className="cell" to="/admin">
            <span className="lbl">{t('nav.admin')}</span>
            <Icon name="chevR" size={16} />
          </Link>
        </div>
      </section>
      <section>
        <h2 className="group-label">{t('settings.account')}</h2>
        <div className="cell-list">
          <div className="cell">
            <span className="lbl">{user?.username}</span>
            <button
              type="button"
              className="btn plain"
              disabled={signingOut}
              onClick={() => {
                setSigningOut(true)
                void signOut()
              }}
            >
              {t('auth.sign_out')}
            </button>
          </div>
        </div>
      </section>
      <p className="small num">
        {t('app.name')} {__APP_VERSION__}
      </p>
    </div>
  )
}
