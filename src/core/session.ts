import { DIFFICULTIES, pieceCount, solutionCells, type Puzzle } from './puzzle'
import type { Result } from './ranking'
import { shuffled, type Rng } from './rng'
import { EMPTY, scoreBoard } from './scoring'

export const MAX_PEEKS = 3
export const PEEK_MS = 10_000
/** A longer gap between ticks means the computer slept, which is not playing time. */
const MAX_TICK_MS = 5000
const MAX_UNDO = 500

export interface SavedGame {
  version: 1
  /** Becomes the result id, so one game can only ever produce one result. */
  id: string
  puzzle: Puzzle
  board: number[]
  order: number[]
  ms: number
  peeksUsed: number
}

export type Status = 'paused' | 'playing' | 'peeking' | 'done'

export function newGame(puzzle: Puzzle): SavedGame {
  const n = pieceCount(puzzle)
  return {
    version: 1,
    id: crypto.randomUUID(),
    puzzle,
    board: new Array<number>(n).fill(EMPTY),
    order: Array.from({ length: n }, (_, i) => i),
    ms: 0,
    peeksUsed: 0,
  }
}

/** Rules and clock of one game. No DOM; time comes from the injected `now`. */
export class Session {
  status: Status = 'paused'
  peekLeftMs = 0
  readonly game: SavedGame
  readonly solution: number[]
  private readonly now: () => number
  private last = 0
  private undoStack: number[][] = []
  private redoStack: number[][] = []

  constructor(game: SavedGame, now: () => number = () => performance.now()) {
    this.game = game
    this.now = now
    this.solution = solutionCells(game.puzzle)
  }

  get canUndo() {
    return this.status === 'playing' && this.undoStack.length > 0
  }
  get canRedo() {
    return this.status === 'playing' && this.redoStack.length > 0
  }
  get peeksLeft() {
    return MAX_PEEKS - this.game.peeksUsed
  }
  get placed() {
    return this.game.board.filter((p) => p !== EMPTY).length
  }

  /** Advance the clock. Call often while the game is open. */
  tick(): void {
    const now = this.now()
    const delta = Math.min(Math.max(0, now - this.last), MAX_TICK_MS)
    this.last = now
    if (this.status === 'playing') this.game.ms += delta
    if (this.status === 'peeking') {
      this.peekLeftMs -= delta
      if (this.peekLeftMs <= 0) this.endPeek()
    }
  }

  resume(): void {
    if (this.status !== 'paused') return
    this.last = this.now()
    this.status = 'playing'
  }

  /** Pausing during a peek ends the peek; it stays spent. */
  pause(): void {
    if (this.status === 'done') return
    this.tick()
    this.peekLeftMs = 0
    this.status = 'paused'
  }

  /** The peek is spent here, not when it ends, so a reload cannot refund it. */
  startPeek(): boolean {
    if (this.status !== 'playing' || this.peeksLeft <= 0) return false
    this.tick()
    this.game.peeksUsed++
    this.peekLeftMs = PEEK_MS
    this.status = 'peeking'
    return true
  }

  endPeek(): void {
    if (this.status !== 'peeking') return
    this.last = this.now()
    this.peekLeftMs = 0
    this.status = 'playing'
  }

  /** Put a piece in a cell. Board pieces swap; a piece displaced by a tray piece goes back to the tray. */
  place(piece: number, cell: number): boolean {
    const { board } = this.game
    const from = board.indexOf(piece)
    if (this.status !== 'playing' || from === cell) return false
    this.remember()
    if (from !== -1) board[from] = board[cell]
    board[cell] = piece
    return true
  }

  /** Return a piece to the tray. */
  take(piece: number): boolean {
    const from = this.game.board.indexOf(piece)
    if (this.status !== 'playing' || from === -1) return false
    this.remember()
    this.game.board[from] = EMPTY
    return true
  }

  undo(): boolean {
    return this.canUndo && this.travel(this.undoStack, this.redoStack)
  }
  redo(): boolean {
    return this.canRedo && this.travel(this.redoStack, this.undoStack)
  }

  shuffleTray(rng: Rng): void {
    if (this.status === 'playing') this.game.order = shuffled(this.game.order, rng)
  }

  /** Locks the game. Returns the result once, then null on any later call. */
  submit(finishedAt = new Date()): Result | null {
    if (this.status !== 'playing') return null
    this.tick()
    this.status = 'done'
    const { id, puzzle, board, ms, peeksUsed } = this.game
    const { correct, joins } = scoreBoard(puzzle, board, this.solution)
    return {
      id,
      imageId: puzzle.imageId,
      pieces: pieceCount(puzzle),
      correct,
      joins,
      timeMs: Math.max(1, Math.round(ms)),
      peeksUsed,
      finishedAt: finishedAt.toISOString(),
    }
  }

  private remember(): void {
    this.undoStack.push(this.game.board.slice())
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift()
    this.redoStack = []
  }

  private travel(from: number[][], to: number[][]): boolean {
    to.push(this.game.board.slice())
    this.game.board = from.pop()!
    return true
  }
}

/** Saved data can be stale or edited, so check all of it before trusting it. */
export function parseSavedGame(raw: unknown, imageIds: readonly string[]): SavedGame | null {
  const g = raw as SavedGame
  if (typeof g !== 'object' || g === null || g.version !== 1 || typeof g.id !== 'string') return null
  const p = g.puzzle
  if (typeof p !== 'object' || p === null || !imageIds.includes(p.imageId)) return null
  if (!DIFFICULTIES.some((d) => d.cols === p.cols && d.rows === p.rows)) return null
  if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 0xffffffff) return null
  const n = pieceCount(p)
  const uniqueIds = (a: number[]) =>
    a.every((i) => Number.isInteger(i) && i >= 0 && i < n) && new Set(a).size === a.length
  if (!Array.isArray(g.board) || g.board.length !== n || !uniqueIds(g.board.filter((i) => i !== EMPTY))) return null
  if (!Array.isArray(g.order) || g.order.length !== n || !uniqueIds(g.order)) return null
  if (!Number.isFinite(g.ms) || g.ms < 0) return null
  if (!Number.isInteger(g.peeksUsed) || g.peeksUsed < 0 || g.peeksUsed > MAX_PEEKS) return null
  return g
}
