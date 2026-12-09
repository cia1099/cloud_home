import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { rememberAppearance, resolveTheme, storedAppearance, type Appearance } from './theme'
import { ThemeContext } from './useTheme'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(storedAppearance)

  // Automatic follows the system live while the page is open.
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => setSystemDark(query.matches)
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [])
  const resolved = resolveTheme(appearance, systemDark)
  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  const setAppearance = useCallback((next: Appearance) => {
    rememberAppearance(next)
    setAppearanceState(next)
  }, [])

  const value = useMemo(() => ({ appearance, resolved, setAppearance }), [appearance, resolved, setAppearance])
  return <ThemeContext value={value}>{children}</ThemeContext>
}
