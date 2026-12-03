import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { FolderIcon } from './FolderIcon'
import { COLOR_NAME_KEY, FOLDER_COLORS, type FolderColor } from './folderColor'

/** `'mixed'`: several folders with different colours, so no option is checked. */
export type PickerValue = FolderColor | null | 'mixed'
/** Sets the colour on the server (`previous` is what Undo restores); resolves to false when it failed, so the picker can put the check mark back. */
export type ApplyColor = (color: FolderColor | null, previous: PickerValue) => Promise<boolean>

const OPTIONS: readonly (FolderColor | null)[] = [null, ...FOLDER_COLORS]

/** Optimistic value: the check mark moves at once and returns if the server refuses. */
function useColorValue(initial: PickerValue, apply: ApplyColor) {
  const [value, setValue] = useState(initial)
  const pick = (color: FolderColor | null) => {
    const previous = value
    setValue(color)
    void apply(color, previous).then((ok) => {
      if (!ok) setValue(previous)
    })
  }
  return [value, pick] as const
}

const swatchStyle = (color: FolderColor | null): CSSProperties | undefined =>
  color ? ({ '--s1': `var(--fc-${color}-1)`, '--s2': `var(--fc-${color}-2)` } as CSSProperties) : undefined // custom properties are not in CSSProperties

/** The tab stop of a radio group: the checked option, or the first. */
const tabbable = (value: PickerValue) => (value === 'mixed' ? 0 : Math.max(0, OPTIONS.indexOf(value)))

/** Arrow keys (along `axis`), Home and End move focus between the radios of a group; applying stays on Enter and Space. */
function moveFocus(event: KeyboardEvent<HTMLElement>, axis: 'x' | 'y') {
  const keys = axis === 'x' ? { prev: 'ArrowLeft', next: 'ArrowRight' } : { prev: 'ArrowUp', next: 'ArrowDown' }
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role=radio]')]
  const at = radios.indexOf(document.activeElement as HTMLElement)
  let to: number
  if (event.key === keys.prev) to = Math.max(0, at - 1)
  else if (event.key === keys.next) to = Math.min(radios.length - 1, at + 1)
  else if (event.key === 'Home') to = 0
  else if (event.key === 'End') to = radios.length - 1
  else return
  event.preventDefault()
  event.stopPropagation() // the menu around it moves between its own rows with the same keys
  radios[to]?.focus()
}

function Dot({ color, checked }: { color: FolderColor | null; checked: boolean }) {
  return (
    <span className={color ? `sw ${color}` : 'sw none'} style={swatchStyle(color)} aria-hidden="true">
      {checked ? (
        <Icon name="check" size={14} />
      ) : (
        color === null && (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M5 19L19 5" />
          </svg>
        )
      )}
    </span>
  )
}

/** The "Folder Color" row of the item menu: title and colour name over eight swatches. The name follows hover and focus. */
export function ColorRow({ initial, disabled, apply }: { initial: PickerValue; disabled: boolean; apply: ApplyColor }) {
  const { t } = useI18n()
  const [value, pick] = useColorValue(initial, apply)
  const [hint, setHint] = useState<FolderColor | null | undefined>(undefined)
  const labelId = useId()
  const shown = hint === undefined ? value : hint
  const stop = tabbable(value)
  return (
    <div className="fc-row">
      <div className="fc-head">
        <span id={labelId}>{t('fc.title')}</span>
        <b>{shown === 'mixed' ? '' : t(COLOR_NAME_KEY[shown ?? 'none'])}</b>
      </div>
      <div className="fc-swatches" role="radiogroup" aria-labelledby={labelId} onKeyDown={(event) => moveFocus(event, 'x')}>
        {OPTIONS.map((color, index) => {
          const name = t(COLOR_NAME_KEY[color ?? 'none'])
          return (
            <button
              key={color ?? 'none'}
              type="button"
              role="radio"
              className="swb"
              aria-checked={value === color}
              aria-disabled={disabled || undefined}
              aria-label={name}
              title={name}
              tabIndex={index === stop ? 0 : -1}
              onClick={() => !disabled && pick(color)}
              onMouseEnter={() => setHint(color)}
              onMouseLeave={() => setHint(undefined)}
              onFocus={() => setHint(color)}
              onBlur={() => setHint(undefined)}
            >
              <Dot color={color} checked={value === color} />
            </button>
          )
        })}
      </div>
      {disabled && (
        <p className="fc-note" role="status">
          {t('fc.offline')}
        </p>
      )}
    </div>
  )
}

/** Phone bottom sheet: the same eight options as full-width rows; tapping applies and keeps the sheet open. */
export function ColorSheet({ name, initial, disabled, apply, onClose }: { name: string | null; initial: PickerValue; disabled: boolean; apply: ApplyColor; onClose: () => void }) {
  const { t } = useI18n()
  const [value, pick] = useColorValue(initial, apply)
  const stop = tabbable(value)
  return (
    <Dialog title={t('fc.title')} onClose={onClose} sheet>
      {name !== null && (
        <p className="fc-sheet-name">
          <FolderIcon color={value === 'mixed' ? null : value} size={26} />
          <span>{name}</span>
        </p>
      )}
      <div className="fc-options" role="radiogroup" aria-label={t('fc.title')} onKeyDown={(event) => moveFocus(event, 'y')}>
        {OPTIONS.map((color, index) => (
          <button
            key={color ?? 'none'}
            type="button"
            role="radio"
            className="fc-opt"
            aria-checked={value === color}
            aria-disabled={disabled || undefined}
            tabIndex={index === stop ? 0 : -1}
            onClick={() => !disabled && pick(color)}
          >
            <Dot color={color} checked={false} />
            <span>{t(COLOR_NAME_KEY[color ?? 'none'])}</span>
            {value === color && <Icon name="check" size={20} />}
          </button>
        ))}
      </div>
      {disabled && (
        <p className="fc-note" role="status">
          {t('fc.offline')}
        </p>
      )}
      <button type="button" className="btn primary block" onClick={onClose}>
        {t('fc.done')}
      </button>
    </Dialog>
  )
}
