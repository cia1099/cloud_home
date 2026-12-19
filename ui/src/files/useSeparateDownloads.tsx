import { useCallback, useState } from 'react'
import { downloadSeparately, type SeparateFile } from '../api/download'
import { SeparatePanel } from './SeparatePanel'

/**
 * Several files, one download each. The page cannot tell whether the browser let a download through, so the files are
 * listed once they were started, each with a button that starts it again from a tap (a tap is always allowed).
 */
export function useSeparateDownloads(started?: (file: SeparateFile) => void) {
  const [files, setFiles] = useState<readonly SeparateFile[] | null>(null)
  const start = useCallback(
    (list: readonly SeparateFile[]) => {
      setFiles(list)
      void downloadSeparately(list, started)
    },
    [started],
  )
  const panel = files && <SeparatePanel files={files} onClose={() => setFiles(null)} />
  return { start, panel }
}
