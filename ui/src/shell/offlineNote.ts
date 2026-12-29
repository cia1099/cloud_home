import { createContext, useContext, useEffect } from 'react'

/** Lets a screen say in the shell's offline strip what being offline means for it, so there is only one strip. */
export const OfflineNoteContext = createContext<(note: string | null) => void>(() => undefined)

export function useOfflineNote(note: string) {
  const set = useContext(OfflineNoteContext)
  useEffect(() => {
    set(note)
    return () => set(null)
  }, [set, note])
}
