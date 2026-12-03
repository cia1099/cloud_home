import { useId } from 'react'
import type { FolderColor } from './folderColor'

/** The folder glyph (back plate with a tab, gradient front) in one of the palette colours; `null` is the default blue. `size` is the width in px. */
export function FolderIcon({ color, size }: { color: FolderColor | null; size: number }) {
  const gradient = useId()
  const tone = color ?? 'none'
  return (
    <svg className="fi" width={size} height={Math.round(size * 0.82)} viewBox="0 0 64 52" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `var(--fc-${tone}-1)` }} />
          <stop offset="1" style={{ stopColor: `var(--fc-${tone}-2)` }} />
        </linearGradient>
      </defs>
      <path className="back" style={{ fill: `var(--fc-${tone}-2)` }} d="M4 8a5 5 0 0 1 5-5h12.5a5 5 0 0 1 3.8 1.7L29 9h26a5 5 0 0 1 5 5v30a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" opacity=".78" />
      <path
        d="M4 18a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"
        fill={`url(#${gradient})`}
        stroke={`var(--fc-${tone}-e)`}
        strokeOpacity={color ? 0.55 : 0}
        strokeWidth="1"
      />
    </svg>
  )
}
