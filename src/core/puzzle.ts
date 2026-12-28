import { createRng, randomSeed, shuffled } from './rng'

/** Everything needed to rebuild a puzzle. Every size and count is derived from this. */
export interface Puzzle {
  imageId: string
  cols: number
  rows: number
  seed: number
}

export const DIFFICULTIES = [
  { id: 'easy', name: 'Easy', cols: 6, rows: 4 },
  { id: 'medium', name: 'Medium', cols: 9, rows: 6 },
  { id: 'hard', name: 'Hard', cols: 12, rows: 8 },
  { id: 'expert', name: 'Expert', cols: 18, rows: 12 },
] as const

export type Difficulty = (typeof DIFFICULTIES)[number]

export function pieceCount(grid: { cols: number; rows: number }): number {
  return grid.cols * grid.rows
}

export function difficultyFor(pieces: number): Difficulty | undefined {
  return DIFFICULTIES.find((d) => pieceCount(d) === pieces)
}

export function createPuzzle(imageId: string, difficulty: Difficulty, seed = randomSeed()): Puzzle {
  return { imageId, cols: difficulty.cols, rows: difficulty.rows, seed }
}

/**
 * The answer key: result[pieceId] is the cell that piece belongs in.
 * Ids are shuffled because they are visible in tray order and in the page.
 */
export function solutionCells(puzzle: Puzzle): number[] {
  const cells = Array.from({ length: pieceCount(puzzle) }, (_, i) => i)
  // Separate stream from the edge shapes, so changing one never changes the other.
  return shuffled(cells, createRng(puzzle.seed ^ 0x9e3779b9))
}

export function isBorderCell(cell: number, { cols, rows }: Puzzle): boolean {
  const col = cell % cols
  const row = Math.floor(cell / cols)
  return col === 0 || row === 0 || col === cols - 1 || row === rows - 1
}
