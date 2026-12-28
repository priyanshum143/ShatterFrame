import { generateEdges, MAX_TAB, pieceOutline } from '../core/edges'
import { solutionCells, type Puzzle } from '../core/puzzle'

/** The board is always drawn in this coordinate width; everything else follows from the grid. */
export const BOARD_WIDTH = 1920
/** Pieces overlap by this many pixels, otherwise antialiased edges show as hairlines. */
const BLEED = 1

export interface PieceSet {
  /** Side of one square cell in board pixels. */
  cell: number
  /** Every bitmap extends this far beyond its cell on all sides. */
  pad: number
  /** bitmaps[pieceId]. All the same size, so size reveals nothing. */
  bitmaps: HTMLCanvasElement[]
}

/**
 * Top-left corner of a cell's bitmap in board pixels. Whole pixels only: some grids have fractional
 * cells (1920 / 9), and drawing a bitmap at a fractional position would blur it.
 */
export function pieceOrigin({ cell, pad }: Pick<PieceSet, 'cell' | 'pad'>, cols: number, index: number) {
  return { x: Math.round((index % cols) * cell) - pad, y: Math.round(Math.floor(index / cols) * cell) - pad }
}

export function cutPieces(photo: HTMLImageElement, puzzle: Puzzle): PieceSet {
  const { cols, rows } = puzzle
  const cell = BOARD_WIDTH / cols
  const pad = Math.ceil(cell * MAX_TAB) + BLEED + 1
  const size = Math.ceil(cell) + pad * 2 + 1 // + 1 for the rounded origin
  const edges = generateEdges(puzzle)

  // Centre-crop the photo if it does not match the grid's shape.
  const crop = Math.min(photo.naturalWidth / cols, photo.naturalHeight / rows)
  const cropX = (photo.naturalWidth - crop * cols) / 2
  const cropY = (photo.naturalHeight - crop * rows) / 2

  const bitmaps = solutionCells(puzzle).map((home) => {
    const col = home % cols
    const row = Math.floor(home / cols)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const origin = pieceOrigin({ cell, pad }, cols, home)
    ctx.translate(-origin.x, -origin.y)

    const path = new Path2D()
    for (const [x, y] of pieceOutline(edges, col, row)) path.lineTo(x * cell, y * cell)
    path.closePath()
    ctx.lineWidth = BLEED * 2
    ctx.lineJoin = 'round'
    ctx.fill(path)
    ctx.stroke(path)

    // Keep the photo only where the outline was painted.
    ctx.globalCompositeOperation = 'source-in'
    ctx.drawImage(photo, cropX, cropY, crop * cols, crop * rows, 0, 0, cols * cell, rows * cell)
    return canvas
  })
  return { cell, pad, bitmaps }
}
