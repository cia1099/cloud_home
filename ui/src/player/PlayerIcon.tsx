/** Player glyphs from design/mockups/media/assets/common.js: 24 px grid, 1.75 stroke (play and pause are filled). */
const LINE = {
  skipn: <path d="M6 6l9 6-9 6zM18 6v12" />,
  skipp: <path d="M18 6l-9 6 9 6zM6 6v12" />,
  vol: <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.5 7.5 0 0 1 0 10.4" />,
  vol0: <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4zM16 9.5l5 5M21 9.5l-5 5" />,
  cc: <path d="M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM10.2 10.3a2.2 2.2 0 1 0 0 3.4M17 10.3a2.2 2.2 0 1 0 0 3.4" />,
  pip: <path d="M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM13.4 11h3.7a1.4 1.4 0 0 1 1.4 1.4v2.2a1.4 1.4 0 0 1-1.4 1.4h-3.7a1.4 1.4 0 0 1-1.4-1.4v-2.2a1.4 1.4 0 0 1 1.4-1.4z" />,
  full: <path d="M4 9.5V4h5.5M20 9.5V4h-5.5M4 14.5V20h5.5M20 14.5V20h-5.5" />,
  fullx: <path d="M9.5 4v5.5H4M14.5 4v5.5H20M9.5 20v-5.5H4M14.5 20v-5.5H20" />,
  kbd: <path d="M5.5 6h13a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" />,
  filmx: <path d="M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5zM7.5 5v14M16.5 5v14M3 10h4.5M3 14h4.5M16.5 10H21M16.5 14H21M2 21L22 3" />,
  replay: <path d="M19.5 11a7.5 7.5 0 1 0-2.2 5.5M19.5 5v6h-6" />,
  speed: <path d="M4.5 17a8.5 8.5 0 1 1 15 0M12 15.5l4-5" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3} />,
} as const

const TEN = (forward: boolean) => (
  <>
    <path d={forward ? 'M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5' : 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5'} />
    <text x="12" y="15.4" textAnchor="middle" fontSize="8.2" fontWeight="700" fill="currentColor" stroke="none" fontFamily="-apple-system,system-ui,sans-serif">
      10
    </text>
  </>
)

export type PlayerIconName = keyof typeof LINE | 'play' | 'pause' | 'back10' | 'fwd10'

export function PlayerIcon({ name, size = 24 }: { name: PlayerIconName; size?: number }) {
  const filled = name === 'play' || name === 'pause'
  return (
    <svg
      className="ic"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === 'play' ? (
        <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" />
      ) : name === 'pause' ? (
        <>
          <rect x="6.5" y="5" width="4" height="14" rx="1.3" />
          <rect x="13.5" y="5" width="4" height="14" rx="1.3" />
        </>
      ) : name === 'back10' || name === 'fwd10' ? (
        TEN(name === 'fwd10')
      ) : (
        LINE[name]
      )}
    </svg>
  )
}
