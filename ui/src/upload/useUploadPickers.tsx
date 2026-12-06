import { useRef, type ChangeEvent, type ReactNode } from 'react'
import { fromInput } from './collect'
import type { Picked } from './model'

/** The hidden file and folder pickers behind every Upload entry (toolbar menu, area menu). Render `inputs` once. */
export function useUploadPickers(onPick: (picked: Picked[]) => void): { inputs: ReactNode; pickFiles: () => void; pickFolder: () => void } {
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    onPick(fromInput(event.target.files))
    event.target.value = '' // lets the same selection be chosen again
  }
  return {
    inputs: (
      <>
        <input ref={files} type="file" multiple hidden tabIndex={-1} onChange={picked} />
        <input ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', '') }} type="file" hidden tabIndex={-1} onChange={picked} />
      </>
    ),
    pickFiles: () => files.current?.click(),
    pickFolder: () => folder.current?.click(),
  }
}
