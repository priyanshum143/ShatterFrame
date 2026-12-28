import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The browser tests run beside `npm run dev`, so they must not share its cache.
  cacheDir: process.env.E2E ? 'node_modules/.vite-e2e' : undefined,
  test: { include: ['tests/**/*.test.ts'] },
})
