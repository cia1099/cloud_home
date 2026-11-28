import { useEffect, useRef } from 'react'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { MessageKey } from '../i18n/messages/en'

const GROUPS: { title: MessageKey; rows: [MessageKey, string[]][] }[] = [
  {
    title: 'sc.playback',
    rows: [
      ['sc.play_pause', ['Space', 'K']],
      ['sc.speed_down', ['<']],
      ['sc.speed_up', ['>']],
      ['sc.subs', ['C']],
    ],
  },
  {
    title: 'sc.seek',
    rows: [
      ['sc.back10', ['J']],
      ['sc.fwd10', ['L']],
      ['sc.back5', ['←']],
      ['sc.fwd5', ['→']],
      ['sc.jump', ['0–9']],
      ['sc.start_end', ['Home', 'End']],
    ],
  },
  {
    title: 'sc.volume',
    rows: [
      ['sc.vol_up', ['↑']],
      ['sc.vol_down', ['↓']],
      ['sc.mute', ['M']],
    ],
  },
  {
    title: 'sc.view',
    rows: [
      ['sc.fullscreen', ['F']],
      ['sc.pip', ['P']],
      ['sc.show', ['?']],
      ['sc.close', ['Esc']],
    ],
  },
  {
    title: 'sc.files',
    rows: [
      ['sc.next', ['N']],
      ['sc.prev', ['B']],
    ],
  },
]

/** The keyboard shortcut list (design/player-spec.md section 4): a modal dialog inside the player. */
export function Shortcuts({ onClose }: { onClose: () => void }) {
  const { t } = useI18n()
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus(), [])
  return (
    <div className="pl-dlg" onClick={onClose}>
      <div className="pl-sheet" role="dialog" aria-modal="true" aria-labelledby="pl-sc-title" onClick={(event) => event.stopPropagation()}>
        <div className="hd">
          <h2 id="pl-sc-title">{t('pl.shortcuts')}</h2>
          <button ref={close} type="button" className="ibtn" aria-label={t('preview.close')} onClick={onClose}>
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="grp">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <h3>{t(group.title)}</h3>
              {group.rows.map(([label, keys]) => (
                <div className="kr" key={label}>
                  <span>{t(label)}</span>
                  <span>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
