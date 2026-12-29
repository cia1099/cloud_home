import { useCallback, useEffect, useState } from 'react'
import { adminRefusal, checkAdminChat, fetchAdminChat, isPasswordError, unpairAdmin, type AdminAccount, type AdminChat, type AdminChatApp } from '../api/admin'
import type { ChatApp } from '../api/chat'
import { errorKey } from '../api/errors'
import { appName } from '../chat/model'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon, type IconName } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'
import { PairDialog } from './PairDialog'
import { QuotaCard } from './QuotaCard'
import { useAdmin } from './useAdmin'

/** The report site's Telegram guide (R-119): where a new bot token goes and how the box recovers. It also introduces LINE. */
export const TELEGRAM_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/telegram/'
/** The same for LINE (R-068). */
export const LINE_GUIDE_URL = 'https://report.cia1099.cloudns.ch/setup/line/'

const guideUrl = (app: ChatApp) => (app === 'line' ? LINE_GUIDE_URL : TELEGRAM_GUIDE_URL)

/** An app is shown when it is on, or when people still hold links or pairings for it (the page then says "kept"). */
const shown = (app: AdminChatApp) => app.enabled || app.members_connected > 0 || app.admins.length > 0

/**
 * The "Chat Apps" group of the Administration page (R-119, R-068; design/chat-apps-spec.md section 6): one block per app with its own
 * health (status, last check, Check Now, members connected, unreachable members, the monthly LINE allowance, paired administrators with
 * Pair and Unpair), then Chat links: one row per person and app with Remove Chat Link. Renders nothing while loading.
 */
export function ChatGroup({ password, accounts, onRemoveLink }: { password: string; accounts: readonly AdminAccount[]; onRemoveLink: (account: AdminAccount, app: ChatApp) => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const { recheck } = useAdmin()
  const [chat, setChat] = useState<AdminChat | null>(null)
  const [checking, setChecking] = useState<ChatApp | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchAdminChat(password, controller.signal).then(setChat, (cause: unknown) => {
      if (controller.signal.aborted) return
      if (isPasswordError(cause) || adminRefusal(cause)) recheck()
    })
    return () => controller.abort()
  }, [password, recheck])

  const check = useCallback(
    (app: ChatApp) => {
      setChecking(app)
      checkAdminChat(password, app)
        .then(setChat, (cause: unknown) => {
          if (isPasswordError(cause) || adminRefusal(cause)) recheck()
          else toast({ text: t(errorKey(cause)) })
        })
        .finally(() => setChecking(null))
    },
    [password, recheck, toast, t],
  )

  if (!chat) return null
  const apps = chat.apps.filter(shown)

  return (
    <section className="au-chat" aria-labelledby="ad-chat">
      <div className="au-gl">
        <h2 id="ad-chat" className="group-label">
          {t('ad.chat')}
        </h2>
      </div>
      {apps.length === 0 && (
        <div className="state">
          <span className="big gray" aria-hidden="true">
            <Icon name="chat" size={44} />
          </span>
          <h3>{t('ad.chat_none_t')}</h3>
          <p>{t('ad.chat_none_x')}</p>
          <a className="btn tint" href={TELEGRAM_GUIDE_URL} target="_blank" rel="noopener noreferrer" aria-label={`${t('ad.help')} (${t('ho.ext')})`}>
            <Icon name="external" size={16} />
            {t('ad.help')}
          </a>
        </div>
      )}
      {apps.map((app) => (
        <AppBlock key={app.app} app={app} total={chat.members_total} password={password} checking={checking === app.app} onCheck={() => check(app.app)} onChanged={setChat} />
      ))}
      {apps.length > 0 && <ChatLinks accounts={accounts} apps={apps} onRemove={onRemoveLink} />}
    </section>
  )
}

/** The rounded icon tile of a list row (blue for the app, grey for the rest). */
function Tile({ icon, accent = false }: { icon: IconName; accent?: boolean }) {
  return (
    <span className={accent ? 'chat-tile' : 'chat-tile gray'} aria-hidden="true">
      <Icon name={icon} size={20} />
    </span>
  )
}

/** One chat app with its own health: a paused or off app never hides the others. */
function AppBlock({ app, total, password, checking, onCheck, onChanged }: { app: AdminChatApp; total: number; password: string; checking: boolean; onCheck: () => void; onChanged: (chat: AdminChat) => void }) {
  const { t, tn, date, locale } = useI18n()
  const toast = useToast()
  const { recheck } = useAdmin()
  const [pairing, setPairing] = useState(false)
  const [unpairing, setUnpairing] = useState<{ id: string; name: string } | null>(null)

  const line = app.app === 'line'
  const name = appName(app.app)
  const id = `ad-chat-${app.app}`
  const rejected = app.enabled && app.state === 'credentials_rejected'
  const since = app.state_since ? date(app.state_since) : ''
  const agent = app.bot_username ? t(line ? 'ad.chat_agent_line' : 'ad.chat_agent_tg', { id: `@${app.bot_username}` }) : null
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(app.unreachable_members)
  const checkButton = (cls: string) => (
    <button type="button" className={`btn ${cls}`} disabled={checking} onClick={onCheck}>
      {checking && <Icon name="spinner" size={16} className="spin" />}
      {t('ad.chat_check')}
    </button>
  )
  const paired = (fresh: AdminChat, who: string) => {
    onChanged(fresh)
    setPairing(false)
    toast({ text: t('ad.chat_pair_toast', { name: who }) })
  }

  return (
    <section className="au-chat-app" aria-labelledby={id}>
      {rejected && (
        <p className="au-note err" role="alert">
          <Icon name="alert" size={18} />
          <span className="grow">
            <b>{t(line ? 'ad.chat_rej_t_line' : 'ad.chat_rej_t')}</b>
            <span>{t(line ? 'ad.chat_rej_x_line' : 'ad.chat_rej_x')}</span>
            <span className="au-note-actions">
              <a className="btn primary" href={guideUrl(app.app)} target="_blank" rel="noopener noreferrer" aria-label={`${t('ad.help')} (${t('ho.ext')})`}>
                <Icon name="external" size={16} />
                {t('ad.help')}
              </a>
              {checkButton('plain')}
            </span>
          </span>
        </p>
      )}
      {app.enabled && app.state === 'temporary_failure' && (
        <p className="au-note" role="status">
          <Icon name="wifioff" size={18} />
          <span className="grow">{t('ad.chat_tmp', { app: name, since })}</span>
        </p>
      )}
      <div className="cell-list">
        <div className="cell au-chat-head">
          <Tile icon="chat" accent />
          <span className="au-chat-id">
            <h3 id={id} className="lbl">
              {name}
            </h3>
            {agent && <span className="hint au-ellipsis">{agent}</span>}
            {app.enabled && <span className="hint">{app.last_checked_at ? t('ad.chat_checked', { time: date(app.last_checked_at) }) : t('ad.chat_never_checked')}</span>}
          </span>
          <span className="au-chat-act">
            <span className={!app.enabled ? 'chip' : rejected ? 'chip err' : 'chip ok'}>
              <Icon name={!app.enabled ? 'minus' : rejected ? 'alert' : 'check'} size={12} />
              {t(!app.enabled ? 'ap.chip_off' : rejected ? 'ad.chat_paused' : 'ad.chat_ok')}
            </span>
            {app.enabled && !rejected && checkButton('text')}
          </span>
        </div>
        {app.enabled && (
          <>
            <div className="cell">
              <Tile icon="users" />
              <span className="au-chat-id lbl">{t('ad.chat_members')}</span>
              <span className="num">{t('ad.chat_members_v', { n: app.members_connected, m: total })}</span>
            </div>
            <div className="cell">
              <Tile icon="alert" />
              <span className="au-chat-id">
                <span className="lbl">{t('ad.chat_unreach_members')}</span>
                {app.unreachable_members.length > 0 && <span className="hint">{names}</span>}
              </span>
              <span className="num">{app.unreachable_members.length}</span>
            </div>
          </>
        )}
      </div>
      {!app.enabled && (
        <p className="hint group-note">{tn('ad.chat_off_x', app.members_connected, { app: name })}</p>
      )}
      {app.enabled && app.unreachable_members.length > 0 && (
        <p className="au-note" role="status">
          <Icon name="alert" size={18} />
          <span className="grow">
            <b>{t('ad.chat_unra_t')}</b>
            <span>{t(line ? 'ad.chat_unra_x_line' : 'ad.chat_unra_x_tg', { names })}</span>
          </span>
        </p>
      )}
      {app.enabled && app.quota && <QuotaCard quota={app.quota} onCheck={onCheck} checking={checking} />}
      {app.enabled && (
        <>
          <div className="au-gl">
            <h4 className="group-label">{t('ad.chat_admins', { app: name })}</h4>
          </div>
          <ul className="cell-list">
            {app.admins.map((admin) => (
              <li key={admin.id} className="cell">
                <Tile icon="users" />
                <span className="au-chat-id">
                  <span className="lbl">{admin.label}</span>
                  {admin.masked_name !== admin.label && <span className="hint">{admin.masked_name}</span>}
                </span>
                {admin.unreachable && (
                  <span className="chip warn">
                    <Icon name="alert" size={12} />
                    {t('ad.chat_unreach')}
                  </span>
                )}
                <button type="button" className="ibtn" aria-label={`${t('ad.chat_unpair')}: ${admin.label} (${name})`} onClick={() => setUnpairing({ id: admin.id, name: admin.label })}>
                  <Icon name="more" size={20} />
                </button>
              </li>
            ))}
            <li className="cell">
              <button type="button" className="btn text au-pair" aria-label={`${t('ad.chat_pair')} (${name})`} onClick={() => setPairing(true)}>
                <Tile icon="plus" accent />
                <span>
                  {t('ad.chat_pair')}
                  <span className="hint">{t('ad.chat_pair_s')}</span>
                </span>
              </button>
            </li>
          </ul>
          <p className="hint group-note">{t('ad.chat_admins_x')}</p>
          {app.admins.some((admin) => admin.unreachable) && <p className="hint group-note">{t('ad.chat_unreach_x')}</p>}
        </>
      )}
      {pairing && <PairDialog password={password} app={app.app} knownIds={app.admins.map((admin) => admin.id)} onPaired={paired} onClose={() => setPairing(false)} />}
      {unpairing && (
        <ConfirmDialog
          title={t('ad.chat_unpair_t', { name: unpairing.name })}
          text={t('ad.chat_unpair_x', { name: unpairing.name, app: name })}
          confirmLabel={t('ad.chat_unpair')}
          onConfirm={() =>
            unpairAdmin(password, unpairing.id)
              .then(() => fetchAdminChat(password))
              .then(
                (fresh) => {
                  onChanged(fresh)
                  toast({ text: t('ad.chat_unpair_toast', { name: unpairing.name }) })
                },
                (cause: unknown) => {
                  if (isPasswordError(cause) || adminRefusal(cause)) recheck()
                  else toast({ text: t(errorKey(cause)) })
                },
              )
          }
          onClose={() => setUnpairing(null)}
        />
      )}
    </section>
  )
}

/** Chat links: one row per person and app they linked, each with its own Remove Chat Link (the way out for someone locked out). */
function ChatLinks({ accounts, apps, onRemove }: { accounts: readonly AdminAccount[]; apps: readonly AdminChatApp[]; onRemove: (account: AdminAccount, app: ChatApp) => void }) {
  const { t } = useI18n()
  const people = accounts.filter((account) => account.deleted_at === null && account.chat_links.length > 0)
  if (people.length === 0) return null
  return (
    <>
      <div className="au-gl">
        <h3 className="group-label">{t('ad.chat_links')}</h3>
      </div>
      <ul className="cell-list">
        {people.flatMap((account) =>
          apps
            .map((app) => ({ app: app.app, enabled: app.enabled, link: account.chat_links.find((link) => link.app === app.app) }))
            .filter((row) => row.link)
            .map((row) => {
              const name = appName(row.app)
              return (
                <li key={`${account.id}-${row.app}`} className="cell au-link-row">
                  <Tile icon="chat" accent />
                  <span className="au-chat-id">
                    <span className="lbl">{account.username}</span>
                    <span className="hint">{name}</span>
                  </span>
                  <span className="au-chat-act">
                  {!row.enabled ? (
                    <span className="chip">
                      <Icon name="minus" size={12} />
                      {t('ap.chip_off')}
                    </span>
                  ) : row.link?.unreachable ? (
                    <span className="chip warn">
                      <Icon name="alert" size={12} />
                      {t('ad.chat_unreach')}
                    </span>
                  ) : null}
                  <button type="button" className="btn text" aria-label={`${t('admin.acct.unlink')}: ${account.username} (${name})`} onClick={() => onRemove(account, row.app)}>
                    {t('admin.acct.unlink')}
                  </button>
                  </span>
                </li>
              )
            }),
        )}
      </ul>
      <p className="hint group-note">{t('ad.chat_links_x')}</p>
    </>
  )
}
