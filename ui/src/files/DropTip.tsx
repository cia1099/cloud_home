import { createPortal } from 'react-dom'
import { useI18n } from '../i18n/useI18n'

/**
 * The label over a drop target ("Move into Photos"). It is a live region so a screen reader hears it at once; the CSS shows it after
 * 400 ms. Without `at` it sits inside a tile; with `at` (a point in the viewport) it is drawn on the page, free of the clipping and
 * blurred layers of the breadcrumb bar and the sidebar.
 */
export function DropTip({ over, name, at }: { over: 'ok' | 'no' | null; name: string; at?: { x: number; y: number } | null }) {
  const { t } = useI18n()
  if (over === null) return null
  const tip = (
    <span className={over === 'no' ? 'dtip no' : 'dtip'} role="status" style={at ? { position: 'fixed', left: at.x, top: at.y, insetInlineStart: 'auto', transform: 'translateX(-50%)' } : undefined}>
      {over === 'ok' ? t('files.drop.into', { folder: name }) : t('files.drop.self')}
    </span>
  )
  return at ? createPortal(tip, document.body) : tip
}
