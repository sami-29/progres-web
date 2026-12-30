import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { defineConfig } from 'vitest/config'

const mobileRequire = createRequire(
  realpathSync(new URL('./apps/mobile/node_modules/expo/package.json', import.meta.url)),
)
const reactDir = dirname(mobileRequire.resolve('react/package.json'))
const reactDomDir = dirname(mobileRequire.resolve('react-dom/package.json'))

// Several tests cold-import real configs (Astro, Expo's Metro) that take seconds on a busy
// machine; at vitest's 5 s default they failed whenever several agents ran the suite at once.
const TEST_TIMEOUT_MS = 30_000

export default defineConfig({
  test: {
    projects: [
      {
        // Preact islands are `.tsx`; their tests render with the same automatic runtime.
        esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
        test: {
          name: 'workspace',
          include: ['packages/*/src/**/*.test.{ts,tsx}', 'apps/web/src/**/*.test.{ts,tsx}'],
          testTimeout: TEST_TIMEOUT_MS,
          // A stub never outlives its test, so a test that stubbed an env var or a global and did not
          // undo it cannot break whichever test runs next in a shuffled order.
          unstubEnvs: true,
          unstubGlobals: true,
        },
      },
      {
        // Mobile screens are React Native `.tsx`; their tests render with React's runtime.
        esbuild: { jsx: 'automatic', jsxImportSource: 'react' },
        resolve: {
          alias: { react: reactDir, 'react-dom': reactDomDir },
          dedupe: ['react', 'react-dom'],
        },
        test: {
          name: 'mobile',
          include: ['apps/mobile/src/**/*.test.{ts,tsx}'],
          setupFiles: ['apps/mobile/src/test/setup.ts'],
          testTimeout: TEST_TIMEOUT_MS,
          unstubEnvs: true,
          unstubGlobals: true,
        },
      },
    ],
  },
})
