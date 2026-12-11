import { ALLOWED_ROUTES, type AllowedRoute } from './generated/allowlist'

/**
 * The proxy's only gate: a concrete request must match a generated method-and-path pair,
 * otherwise the caller answers 404 and never reaches MESRS.
 */
export function matchAllowedRoute(method: string, path: string): AllowedRoute | null {
  const normalisedMethod = method.toUpperCase()
  return (
    ALLOWED_ROUTES.find(
      (route) => route.method === normalisedMethod && route.pattern.test(path),
    ) ?? null
  )
}
