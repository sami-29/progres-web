import { useEffect, useState } from 'react'

/** Re-renders the calling screen every `interval` ms, or never when it is null. */
export function useScheduleTick(interval: number | null) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (interval === null) return
    const timer = setInterval(() => setTick((tick) => tick + 1), interval)
    return () => clearInterval(timer)
  }, [interval])
}
