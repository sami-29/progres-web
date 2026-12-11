/**
 * One run at a time. `signIn` is called from an effect that can fire twice for one sign-in, and
 * two overlapping cache restarts would leave a persister the app can no longer reach — which
 * defeats `wipe()`'s stop-then-clear order. Overlapping callers share the one run's result.
 */
export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null

  return () => {
    if (inFlight !== null) return inFlight
    const current = (async () => run())()
    inFlight = current
    const settled = (): void => {
      if (inFlight === current) inFlight = null
    }
    // Both branches settle the guard; neither rethrows, so nothing is left unhandled.
    void current.then(settled, settled)
    return current
  }
}
