import type { APIContext, APIRoute } from 'astro'
import { handleApiRequest, type ApiRequestContext, type ProxyEnv } from './proxy'

/** The proxy handler seam, so the mount can be tested without a real MESRS request. */
export type ApiHandler = (
  request: Request,
  env?: ProxyEnv,
  context?: ApiRequestContext,
) => Promise<Response>

/** Where the mount reads the deployment's variables from. Awaited, so loading it stays lazy. */
export type ApiEnvReader = () => Promise<ProxyEnv>

/**
 * Only the variables the proxy actually reads are carried across. The rest of the platform
 * environment holds bindings and secrets (the session KV namespace, the images binding) that the
 * proxy has no business holding, so the mount narrows rather than forwards it.
 */
export const proxyEnvFrom = (runtimeEnv: Readonly<Record<string, unknown>> | undefined): ProxyEnv => {
  const devOrigins = runtimeEnv?.PROGRES_DEV_ORIGINS
  const webOrigin = runtimeEnv?.PROGRES_WEB_ORIGIN
  return {
    ...(typeof devOrigins === 'string' ? { PROGRES_DEV_ORIGINS: devOrigins } : {}),
    ...(typeof webOrigin === 'string' ? { PROGRES_WEB_ORIGIN: webOrigin } : {}),
  }
}

type HostProcess = { readonly env?: Readonly<Record<string, string | undefined>> }

/** The Node process object, typed structurally so this module stays free of Node imports. */
const hostEnvironment = (): Readonly<Record<string, string | undefined>> | undefined =>
  (globalThis as { process?: HostProcess }).process?.env

/**
 * The Node adapter has no `cloudflare:workers` module, so it reads the same two variables from
 * `process.env`. Only those two are copied across: the rest of the process environment (PATH,
 * tokens, every host secret) must never reach the proxy just because the adapter changed.
 */
export const proxyEnvFromProcess = (
  environment: Readonly<Record<string, string | undefined>> | undefined = hostEnvironment(),
): ProxyEnv => proxyEnvFrom(environment)

/**
 * Astro 6 removed `Astro.locals.runtime.env` and points at `cloudflare:workers` instead, which is
 * where the adapter's dev server and the emitted worker both keep the deployment's variables
 * (`apps/web/.dev.vars` locally, the Worker's vars and secrets in production).
 *
 * The import is dynamic and guarded: the same module is loaded by Vitest and the Node adapter
 * under plain Node, where that specifier does not resolve. The Node fallback keeps the same narrow
 * rule, so a runtime without variables still yields `{}` and only the production origin is
 * accepted.
 */
const platformEnv: ApiEnvReader = async () => {
  try {
    const { env } = await import('cloudflare:workers')
    return proxyEnvFrom(env)
  } catch {
    return proxyEnvFromProcess()
  }
}

/**
 * Astro's `clientAddress` getter throws when the adapter exposes no client address (the Node
 * standalone server without a trusted forwarded address, or a test context). The proxy treats the
 * address as optional, so the mount passes `undefined` and keeps one local rate-limit bucket
 * instead of turning every request into a 500.
 */
const clientAddressOf = (context: APIContext): string | undefined => {
  try {
    return context.clientAddress
  } catch {
    return undefined
  }
}

const LOOPBACK = /^(127(\.\d{1,3}){3}|::1|::ffff:127(\.\d{1,3}){3})$/i
/** An IPv4 or IPv6 literal and nothing else: the header is only read, never trusted blindly. */
const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-f:.]{2,45})$/i

/**
 * Behind the Cloudflare Tunnel every request reaches the Node server from loopback, so the socket
 * peer says nothing about the student. Cloudflare overwrites `CF-Connecting-IP`, so when (and only
 * when) the peer is loopback that header is the client. A Worker never sees a loopback peer, and
 * `X-Forwarded-For` is never read: Cloudflare appends to it and the client controls its start.
 * The Node server listens on 127.0.0.1 only, so only the tunnel can set the header.
 */
export const forwardedClientAddress = (
  peer: string | undefined,
  header: string | null,
): string | undefined => {
  if (peer === undefined || !LOOPBACK.test(peer)) return peer
  const candidate = header?.trim()
  return candidate !== undefined && IP_LITERAL.test(candidate) ? candidate : peer
}

/**
 * The one deployment entry: an Astro route, rendered on demand, that delegates every `/api/*`
 * request to the framework-free proxy. Astro's `clientAddress` is the platform's trusted value,
 * except behind the tunnel on Node (see `forwardedClientAddress`); the proxy itself never reads a
 * request header to decide who a client is.
 */
export function createApiRoute(
  handler: ApiHandler = handleApiRequest,
  readEnv: ApiEnvReader = platformEnv,
): APIRoute {
  return async (context: APIContext): Promise<Response> =>
    handler(context.request, await readEnv(), {
      clientAddress: forwardedClientAddress(
        clientAddressOf(context),
        context.request.headers.get('cf-connecting-ip'),
      ),
    })
}
