import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { DIFFICULTIES, pieceCount } from '../src/core/puzzle'

// Runs the real migration on real Postgres (in WASM), with stand-ins for what Supabase provides.
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
let db: PGlite

async function as(user: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
    return tx.query<Record<string, unknown>>(sql, params)
  })
}
const row = { image_id: 'x', pieces: 24, correct: 20, joins: 10, time_ms: 1000, peeks_used: 1 }
function insert(user: string | null, extra: object) {
  const r: Record<string, unknown> = { id: crypto.randomUUID(), ...row, ...extra }
  const cols = Object.keys(r)
  return as(
    user,
    `insert into public.results (${cols}) values (${cols.map((_, i) => `$${i + 1}`)}) on conflict (id) do nothing`,
    Object.values(r),
  )
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${A}'), ('${B}');
  `)
  await db.exec(readFileSync('supabase/migrations/20261228000000_results.sql', 'utf8'))
}, 60_000)

describe('results table', () => {
  it('stores a result under the signed-in user, once, even when retried', async () => {
    const id = crypto.randomUUID()
    await insert(A, { id })
    await insert(A, { id })
    expect((await as(A, 'select user_id from public.results where id = $1', [id])).rows).toEqual([{ user_id: A }])
  })
  it('hides one user from another', async () => {
    await insert(A, {})
    expect((await as(B, 'select * from public.results')).rows).toEqual([])
  })
  it('refuses inserts in the name of someone else', () =>
    expect(insert(B, { user_id: A })).rejects.toThrow(/row-level security/))
  it('gives signed-out visitors nothing', async () => {
    await expect(as(null, 'select * from public.results')).rejects.toThrow(/permission denied/)
    await expect(insert(null, {})).rejects.toThrow(/permission denied/)
  })
  it('does not allow rewriting history', async () => {
    await expect(as(A, 'update public.results set correct = 24')).rejects.toThrow(/permission denied/)
    await expect(as(A, 'delete from public.results')).rejects.toThrow(/permission denied/)
  })
  it.each([{ pieces: 25 }, { correct: 25 }, { correct: -1 }, { time_ms: 0 }, { peeks_used: 4 }, { image_id: '' }])(
    'rejects %o',
    (bad) => expect(insert(A, bad)).rejects.toThrow(/check constraint/),
  )
  it('accepts every difficulty the game offers', async () => {
    for (const d of DIFFICULTIES) await insert(A, { pieces: pieceCount(d) })
  })
})
