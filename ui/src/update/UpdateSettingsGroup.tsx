import { useState } from 'react'
import { errorKey } from '../api/errors'
import { isPasswordError, adminRefusal } from '../api/admin'
import { saveUpdateSettings, type Channel, type Mode, type UpdateSettings, type UpdateStatus } from '../api/update'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'
import { useToast } from '../toast/useToast'
import { useAdmin } from './useAdmin'

/** Two-hour windows, as in the design; a window set some other way stays selectable. */
const WINDOWS = Array.from({ length: 12 }, (_, i) => {
  const hh = (n: number) => String((n * 2) % 24).padStart(2, '0')
  return `${hh(i)}:00-${hh(i + 1)}:00`
})

const MODE_LABEL: Record<Mode, MessageKey> = { manual: 'up.manual', auto: 'up.auto' }
const CHANNEL_LABEL: Record<Channel, MessageKey> = { stable: 'up.stable', beta: 'up.pre' }
const showWindow = (window: string) => window.replace('-', ' – ')

/** Mode, window and channel: everyone sees the values; changing them needs the administrator password, asked for in place. A caller the box refuses (no password set, or not at home) is only told to ask the administrator. */
export function UpdateSettingsGroup({ settings, onSaved }: { settings: UpdateSettings; onSaved: (status: UpdateStatus) => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const { access, lock, recheck, requestUnlock } = useAdmin()
  const [saving, setSaving] = useState(false)
  const password = access.state === 'unlocked' ? access.password : null

  const change = (patch: Partial<Pick<UpdateSettings, 'mode' | 'window' | 'channel'>>) => {
    if (password === null) return
    setSaving(true)
    saveUpdateSettings(password, patch)
      .then(
        (next) => {
          onSaved(next)
          toast({ text: t('up.saved') })
        },
        (cause: unknown) => {
          // The password was changed on the box, or the box stopped opening administration: ask again.
          if (isPasswordError(cause) || adminRefusal(cause)) recheck()
          toast({ text: t(errorKey(cause)) })
        },
      )
      .finally(() => setSaving(false))
  }

  const windows = WINDOWS.includes(settings.window) ? WINDOWS : [settings.window, ...WINDOWS]
  const modes = ['manual', 'auto'] as const satisfies readonly Mode[]
  const channels = ['stable', 'beta'] as const satisfies readonly Channel[]

  return (
    <section aria-labelledby="up-settings">
      <h2 id="up-settings" className="group-label">
        {t('up.settings')}
      </h2>
      <div className="cell-list">
        <div className="cell">
          <span className="lbl">{t('up.mode')}</span>
          {password === null ? (
            <span className="au-val">{t(MODE_LABEL[settings.mode])}</span>
          ) : (
            <div className="seg" role="group" aria-label={t('up.mode')}>
              {modes.map((mode) => (
                <button key={mode} type="button" aria-pressed={settings.mode === mode} disabled={saving} onClick={() => settings.mode !== mode && change({ mode })}>
                  {t(MODE_LABEL[mode])}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="cell">
          <span className="upd-grow">
            <span id="up-window-label" className="lbl upd-block">
              {t('up.window')}
            </span>
            <span className="hint upd-block">{t('up.window_hint')}</span>
          </span>
          {password === null ? (
            <span className="au-val">
              {showWindow(settings.window)}
            </span>
          ) : (
            <select aria-labelledby="up-window-label" className="input upd-select" value={settings.window} disabled={saving} onChange={(e) => change({ window: e.target.value })}>
              {windows.map((w) => (
                <option key={w} value={w}>
                  {showWindow(w)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="cell">
          <span className="upd-grow">
            <span className="lbl upd-block">{t('up.channel')}</span>
            {(password !== null || settings.channel === 'beta') && <span className="hint upd-block">{t('up.channel_hint')}</span>}
          </span>
          {password === null ? (
            <span className="au-val">{t(CHANNEL_LABEL[settings.channel])}</span>
          ) : (
            <div className="seg" role="group" aria-label={t('up.channel')}>
              {channels.map((channel) => (
                <button key={channel} type="button" aria-pressed={settings.channel === channel} disabled={saving} onClick={() => settings.channel !== channel && change({ channel })}>
                  {t(CHANNEL_LABEL[channel])}
                </button>
              ))}
            </div>
          )}
        </div>
        {password === null ? (
          <div className="cell au-lockrow">
            <span className="au-tile" aria-hidden="true">
              <Icon name="lock" size={18} />
            </span>
            <span className="upd-grow lbl">{t('up.locked')}</span>
            {(access.state === 'locked' || access.state === 'checking') && (
              <button type="button" className="btn tint" onClick={() => void requestUnlock('settings')}>
                {t('up.unlock')}
              </button>
            )}
          </div>
        ) : (
          <div className="cell au-lockrow">
            <span className="au-tile ok" aria-hidden="true">
              <Icon name="lock" size={18} />
            </span>
            <span className="upd-grow lbl">{t('up.unlocked')}</span>
            <button type="button" className="btn text" onClick={lock}>
              {t('up.relock')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
