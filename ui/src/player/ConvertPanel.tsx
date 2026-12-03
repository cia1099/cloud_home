import { useCallback, useEffect, useRef, useState } from 'react'
import { codeKey, errorKey } from '../api/errors'
import type { MediaApi, TranscodeStatus } from '../api/media'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { POLL_MS, canStart, isActive, progressPercent } from './convert'

interface Props {
  transcode: MediaApi['transcode']
  /** The converted stream can be played now. */
  onReady: () => void
}

const isAbort = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError'

/**
 * The "Convert for playback" action of the cannot-play screen: asks the box for its state, starts a
 * job on request, shows progress, and hands over to the player when the converted file is ready.
 * When conversion cannot work here it says why in plain words; the Download button stays beside it.
 */
export function ConvertPanel({ transcode, onReady }: Props) {
  const { t } = useI18n()
  const [status, setStatus] = useState<TranscodeStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [check, setCheck] = useState(0)
  const ready = useRef(onReady)
  useEffect(() => {
    ready.current = onReady
  })

  const apply = useCallback((next: TranscodeStatus) => {
    setStatus(next)
    setError(null)
    if (next.state === 'ready') ready.current()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    transcode.status(controller.signal).then(apply, (cause: unknown) => {
      if (!isAbort(cause)) setError(t(errorKey(cause)))
    })
    return () => controller.abort()
  }, [transcode, apply, check, t])

  const active = isActive(status)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    const timer = window.setInterval(() => {
      transcode.status(controller.signal).then(apply, () => undefined) // A missed poll is retried on the next tick.
    }, POLL_MS)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [active, transcode, apply])

  const start = () => {
    setStarting(true)
    transcode
      .start()
      .then(apply, (cause: unknown) => setError(t(errorKey(cause))))
      .finally(() => setStarting(false))
  }

  if (status === null && error === null) {
    return (
      <p className="note" role="status">
        {t('loading')}
      </p>
    )
  }
  const percent = progressPercent(status)
  const reason = status && (status.state === 'unavailable' || status.state === 'failed') ? t(codeKey(status.code ?? 'UNKNOWN')) : null
  return (
    <div className="pl-convert">
      {active && (
        <>
          <div className="cv-bar" role="progressbar" aria-label={t('pl.convert_working')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}>
            <span className={percent === null ? 'indeterminate' : undefined} style={percent === null ? undefined : { width: `${percent}%` }} />
          </div>
          <p className="note" role="status">
            {status?.state === 'queued' ? t('pl.convert_queued') : percent === null ? t('pl.convert_working') : t('pl.convert_progress', { p: percent })}
          </p>
        </>
      )}
      {reason && (
        <p className="note" role={status?.state === 'failed' ? 'alert' : undefined}>
          {reason}
        </p>
      )}
      {error && (
        <p className="note" role="alert">
          {error}
        </p>
      )}
      {canStart(status) && (
        <button type="button" className="btn primary" disabled={starting} onClick={start}>
          {starting && <Icon name="spinner" size={18} className="spin" />}
          {status?.state === 'failed' ? t('pl.convert_retry') : t('pl.convert')}
        </button>
      )}
      {status === null && (
        <button type="button" className="btn" onClick={() => setCheck((n) => n + 1)}>
          {t('pl.convert_check_again')}
        </button>
      )}
    </div>
  )
}
