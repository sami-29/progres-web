// Runs the request measurement outside the normal suites: `pnpm test` must not depend on the
// numbers, but the script must run through the project's own TypeScript/Vite resolution.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('../..', import.meta.url))

export default defineConfig({
  root,
  test: {
    name: 'benchmarks',
    include: ['scripts/benchmarks/*.test.ts'],
    environment: 'node',
  },
})
