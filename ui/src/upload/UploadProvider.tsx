import { useEffect, useState, type ReactNode } from 'react'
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
      if (store.getSnapshot().active) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      store.dispose()
    }
  }, [store])

  return <UploadContext value={store}>{children}</UploadContext>
}
