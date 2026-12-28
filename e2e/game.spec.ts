import { expect, test, type Page } from '@playwright/test'
import { solutionCells } from '../src/core/puzzle'
import type { SavedGame } from '../src/core/session'

const saved = (page: Page): Promise<SavedGame> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('shatterframe.game')!))

async function begin(page: Page, level = 'Easy') {
  await page.goto('/')
  await page.getByText(level, { exact: true }).click()
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
}

/** Screen position of a cell, from the same fit rule the board uses. */
async function cellPoint(page: Page, game: SavedGame, cell: number) {
  const box = (await page.locator('#board').boundingBox())!
  const { cols, rows } = game.puzzle
  const size = Math.min((box.width - 16) / cols, (box.height - 16) / rows)
  return {
    x: box.x + (box.width - size * cols) / 2 + ((cell % cols) + 0.5) * size,
    y: box.y + (box.height - size * rows) / 2 + (Math.floor(cell / cols) + 0.5) * size,
  }
}

async function dragPiece(page: Page, game: SavedGame, piece: number, cell: number) {
  const tile = page.locator(`[data-piece="${piece}"]`)
  await tile.scrollIntoViewIfNeeded()
  const b = (await tile.boundingBox())!
  const to = await cellPoint(page, game, cell)
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

async function solve(page: Page) {
  const game = await saved(page)
  for (const [piece, cell] of solutionCells(game.puzzle).entries()) {
    if (piece % 2) await dragPiece(page, game, piece, cell)
    else {
      await page.locator(`[data-piece="${piece}"]`).click()
      const to = await cellPoint(page, game, cell)
      await page.mouse.click(to.x, to.y)
    }
  }
}
const submit = async (page: Page) => {
  await page.getByRole('button', { name: 'Submit' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click()
}

test('solve by dragging and tapping, submit, see 100%', async ({ page }) => {
  await begin(page)
  await solve(page)
  await expect(page.getByText('24 of 24 placed')).toBeVisible()
  await page.screenshot({ path: 'test-results/solved.png' })
  await submit(page)
  await expect(page.getByRole('heading', { name: 'Puzzle solved' })).toBeVisible()
  await expect(page.locator('.hero')).toContainText('100%')
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  const state = await page.evaluate(() => [localStorage.getItem('shatterframe.game'), JSON.parse(localStorage.getItem('shatterframe.pending')!).length])
  expect(state).toEqual([null, 1])
  await page.reload()
  await expect(page.locator('.hero')).toContainText('100%')
})

test('reload restores the same board, time and pieces', async ({ page }) => {
  await begin(page, 'Hard')
  const game = await saved(page)
  await dragPiece(page, game, 3, 10)
  await dragPiece(page, game, 4, 11)
  await page.waitForTimeout(1200)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible()
  await page.getByRole('button', { name: 'Resume' }).click()
  await expect(page.getByText('2 of 96 placed')).toBeVisible()
  const after = await saved(page)
  expect(after.puzzle).toEqual(game.puzzle)
  expect([after.board[10], after.board[11]]).toEqual([3, 4])
  expect(after.ms).toBeGreaterThan(1000)
})

test('every new game is cut differently', async ({ page }) => {
  await begin(page)
  const first = await saved(page)
  await page.getByRole('button', { name: 'Save and exit' }).click()
  await page.getByRole('button', { name: 'Start puzzle' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start new' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  expect((await saved(page)).puzzle.seed).not.toBe(first.puzzle.seed)
})

test('a peek lasts 10 s, stops the clock and hides the puzzle', async ({ page }) => {
  await begin(page)
  await page.waitForTimeout(500)
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Peek (3 left)' }).click()
  await expect(page.getByAltText('The original photo')).toBeVisible()
  await expect(page.locator('#board')).toBeHidden()
  await expect(page.locator('.tile').first()).toBeHidden()
  await page.screenshot({ path: 'test-results/peek.png' })
  const { ms } = await saved(page)
  await expect(page.locator('#board')).toBeVisible({ timeout: 12_000 })
  expect(Date.now() - t0).toBeGreaterThan(9500)
  await page.getByRole('button', { name: 'Pause' }).click()
  expect((await saved(page)).ms - ms).toBeLessThan(1500)
})

test('a 4th peek is refused, and reloading does not refund one', async ({ page }) => {
  await begin(page)
  for (const left of [3, 2]) {
    await page.getByRole('button', { name: `Peek (${left} left)` }).click()
    await page.getByRole('button', { name: 'Back to puzzle' }).click()
  }
  await page.getByRole('button', { name: 'Peek (1 left)' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Resume|^Start$/ }).click()
  await expect(page.getByRole('button', { name: 'Peek (0 left)' })).toBeDisabled()
})

test('playable by keyboard, with swap, return and undo', async ({ page }) => {
  await begin(page)
  await page.locator('[data-piece="5"]').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await saved(page)).board[1]).toBe(5)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await saved(page)).board[1]).toBe(-1)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await saved(page)).board[1]).toBe(5)
})

test('expert on a phone: fits, tap to place', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  await page.goto('/')
  await page.screenshot({ path: 'test-results/phone-home.png' })
  await begin(page, 'Expert')
  const game = await saved(page)
  await page.locator('[data-piece="0"]').tap()
  const to = await cellPoint(page, game, 40)
  await page.touchscreen.tap(to.x, to.y)
  await expect(page.getByText('1 of 216 placed')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({ path: 'test-results/phone-game.png' })
  await context.close()
})

test('screens for review', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Start puzzle' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'test-results/home.png', fullPage: true })
  await begin(page, 'Hard')
  const game = await saved(page)
  for (const [i, cell] of [0, 1, 2, 13, 14, 30, 31].entries()) await dragPiece(page, game, solutionCells(game.puzzle).indexOf(cell), i === 6 ? 50 : cell)
  await page.screenshot({ path: 'test-results/game.png' })
})
