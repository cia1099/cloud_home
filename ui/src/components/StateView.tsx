import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { Icon, type IconName } from './Icon'
import { useI18n } from '../i18n/useI18n'
import { errorKey } from '../api/errors'
import { ApiError } from '../api/client'
import { useDriveReturn } from '../session/useDriveRetry'

/** Centered empty or error state: big tinted icon, title, one sentence and an optional action. */
export function StateView({ ref, icon, tone, title, text, heading = false, children }: { ref?: Ref<HTMLDivElement>; icon: IconName; tone?: 'warn' | 'err' | 'gray'; title: string; text: string; /** The state is the page: its title is the `h1` and can take the focus. */ heading?: boolean; children?: ReactNode }) {
  const Title = heading ? 'h1' : 'h2'
  return (
    <div ref={ref} className="state">
      <span className={tone ? `big ${tone}` : 'big'} aria-hidden="true">
        <Icon name={icon} size={44} />
      </span>
      <Title tabIndex={heading ? -1 : undefined}>{title}</Title>
      <p>{text}</p>
      {children}
    </div>
  )
}

/** Placeholder rows with the footprint of a real list, announced as loading. */
export function ListSkeleton() {
  const { t } = useI18n()
  return (
    <div className="skeleton skeleton-list" aria-busy="true" aria-label={t('loading')} role="status">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="sk" />
      ))}
    </div>
  )
}

/** The load-failure state of a page: offline, drive missing or generic, always with Try Again. A missing drive also retries by itself, and a focus inside the state moves to the content when the state goes away. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n()
  useDriveReturn(error, onRetry)
  const state = useRef<HTMLDivElement>(null)
  // A layout effect: its cleanup runs while the state is still in the page, so it can tell whether the focus is in it.
  useLayoutEffect(() => {
    const node = state.current
    return () => {
      if (node?.contains(document.activeElement)) document.getElementById('content')?.focus({ preventScroll: true })
    }
  }, [])
  const code = error instanceof ApiError ? error.code : ''
  const retry = (
    <button type="button" className="btn primary" onClick={onRetry}>
      {t('retry')}
    </button>
  )
  if (code === 'DRIVE_UNAVAILABLE') return <StateView ref={state} icon="drive" tone="warn" title={t('files.error_drive.title')} text={t('files.error_drive.text')}>{retry}</StateView>
  if (code === 'NETWORK') return <StateView ref={state} icon="wifioff" tone="gray" title={t('files.offline.title')} text={t('files.offline.text')}>{retry}</StateView>
  return <StateView ref={state} icon="alert" tone="err" title={t('list.error.title')} text={t(errorKey(error))}>{retry}</StateView>
}
