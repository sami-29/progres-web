import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The real adapters are heavy to load; the point here is which one the config picks and with
// which options. The builds themselves exercise the real modules.
const mocks = vi.hoisted(() => ({
  cloudflare: vi.fn(() => ({ name: '@astrojs/cloudflare' })),
  node: vi.fn(() => ({ name: '@astrojs/node' })),
}))

vi.mock('@astrojs/cloudflare', () => ({ default: mocks.cloudflare }))
vi.mock('@astrojs/node', () => ({ default: mocks.node }))

/**
 * Loads the real config under a given `PROGRES_ADAPTER` value. Reset first, because the config
 * reads the variable once at module load, exactly as `astro build` does.
 */
const loadConfig = async (selector: string | undefined) => {
  vi.resetModules()
  vi.stubEnv('PROGRES_ADAPTER', selector ?? '')
  const config = await import('../../astro.config.mjs')
  return config.default
}

beforeEach(() => {
  mocks.cloudflare.mockClear()
  mocks.node.mockClear()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the web build target', () => {
  it('keeps Cloudflare as the default, with the deploy options unchanged', async () => {
    const config = await loadConfig(undefined)

    expect(config.adapter?.name).toBe('@astrojs/cloudflare')
    expect(mocks.cloudflare).toHaveBeenCalledWith({
      prerenderEnvironment: 'node',
      imageService: 'compile',
    })
    expect(mocks.node).not.toHaveBeenCalled()
    // Nothing in the Cloudflare build changes: Astro keeps its own origin check and resolution.
    expect(config.security).toBeUndefined()
    expect(config.vite?.build?.rollupOptions?.external).toBeUndefined()
  })

  it('selects the standalone Node adapter only for PROGRES_ADAPTER=node', async () => {
    const config = await loadConfig('node')

    expect(config.adapter?.name).toBe('@astrojs/node')
    expect(mocks.node).toHaveBeenCalledWith({ mode: 'standalone' })
    expect(mocks.cloudflare).not.toHaveBeenCalled()
    // The proxy owns the origin gate, and the Workers-only import is externalized.
    expect(config.security).toEqual({ checkOrigin: false })
    expect(config.vite?.build?.rollupOptions?.external).toEqual(['cloudflare:workers'])
  })
})
