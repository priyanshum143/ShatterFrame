import type { Puzzle } from './puzzle'

export const EMPTY = -1

export interface Score {
  placed: number
  /** Pieces in the right cell. */
  correct: number
  /** Correctly joined neighbours, counted even when a whole group is shifted. */
  joins: number
}

/** board[cell] is a piece id or EMPTY; solution[pieceId] is its true cell. */
export function scoreBoard(puzzle: Puzzle, board: readonly number[], solution: readonly number[]): Score {
  const { cols } = puzzle
  const score: Score = { placed: 0, correct: 0, joins: 0 }
  board.forEach((piece, cell) => {
    if (piece === EMPTY) return
    const home = solution[piece]
    score.placed++
    if (home === cell) score.correct++
    if (cell % cols < cols - 1) {
      const right = board[cell + 1]
      if (right !== EMPTY && home % cols < cols - 1 && solution[right] === home + 1) score.joins++
    }
    const below = board[cell + cols]
    if (below !== undefined && below !== EMPTY && solution[below] === home + cols) score.joins++
  })
  return score
}

export function totalJoins({ cols, rows }: { cols: number; rows: number }): number {
  return (cols - 1) * rows + cols * (rows - 1)
}
