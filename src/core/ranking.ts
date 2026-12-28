/** One finished game. Stores raw facts only; accuracy and points are always derived. */
export interface Result {
  id: string
  imageId: string
  pieces: number
  correct: number
  joins: number
  timeMs: number
  peeksUsed: number
  /** ISO timestamp. */
  finishedAt: string
}

const PAR_MS_PER_PIECE = 8000

export const accuracy = (r: Result): number => r.correct / r.pieces

/** Comparable across difficulties: more pieces, accuracy (squared) and up to 2x for speed. */
export function points(r: Result): number {
  const par = r.pieces * PAR_MS_PER_PIECE
  return Math.round(10 * r.pieces * accuracy(r) ** 2 * (1 + par / (par + r.timeMs)))
}

/** Negative when a is better. Only meaningful for games with the same piece count. */
export function compareSameDifficulty(a: Result, b: Result): number {
  return b.correct - a.correct || a.timeMs - b.timeMs || a.peeksUsed - b.peeksUsed
}

export function compareOverall(a: Result, b: Result): number {
  return points(b) - points(a)
}

export interface Rank {
  rank: number
  of: number
}

/** Ties share a rank. The result is counted once whether or not history already holds it. */
export function rankOf(result: Result, history: readonly Result[], compare: (a: Result, b: Result) => number): Rank {
  const others = history.filter((r) => r.id !== result.id)
  return { rank: 1 + others.filter((r) => compare(r, result) < 0).length, of: others.length + 1 }
}

export function rankings(result: Result, history: readonly Result[]): { difficulty: Rank; overall: Rank } {
  return {
    difficulty: rankOf(result, history.filter((r) => r.pieces === result.pieces), compareSameDifficulty),
    overall: rankOf(result, history, compareOverall),
  }
}

export function bestFor(pieces: number, history: readonly Result[]): Result | undefined {
  return history.filter((r) => r.pieces === pieces).sort(compareSameDifficulty)[0]
}
