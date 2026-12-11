import { useEffect, useRef } from 'preact/hooks'

/**
 * The query layer's refetch policy, by hand, for as long as no screen starts it: the connection
 * coming back and the window regaining focus re-read, and a screen resolves Cached while offline
 * from the same `online` flag. `online` is the boot module's (it follows the browser's events),
 * so a screen keeps no connection listeners of its own.
 */
export function useRefetchPolicy(online: boolean, reload: () => void): void {
  const latest = useRef({ online, reload })
  latest.current = { online, reload }
  const wasOnline = useRef(online)

  useEffect(() => {
    if (online && !wasOnline.current) latest.current.reload()
    wasOnline.current = online
  }, [online])

  useEffect(() => {
    const refocus = (): void => {
      if (latest.current.online) latest.current.reload()
    }
    window.addEventListener('focus', refocus)
    return () => window.removeEventListener('focus', refocus)
  }, [])
}
