import type { Puzzle } from './puzzle'
import { createRng, type Rng } from './rng'

/** Coordinates are in cell units: (1, 1) is the corner shared by the first four cells. */
export type Point = readonly [x: number, y: number]

const TAB_DEPTH = 0.2
const SAMPLES = 40
/** Furthest a tab can reach outside its own cell, in cell units. */
export const MAX_TAB = TAB_DEPTH * 1.15

export interface Edges {
  /** horizontal[row][col] is the top edge of that cell, left to right. Has rows + 1 rows. */
  horizontal: Point[][][]
  /** vertical[row][col] is the left edge of that cell, top to bottom. Has cols + 1 columns. */
  vertical: Point[][][]
}

/** Offsets along one edge: a smooth cos^2 bump of random direction, height, centre and width. */
function bump(rng: Rng): number[] {
  const sign = rng() < 0.5 ? -1 : 1
  const height = TAB_DEPTH * (0.85 + 0.3 * rng())
  const centre = 0.45 + 0.1 * rng()
  const width = 0.27 + 0.07 * rng()
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const u = (i / SAMPLES - centre) / width
    return Math.abs(u) >= 1 ? 0 : sign * height * Math.cos((Math.PI * u) / 2) ** 2
  })
}

const flat = new Array<number>(SAMPLES + 1).fill(0)

/** Each interior edge is made once and shared by both neighbours, so pieces always interlock. */
export function generateEdges({ cols, rows, seed }: Puzzle): Edges {
  const rng = createRng(seed)
  const horizontal = Array.from({ length: rows + 1 }, (_, row) =>
    Array.from({ length: cols }, (_, col) =>
      (row === 0 || row === rows ? flat : bump(rng)).map((d, i): Point => [col + i / SAMPLES, row + d]),
    ),
  )
  const vertical = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols + 1 }, (_, col) =>
      (col === 0 || col === cols ? flat : bump(rng)).map((d, i): Point => [col + d, row + i / SAMPLES]),
    ),
  )
  return { horizontal, vertical }
}

/** Closed clockwise outline of one cell's piece. */
export function pieceOutline({ horizontal, vertical }: Edges, col: number, row: number): Point[] {
  return [
    ...horizontal[row][col],
    ...vertical[row][col + 1].slice(1),
    ...horizontal[row + 1][col].slice().reverse().slice(1),
    ...vertical[row][col].slice().reverse().slice(1, -1),
  ]
}
