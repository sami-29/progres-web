/**
 * The `cloudflare:workers` module the adapter tells us to import (`@astrojs/cloudflare` ships no
 * types for it, and Astro 6 removed `Astro.locals.runtime.env`). `wrangler types` would generate
 * this file once a committed wrangler config names the bindings; until then only the variable the
 * proxy reads is declared, so nothing can lean on a binding that is not in the config.
 */
declare module 'cloudflare:workers' {
  /** The Worker's variables, secrets and bindings, as resolved for the running deployment. */
  export const env: Readonly<Record<string, unknown>>
}
