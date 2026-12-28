import { photoIds } from '../images'
import type { Result } from '../core/ranking'
import { parseSavedGame, type SavedGame } from '../core/session'

const GAME = 'shatterframe.game'
const PENDING = 'shatterframe.pending'
const LAST = 'shatterframe.lastResult'

/** A finished game not yet in the database. owner is null when it was played as a guest. */
export interface Pending {
  result: Result
  owner: string | null
}

function read(store: () => Storage, key: string): unknown {
  try {
    return JSON.parse(store().getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** Returns false when storage is full or blocked. */
function write(store: () => Storage, key: string, value: unknown): boolean {
  try {
    if (value === null) store().removeItem(key)
    else store().setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

// Getters, because merely touching localStorage throws in some privacy modes.
const local = () => localStorage
const tab = () => sessionStorage

const isResult = (r: unknown): r is Result => {
  const x = r as Result
  return (
    typeof x === 'object' && x !== null && typeof x.id === 'string' && typeof x.imageId === 'string' &&
    typeof x.finishedAt === 'string' &&
    [x.pieces, x.correct, x.joins, x.timeMs, x.peeksUsed].every(Number.isFinite)
  )
}

export const loadGame = (): SavedGame | null => parseSavedGame(read(local, GAME), photoIds)
export const saveGame = (game: SavedGame): boolean => write(local, GAME, game)
export const clearGame = (): boolean => write(local, GAME, null)

export function loadPending(): Pending[] {
  const raw = read(local, PENDING)
  return Array.isArray(raw) ? raw.filter((p) => isResult(p?.result)) : []
}
export function addPending(item: Pending): boolean {
  return write(local, PENDING, [...loadPending().filter((p) => p.result.id !== item.result.id), item])
}
export function removePending(ids: readonly string[]): boolean {
  return write(local, PENDING, loadPending().filter((p) => !ids.includes(p.result.id)))
}

/** Kept for this tab so the results screen survives a reload and the Google sign-in redirect. */
export function loadLastResult(): Result | null {
  const raw = read(tab, LAST)
  return isResult(raw) ? raw : null
}
export const saveLastResult = (result: Result | null): boolean => write(tab, LAST, result)
