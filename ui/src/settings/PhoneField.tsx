import { useId, useMemo, useRef, useState, type Ref } from 'react'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { byRegion, filterCountries, listCountries, regionName, SUGGESTED, type Country, type NamedCountry } from './countries'

interface Props {
  country: Country
  onCountry: (country: Country) => void
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  invalid: boolean
  /** Id of the element that describes the field (the error line). */
  describedBy?: string
  /** The number input, for a caller that puts the focus on it. */
  inputRef?: Ref<HTMLInputElement>
}

/** A list opened at the foot of a low screen comes into view. */
const reveal = (panel: HTMLDivElement | null) => {
  panel?.scrollIntoView?.({ block: 'nearest' })
}

/** `[CC +n]` button plus the national number; the country list opens inline, so it also works inside a dialog. */
export function PhoneField({ country, onCountry, value, onChange, onBlur, invalid, describedBy, inputRef }: Props) {
  const { t, locale } = useI18n()
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const all = useMemo(() => listCountries(locale), [locale])
  const matches = filterCountries(all, query)
  const suggested = query.trim() ? [] : SUGGESTED[locale].map((region) => ({ ...byRegion(region), name: regionName(locale, region) }))

  const close = () => {
    setOpen(false)
    setQuery('')
    button.current?.focus()
  }
  const choose = (next: NamedCountry) => {
    onCountry({ region: next.region, dial: next.dial })
    close()
  }

  const row = (c: NamedCountry, prefix: string) => (
    <button
      key={prefix + c.region}
      type="button"
      role="option"
      aria-selected={c.region === country.region}
      className={`picker-row${c.region === country.region ? ' on' : ''}`}
      // The second click of a double click on the country button lands on the list that just opened: it chooses nothing.
      onClick={(event) => {
        if (event.detail < 2) choose(c)
      }}
    >
      <span className="grow">{c.name}</span>
      <span className="dim">+{c.dial}</span>
      {c.region === country.region && <Icon name="check" size={18} />}
    </button>
  )

  // Escape closes the country list only, not the dialog around it.
  return (
    <div
      className="field"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
      }}
    >
      <label htmlFor={`${id}-tel`}>{t('auth.phone')}</label>
      <div className="phone-row">
        <button
          ref={button}
          type="button"
          className="cc-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={t('account.country.label', { name: regionName(locale, country.region), dial: country.dial })}
          // Leaving the number field checks it, and the error line moves this button. Were that on the press, the
          // release would miss it: the focus stays put until the click, when the list's search field takes it.
          onMouseDown={(event) => {
            if (document.activeElement?.id === `${id}-tel`) event.preventDefault()
          }}
          onClick={() => setOpen((v) => !v)}
        >
          {country.region} +{country.dial}
          <Icon name="chevD" size={14} />
        </button>
        <input
          ref={inputRef}
          id={`${id}-tel`}
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
      </div>
      {open && (
        <div className="cc-panel" ref={reveal}>
          <input
            className="input"
            type="search"
            // The panel was just opened by the user: moving focus to its search field is the expected behaviour.
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('account.country.search')}
            aria-label={t('account.country.search')}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="picker" role="listbox" aria-label={t('account.country.all')}>
            {suggested.length > 0 && (
              <>
                <h3 className="picker-h">{t('account.country.suggested')}</h3>
                {suggested.map((c) => row(c, 's-'))}
                <h3 className="picker-h">{t('account.country.all')}</h3>
              </>
            )}
            {matches.map((c) => row(c, 'a-'))}
            {matches.length === 0 && <p className="hint pad-s">{t('account.country.none')}</p>}
          </div>
        </div>
      )}
    </div>
  )
}
