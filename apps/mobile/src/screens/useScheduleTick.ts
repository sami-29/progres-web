import { useEffect, useState } from 'react'

/**
 * Re-renders the calling screen each time the clock crosses a multiple of `interval` ms, or never
 * when it is null. Counting from the moment the screen opened would leave "14 min left" standing
 * for up to a minute after it stopped being true. Each tick aims again at the clock, because
 * Android holds timers while the app sleeps.
 */
export function useScheduleTick(interval: number | null) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (interval === null) return
    const untilNext = () => interval - (Date.now() % interval)
    const redraw = () => {
      clearInterval(timer)
      timer = setInterval(redraw, untilNext())
      setTick((tick) => tick + 1)
    }
    let timer = setInterval(redraw, untilNext())
    return () => clearInterval(timer)
  }, [interval])
}
