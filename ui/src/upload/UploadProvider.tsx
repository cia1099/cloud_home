import { useEffect, useState, type ReactNode } from 'react'
import { accountLost, onAccountChanged } from '../api/client'
import { useOnline } from '../shell/useOnline'
import { boxBackend } from './backend'
import { UploadStore } from './store'
import { UploadContext } from './useUpload'

/** Owns the upload queue for the whole signed-in app, so uploads keep going while the user browses. */
export function UploadProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new UploadStore(boxBackend))
  const online = useOnline()

  useEffect(() => store.setOnline(online), [store, online])

  useEffect(() => {
    // Closing the tab would drop the transfers that are still running.
    const warn = (event: BeforeUnloadEvent) => {
      // A tab whose account is gone reloads: nothing is left to wait for.
      if (store.getSnapshot().active && !accountLost()) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    // Another account signed in: every upload and import stops here and now.
    const unsubscribe = onAccountChanged(() => store.dispose())
    return () => {
      unsubscribe()
      window.removeEventListener('beforeunload', warn)
      store.dispose()
    }
  }, [store])

  return <UploadContext value={store}>{children}</UploadContext>
}
