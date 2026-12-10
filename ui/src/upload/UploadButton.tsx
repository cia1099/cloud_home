import { useCallback, useState } from 'react'
import { Icon } from '../components/Icon'
import { Menu, type MenuAnchor } from '../components/Menu'
import { useBreakpoint } from '../photos/useBreakpoint'
import { useI18n } from '../i18n/useI18n'

/** Toolbar button with the Upload Files / Upload Folder menu; on a phone, where the toolbar has no room for a second button, New Folder joins it. */
export function UploadButton({ disabled, pickFiles, pickFolder, onNewFolder }: { disabled: boolean; pickFiles: () => void; pickFolder: () => void; onNewFolder?: () => void }) {
  const { t } = useI18n()
  const phone = useBreakpoint() === 'phone'
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const close = useCallback(() => setAnchor(null), [])

  return (
    <>
      <button
        type="button"
        className="btn primary"
        disabled={disabled}
        aria-haspopup="menu"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          setAnchor({ x: box.right - 220, y: box.bottom + 6 })
        }}
      >
        <Icon name="upload" size={18} />
        <span className="btn-label">{t('upload.menu')}</span>
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          label={t('upload.menu')}
          onClose={close}
          items={[
            { label: t('upload.files'), icon: 'file', onSelect: pickFiles },
            { label: t('upload.folder'), icon: 'folder', onSelect: pickFolder },
            ...(phone && onNewFolder ? [{ label: t('files.new_folder'), icon: 'folderPlus' as const, separated: true, onSelect: onNewFolder }] : []),
          ]}
        />
      )}
    </>
  )
}
