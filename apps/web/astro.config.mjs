import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import cloudflare from '@astrojs/cloudflare'
import node from '@astrojs/node'
import preact from '@astrojs/preact'
import { defineConfig } from 'astro/config'
import { collectPrecache, serviceWorkerSource } from './src/service-worker/generate-service-worker'

/**
 * Writes `/sw.js` from the finished static build (spec #25). Keeping it an integration hook means
 * there is no postbuild script to forget: `astro build` always emits a worker whose precache list
 * is the build's own shells and hashed assets.
 */
const listFiles = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name)
      return entry.isDirectory() ? listFiles(path) : [path]
    }),
  )
  return nested.flat()
}

const serviceWorker = () => ({
  name: 'progres-service-worker',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const root = fileURLToPath(dir)
      const entries = await Promise.all(
        (await listFiles(root)).map(async (path) => ({
          path: relative(root, path).split(sep).join('/'),
          content: await readFile(path),
        })),
      )
      const { version, precache } = collectPrecache(entries)
      await writeFile(join(root, 'sw.js'), serviceWorkerSource({ version, precache }))
      logger.info(`service worker: precached ${precache.length} entries (cache ${version})`)
    },
  },
})

// Two build targets, selected by `PROGRES_ADAPTER`:
// - unset (the default): the Cloudflare adapter emits the deployable worker, so
//   `pnpm --filter @progres/web deploy` keeps working unchanged.
// - `PROGRES_ADAPTER=node`: a standalone Node server for a machine on the owner's own
//   connection (`node dist/server/entry.mjs`), behind a tunnel.
const nodeBuild = process.env.PROGRES_ADAPTER === 'node'
const adapter = nodeBuild
  ? node({ mode: 'standalone' })
  : cloudflare({ prerenderEnvironment: 'node', imageService: 'compile' })

// Static build: one prerendered shell per locale. Only the /api/* proxy runs on
// demand (ADR 0001, ADR 0002): either adapter keeps every page without `prerender = false`
// a plain static shell.
export default defineConfig({
  integrations: [preact(), serviceWorker()],
  // `compile` keeps image optimisation in the build: the worker never transforms an image, so
  // the deploy does not need the Images binding the adapter otherwise declares.
  adapter,
  output: 'static',
  // The Node build has no Workers runtime to resolve `cloudflare:workers`, so leave the mount's
  // guarded dynamic import external: it rejects at request time and the mount falls back to
  // `process.env`. The Cloudflare build keeps the adapter's own resolution.
  ...(nodeBuild
    ? {
        // `scripts/deploy-web.sh` builds each release into its own directory: Astro empties the
        // default `dist/` at the start of a build, which would take down the build being served.
        ...(process.env.PROGRES_OUT_DIR ? { outDir: process.env.PROGRES_OUT_DIR } : {}),
        vite: { build: { rollupOptions: { external: ['cloudflare:workers'] } } },
        // The proxy is the one origin gate for /api/*: it accepts the production origin,
        // PROGRES_WEB_ORIGIN and the opt-in dev origins, for reads and writes alike. Astro's own
        // same-origin check would reject a configured origin whenever Host differs (a local smoke
        // test, or a tunnel that rewrites Host), so the Node target lets the proxy decide.
        security: { checkOrigin: false },
      }
    : {}),
  redirects: {
    '/': '/fr/',
  },
})
