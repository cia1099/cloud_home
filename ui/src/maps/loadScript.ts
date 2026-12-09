const loading = new Map<string, Promise<void>>()

/** Adds a script once; a failed load can be tried again. Only ever called after the person turned the map on. */
export function loadScript(src: string): Promise<void> {
  const known = loading.get(src)
  if (known) return known
  const promise = new Promise<void>((resolve, reject) => {
    const element = document.createElement('script')
    element.src = src
    element.async = true
    element.onload = () => resolve()
    element.onerror = () => {
      element.remove()
      loading.delete(src)
      reject(new Error('map script failed to load'))
    }
    document.head.append(element)
  })
  loading.set(src, promise)
  return promise
}
