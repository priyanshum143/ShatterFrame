import { defineConfig } from '@playwright/test'

const PORT = 5179

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    // Uses the installed Chrome. Set PW_CHANNEL=chromium after `npx playwright install` elsewhere.
    channel: process.env.PW_CHANNEL ?? 'chrome',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
    port: PORT,
    // A made-up backend. Tests answer its requests themselves, so no real project is touched.
    // These take priority over .env.local.
    env: { E2E: '1', VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'test-key' },
  },
})
