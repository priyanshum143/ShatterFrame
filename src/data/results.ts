import type { Result } from '../core/ranking'
import { supabase, type User } from './auth'
import { loadPending, removePending } from './localGame'

interface Row {
  id: string
  image_id: string
  pieces: number
  correct: number
  joins: number
  time_ms: number
  peeks_used: number
  finished_at: string
}

const toRow = (r: Result): Row => ({
  id: r.id,
  image_id: r.imageId,
  pieces: r.pieces,
  correct: r.correct,
  joins: r.joins,
  time_ms: r.timeMs,
  peeks_used: r.peeksUsed,
  finished_at: r.finishedAt,
})
const fromRow = (r: Row): Result => ({
  id: r.id,
  imageId: r.image_id,
  pieces: r.pieces,
  correct: r.correct,
  joins: r.joins,
  timeMs: r.time_ms,
  peeksUsed: r.peeks_used,
  finishedAt: r.finished_at,
})

/**
 * Upload finished games: this user's own, plus any played as a guest in this browser.
 * Each is removed locally only after the database has it. Retrying is safe because ids are unique.
 */
export async function uploadPending(user: User): Promise<void> {
  const mine = loadPending().filter((p) => p.owner === null || p.owner === user.id)
  if (!mine.length) return
  const { error } = await (await supabase())
    .from('results')
    .upsert(mine.map((p) => toRow(p.result)), { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw error
  removePending(mine.map((p) => p.result.id))
}

const PAGE = 1000 // Supabase returns at most this many rows per request by default.

/** All of the signed-in user's games, newest first. Row-level security does the filtering. */
export async function loadHistory(): Promise<Result[]> {
  const db = await supabase()
  const rows: Row[] = []
  for (;;) {
    const { data, error } = await db
      .from('results')
      .select('id,image_id,pieces,correct,joins,time_ms,peeks_used,finished_at')
      .order('finished_at', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...(data as Row[]))
    if (data.length < PAGE) return rows.map(fromRow)
  }
}
