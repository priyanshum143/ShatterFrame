import { expect, test, type Page } from '@playwright/test'

const USER = { id: '00000000-0000-4000-8000-00000000000a', aud: 'authenticated', email: 'player@example.com', app_metadata: {}, user_metadata: { full_name: 'Test Player' }, created_at: '2026-01-01T00:00:00Z' }
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const past = (id: string, pieces: number, correct: number, time_ms: number) => ({
  id, image_id: 'venice-canal', pieces, correct, joins: 0, time_ms, peeks_used: 1, finished_at: '2026-12-01T10:00:00+00:00',
})

/** Stands in for Supabase and Google. Rows are unique by id, as in the real table. */
async function fakeBackend(page: Page) {
  const rows = new Map([past('p1', 24, 24, 1), past('p2', 24, 12, 90_000), past('p3', 216, 216, 900_000)].map((r) => [r.id, r]))
  const state = { rows, failInserts: false, inserts: 0 }
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  await page.route('http://supabase.test/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (url.pathname === '/auth/v1/authorize') {
      expect(url.searchParams.get('provider')).toBe('google')
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(url.searchParams.get('redirect_to') + '?code=abc')})</script>` })
    }
    if (url.pathname === '/auth/v1/token') {
      const exp = Math.floor(Date.now() / 1000) + 3600
      const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated' })}.c2ln`
      return route.fulfill({ headers: cors, json: { access_token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: USER } })
    }
    if (url.pathname === '/rest/v1/results' && req.method() === 'POST') {
      state.inserts++
      if (state.failInserts) return route.fulfill({ status: 503, headers: cors, json: { message: 'down' } })
      expect(req.headers()['prefer']).toContain('resolution=ignore-duplicates')
      for (const r of req.postDataJSON()) if (!rows.has(r.id)) rows.set(r.id, r)
      return route.fulfill({ status: 201, headers: cors })
    }
    if (url.pathname === '/rest/v1/results') return route.fulfill({ headers: cors, json: [...rows.values()] })
    return route.fulfill({ status: 204, headers: cors })
  })
  return state
}
async function finishEmptyGame(page: Page) {
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Submit' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
}
const pending = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('shatterframe.pending') ?? '[]').length)

test('a guest result survives sign-in, is saved once and is ranked', async ({ page }) => {
  const backend = await fakeBackend(page)
  await page.goto('/')
  await finishEmptyGame(page)
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  await expect(page.locator('.rank').first()).toContainText('#3 of 3 on Easy')
  await expect(page.locator('.rank').last()).toContainText('#4 of 4 overall')
  await page.screenshot({ path: 'test-results/results.png', fullPage: true })
  expect(backend.rows.size).toBe(4)
  expect(await pending(page)).toBe(0)
  await page.reload()
  await expect(page.locator('.rank').first()).toContainText('#3 of 3')
  expect(backend.rows.size).toBe(4)
  await page.getByRole('button', { name: 'New puzzle' }).click()
  await page.getByRole('button', { name: 'My leaderboard' }).click()
  await expect(page.getByRole('heading', { name: 'Your best at each difficulty' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})

test('a failed save keeps the result and can be retried', async ({ page }) => {
  const backend = await fakeBackend(page)
  backend.failInserts = true
  await page.goto('/')
  await finishEmptyGame(page)
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 20_000 })
  expect(await pending(page)).toBe(1)
  backend.failInserts = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.rank').first()).toContainText('#3 of 3')
  expect(backend.rows.size).toBe(4)
  expect(await pending(page)).toBe(0)
})
