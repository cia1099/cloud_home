import type { SyntheticEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { useI18n } from '../i18n/useI18n'
import { CopyField } from './CopyField'

const stop = (event: SyntheticEvent) => event.stopPropagation()
/** The caller may be a viewer with its own keys: what happens in the dialog stays in it. */
const KEPT_INSIDE = { onKeyDown: stop, onCancel: stop, onPointerDown: stop, onPointerUp: stop }

/** Nothing could copy outside a dialog: the text in a dialog of its own. `title` is the name of the button pressed. */
export function ManualCopy({ title, text, how, used, onCopy, onClose }: { title: string; text: string; how: string; used: boolean; onCopy: () => void; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <div className="copy-manual" {...KEPT_INSIDE}>
      <Dialog title={title} onClose={onClose}>
        <CopyField text={text} how={how} used={used} onCopy={onCopy} />
        <div className="row-end">
          <button type="button" className="btn primary" onClick={onClose}>
            {t('preview.close')}
          </button>
        </div>
      </Dialog>
    </div>
  )
}
