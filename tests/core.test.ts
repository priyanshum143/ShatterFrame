import { describe, expect, it } from 'vitest'
import { generateEdges, MAX_TAB, pieceOutline } from '../src/core/edges'
import { createPuzzle, DIFFICULTIES, isBorderCell, pieceCount, solutionCells } from '../src/core/puzzle'
import { bestFor, points, rankings, type Result } from '../src/core/ranking'
import { createRng } from '../src/core/rng'
import { EMPTY, scoreBoard, totalJoins } from '../src/core/scoring'
import { MAX_PEEKS, newGame, parseSavedGame, PEEK_MS, Session } from '../src/core/session'

const [easy, , hard, expert] = DIFFICULTIES
const solvedBoard = (solution: number[]) => {
  const board: number[] = []
  solution.forEach((cell, piece) => (board[cell] = piece))
  return board
}
const key = (p: readonly number[]) => p.join(',')

describe.each(DIFFICULTIES)('$name puzzle', (d) => {
  const puzzle = createPuzzle('x', d, 1234)
  const edges = generateEdges(puzzle)
  const n = pieceCount(d)

  it('has one home cell per piece and square cells on a 3:2 photo', () => {
    expect(solutionCells(puzzle).toSorted((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i))
    expect(d.cols / d.rows).toBe(1.5)
  })

  it('gives neighbours identical shared edges', () => {
    for (let row = 0; row < d.rows; row++)
      for (let col = 0; col < d.cols; col++) {
        const mine = new Set(pieceOutline(edges, col, row).map(key))
        if (col + 1 < d.cols) {
          const right = new Set(pieceOutline(edges, col + 1, row).map(key))
          expect(edges.vertical[row][col + 1].every((p) => mine.has(key(p)) && right.has(key(p)))).toBe(true)
        }
        if (row + 1 < d.rows) {
          const below = new Set(pieceOutline(edges, col, row + 1).map(key))
          expect(edges.horizontal[row + 1][col].every((p) => mine.has(key(p)) && below.has(key(p)))).toBe(true)
        }
      }
  })

  it('keeps outer borders straight and tabs within the bitmap padding', () => {
    for (let row = 0; row < d.rows; row++)
      for (let col = 0; col < d.cols; col++)
        for (const [x, y] of pieceOutline(edges, col, row)) {
          expect(x >= 0 && x <= d.cols && y >= 0 && y <= d.rows).toBe(true)
          expect(x >= col - MAX_TAB && x <= col + 1 + MAX_TAB && y >= row - MAX_TAB && y <= row + 1 + MAX_TAB).toBe(true)
        }
  })

  it('scores solved, empty and shifted boards', () => {
    const solution = solutionCells(puzzle)
    const board = solvedBoard(solution)
    expect(scoreBoard(puzzle, board, solution)).toEqual({ placed: n, correct: n, joins: totalJoins(d) })
    expect(scoreBoard(puzzle, board.map(() => EMPTY), solution)).toEqual({ placed: 0, correct: 0, joins: 0 })
    // Everything one row down: nothing in place, but the joins survive.
    const shifted = [...new Array(d.cols).fill(EMPTY), ...board.slice(0, n - d.cols)]
    expect(scoreBoard(puzzle, shifted, solution)).toEqual({
      placed: n - d.cols,
      correct: 0,
      joins: totalJoins({ cols: d.cols, rows: d.rows - 1 }),
    })
  })
})

describe('randomness', () => {
  it('rebuilds the same puzzle from the same seed', () => {
    const p = createPuzzle('x', hard, 99)
    expect(generateEdges({ ...p })).toEqual(generateEdges(p))
    expect(solutionCells({ ...p })).toEqual(solutionCells(p))
  })
  it('gives every new game different shapes and piece order', () => {
    const games = Array.from({ length: 50 }, () => createPuzzle('x', hard))
    expect(new Set(games.map((g) => JSON.stringify(generateEdges(g).vertical[0][1]))).size).toBe(50)
    expect(new Set(games.map((g) => key(solutionCells(g)))).size).toBe(50)
  })
  it('counts border cells', () => {
    const p = createPuzzle('x', easy, 1)
    expect(solutionCells(p).filter((c) => isBorderCell(c, p))).toHaveLength(16)
  })
})

function setup() {
  let t = 1000
  const session = new Session(newGame(createPuzzle('x', easy, 5)), () => t)
  session.resume()
  const advance = (ms: number) => {
    for (; ms > 0; ms -= 250) {
      t += Math.min(250, ms)
      session.tick()
    }
  }
  return { session, advance, jump: (ms: number) => (t += ms) }
}

describe('session', () => {
  it('counts only playing time', () => {
    const { session, advance } = setup()
    advance(3000)
    session.pause()
    advance(60_000)
    session.resume()
    advance(1000)
    expect(session.game.ms).toBe(4000)
  })
  it('does not count computer sleep', () => {
    const { session, jump } = setup()
    jump(3_600_000)
    session.tick()
    expect(session.game.ms).toBeLessThanOrEqual(5000)
  })
  it('stops the clock for a 10 s peek, then carries on', () => {
    const { session, advance } = setup()
    advance(2000)
    expect(session.startPeek()).toBe(true)
    expect(session.place(0, 0)).toBe(false)
    advance(PEEK_MS - 250)
    expect(session.status).toBe('peeking')
    advance(250)
    expect(session.status).toBe('playing')
    expect(session.game.ms).toBe(2000)
    advance(500)
    expect(session.game.ms).toBe(2500)
  })
  it('refuses a 4th peek, also after a reload in the middle of one', () => {
    const { session } = setup()
    for (let i = 1; i < MAX_PEEKS; i++) {
      expect(session.startPeek()).toBe(true)
      session.endPeek()
    }
    session.startPeek()
    const restored = new Session(parseSavedGame(JSON.parse(JSON.stringify(session.game)), ['x'])!, () => 0)
    restored.resume()
    expect(restored.peeksLeft).toBe(0)
    expect(restored.startPeek()).toBe(false)
  })
  it('places, swaps, displaces, returns, undoes and redoes', () => {
    const { session } = setup()
    const at = () => session.game.board.slice(0, 3)
    session.place(7, 0)
    session.place(8, 1)
    session.place(7, 1)
    expect(at()).toEqual([8, 7, EMPTY])
    session.place(9, 0)
    expect(at()).toEqual([9, 7, EMPTY])
    session.take(7)
    expect(at()).toEqual([9, EMPTY, EMPTY])
    session.undo()
    session.undo()
    expect(at()).toEqual([8, 7, EMPTY])
    session.redo()
    expect(at()).toEqual([9, 7, EMPTY])
    session.place(1, 2)
    expect(session.redo()).toBe(false)
  })
  it('submits once and then locks', () => {
    const { session, advance } = setup()
    solvedBoard(session.solution).forEach((piece, cell) => session.place(piece, cell))
    advance(1500)
    expect(session.submit()).toMatchObject({ pieces: 24, correct: 24, timeMs: 1500, peeksUsed: 0 })
    expect(session.submit()).toBeNull()
    expect(session.take(0)).toBe(false)
    expect(session.undo()).toBe(false)
  })
})

describe('saved game', () => {
  const good = () => newGame(createPuzzle('x', easy, 5))
  it('accepts a real save', () => expect(parseSavedGame(good(), ['x'])).not.toBeNull())
  it.each([
    ['null', null],
    ['another version', { ...good(), version: 2 }],
    ['a removed photo', { ...good(), puzzle: { ...good().puzzle, imageId: 'gone' } }],
    ['an unknown grid', { ...good(), puzzle: { ...good().puzzle, cols: 5 } }],
    ['a short board', { ...good(), board: [] }],
    ['a duplicated piece', { ...good(), board: good().board.with(0, 1).with(1, 1) }],
    ['a broken tray order', { ...good(), order: good().order.with(0, 1) }],
    ['refunded peeks', { ...good(), peeksUsed: -1 }],
    ['a bad time', { ...good(), ms: null }],
  ])('rejects %s', (_, raw) => expect(parseSavedGame(raw, ['x'])).toBeNull())
})

describe('ranking', () => {
  const r = (id: string, pieces: number, correct: number, timeMs: number, peeksUsed = 0): Result => ({
    id, pieces, correct, timeMs, peeksUsed, imageId: 'x', joins: 0, finishedAt: '2026-12-28T00:00:00Z',
  })
  it('matches the worked examples from the plan', () => {
    expect(points(r('a', 24, 24, 60_000))).toBe(423)
    expect(points({ ...r('b', 1000, 900, 0), pieces: 216, correct: 194.4, timeMs: 2_400_000 })).toBe(2482)
    expect(points(r('c', expert.cols * expert.rows, 0, 1))).toBe(0)
  })
  it('puts accuracy before time before peeks, with ties sharing a rank', () => {
    const history = [r('slow', 24, 24, 90_000), r('fast', 24, 24, 50_000), r('empty', 24, 0, 1), r('big', 216, 216, 900_000)]
    expect(rankings(r('me', 24, 24, 60_000), history)).toEqual({ difficulty: { rank: 2, of: 4 }, overall: { rank: 3, of: 5 } })
    expect(rankings(r('tie', 24, 24, 50_000), history).difficulty.rank).toBe(1)
    expect(rankings(r('peeked', 24, 24, 50_000, 1), history).difficulty.rank).toBe(2)
    expect(bestFor(24, history)?.id).toBe('fast')
    expect(bestFor(96, history)).toBeUndefined()
  })
  it('does not count the current game twice', () => {
    const me = r('me', 24, 24, 60_000)
    expect(rankings(me, [me]).overall).toEqual({ rank: 1, of: 1 })
  })
  it('uses a uniform generator', () => {
    const rng = createRng(1)
    const mean = Array.from({ length: 20_000 }, rng).reduce((a, b) => a + b) / 20_000
    expect(mean).toBeCloseTo(0.5, 1)
  })
})
