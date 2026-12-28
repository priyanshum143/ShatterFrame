import { expect, test } from '@playwright/test'
import { DIFFICULTIES } from '../src/core/puzzle'
import { PHOTOS } from '../src/images'

// A solved board must be indistinguishable from the photo: right offsets, no seams.
for (const photo of PHOTOS)
  for (const d of DIFFICULTIES)
    test(`${photo.name}, ${d.name}: solved board matches the photo`, async ({ page }) => {
      await page.goto('/')
      const out = await page.evaluate(async ([id, cols, rows]) => {
        const load = (path: string) => import(/* @vite-ignore */ path)
        const { cutPieces, pieceOrigin } = await load('/src/render/cutter.ts')
        const { createPuzzle, solutionCells } = await load('/src/core/puzzle.ts')
        const { loadPhoto } = await load('/src/images.ts')
        const puzzle = createPuzzle(id, { cols, rows })
        const img = await loadPhoto(id)
        const t0 = performance.now()
        const pieces = cutPieces(img, puzzle)
        const ms = performance.now() - t0
        const [W, H] = [1920, 1280]
        const pixels = (paint: (c: CanvasRenderingContext2D) => void) => {
          const c = document.createElement('canvas')
          c.width = W
          c.height = H
          const ctx = c.getContext('2d')!
          ctx.fillStyle = '#f0f'
          ctx.fillRect(0, 0, W, H)
          paint(ctx)
          return ctx.getImageData(0, 0, W, H).data
        }
        const a = pixels((c) => c.drawImage(img, 0, 0, W, H))
        const b = pixels((c) =>
          solutionCells(puzzle).forEach((home: number, i: number) => {
            const { x, y } = pieceOrigin(pieces, cols, home)
            c.drawImage(pieces.bitmaps[i], x, y)
          }))
        let off = 0
        for (let i = 0; i < a.length; i += 4)
          if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) off++
        return { ms, offRatio: off / (a.length / 4), count: pieces.bitmaps.length }
      }, [photo.id, d.cols, d.rows] as const)
      console.log(photo.id, d.name, `${Math.round(out.ms)} ms, ${(out.offRatio * 100).toFixed(4)}% pixels differ`)
      expect(out.count).toBe(d.cols * d.rows)
      expect(out.offRatio).toBeLessThan(0.0005)
    })
