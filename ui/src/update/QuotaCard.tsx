import { type ChatQuota } from '../api/admin'
import { Icon } from '../components/Icon'
import { formatDay } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'

type Level = 'ok' | 'warn' | 'out'

/** The "Monthly LINE Messages" card (design/chat-apps-spec.md section 7): figures in text, a labelled meter and a chip with icon and word, so colour is never the only carrier. */
export function QuotaCard({ quota, onCheck, checking }: { quota: ChatQuota; onCheck: () => void; checking: boolean }) {
  const { t, locale, date } = useI18n()
  const resets = formatDay(locale, quota.resets_at)
  const { limit, used } = quota
  const known = quota.state === 'known' && limit !== null && used !== null
  const level: Level = !known ? 'ok' : used >= limit ? 'out' : quota.warn_at !== null && used >= quota.warn_at ? 'warn' : 'ok'
  const reserved = known && quota.reserve_at !== null && used >= quota.reserve_at
  const updated = quota.updated_at ? <span className="hint">{t('ad.q_upd', { time: date(quota.updated_at) })}</span> : null

  return (
    <section className="au-quota" aria-labelledby="ad-quota">
      <div className="au-quota-head">
        <h3 id="ad-quota">{t('ad.q_title')}</h3>
        {known ? (
          <span className={`chip ${level === 'ok' ? 'ok' : level === 'warn' ? 'warn' : 'err'}`}>
            <Icon name={level === 'ok' ? 'check' : 'alert'} size={12} />
            {t(level === 'ok' ? 'ad.q_chip_ok' : level === 'warn' ? 'ad.q_chip_warn' : 'ad.q_chip_out')}
          </span>
        ) : quota.state === 'unlimited' ? (
          <span className="chip ok">
            <Icon name="check" size={12} />
            {t('ad.q_unl_t')}
          </span>
        ) : (
          <span className="chip">
            <Icon name="info" size={12} />
            {t('ad.q_chip_unk')}
          </span>
        )}
      </div>
      {known && (
        <>
          <p className="au-quota-fig">
            <span className="num big">{t('ad.q_used', { n: used, m: limit })}</span>
            <span className="num">{t('ad.q_left', { n: quota.remaining ?? Math.max(0, limit - used) })}</span>
          </p>
          <div
            className={`au-meter ${level}`}
            role="meter"
            aria-label={`${t('ad.q_title')}: ${t('ad.q_used', { n: used, m: limit })}`}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used, limit)}
            aria-valuetext={t('ad.q_used', { n: used, m: limit })}
          >
            <span className="fill" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
            {quota.reserve_at !== null && <span className="au-reserve" style={{ insetInlineStart: `${(quota.reserve_at / limit) * 100}%` }} />}
          </div>
          {level === 'warn' && (
            <p className="au-note" role="status">
              <Icon name="alert" size={18} />
              <span className="grow">
                <b>{t('ad.q_warn_t')}</b>
                <span>{reserved ? t('ad.q_reserve_x', { n: used, m: limit, k: quota.reserve ?? 0 }) : t('ad.q_warn_x', { n: used, m: limit, r: quota.reserve_at ?? limit, k: quota.reserve ?? 0 })}</span>
              </span>
            </p>
          )}
          {level === 'out' && (
            <p className="au-note err" role="alert">
              <Icon name="alert" size={18} />
              <span className="grow">
                <b>{t('ad.q_out_t')}</b>
                <span>{t('ad.q_out_x', { date: resets })}</span>
              </span>
            </p>
          )}
          <p className="hint">{t('ad.q_free', { m: limit })}</p>
          <details className="au-what" open={level !== 'ok'}>
            <summary>
              <Icon name="chevR" size={14} />
              {t('ad.q_what')}
            </summary>
            <ul>
              <li>{t('ad.q_b0', { n: quota.warn_at ?? limit })}</li>
              <li>{t('ad.q_b1', { r: quota.reserve_at ?? limit, k: quota.reserve ?? 0 })}</li>
              <li>{t('ad.q_b2', { m: limit, date: resets })}</li>
              <li>{t('ad.q_b3')}</li>
            </ul>
          </details>
        </>
      )}
      {quota.state === 'unlimited' && <p className="hint">{t('ad.q_unl_x', { n: used ?? 0 })}</p>}
      {quota.state === 'unavailable' && (
        <p className="au-note" role="status">
          <Icon name="info" size={18} />
          <span className="grow">
            <b>{t('ad.q_unk_t')}</b>
            <span>{t('ad.q_unk_x')}</span>
            <button type="button" className="btn text" disabled={checking} onClick={onCheck}>
              {t('ad.chat_check')}
            </button>
          </span>
        </p>
      )}
      <p className="au-quota-foot">
        <span className="hint">{t('ad.q_resets', { date: resets })}</span>
        {updated}
      </p>
    </section>
  )
}
