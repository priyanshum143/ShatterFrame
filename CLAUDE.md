# ShatterFrame

A browser jigsaw game. The player picks a photo and a difficulty, the photo is cut into random
interlocking pieces, and they rebuild it against the clock with three 10-second peeks at the original.
Results go to a personal leaderboard.

**Status (2026-12-29): playable, with a real Supabase project and Google sign-in connected.** Not done
yet: first git commit, deploying, and adding more photos. Setup steps are in `README.md`.

## Commands

| | |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm test` | Unit tests, plus the database migration on in-process Postgres (PGlite) |
| `npm run e2e` | Playwright in installed Chrome, with a fake Supabase. Starts its own server on port 5179, and can run beside `npm run dev` |
| `npm run build` | Type-check and build to `dist/` |

## Decisions (agreed with the owner)

- The whole photo is cut into 24 (6x4), 54 (9x6), 96 (12x8) or 216 (18x12) pieces.
- **Every new game gets a fresh random seed.** A seed is reused only to restore that same unfinished game.
- 3 peeks of 10 s. The clock stops, and the board and tray are hidden.
- Guests can play. Google sign-in is needed only to save results. No email sign-in (would need SMTP).
  Players never need a Supabase account; only the owner has one.
- Supabase stores finished results only. The game in progress is in `localStorage`, on that device.
- Two ranks: within the same difficulty (accuracy, time, peeks) and overall (points). Also best per difficulty.
- No UI framework. No piece rotation in v1.
- Players' own photos: built, then removed at the owner's request on 2026-12-28 ("for now"). Do not add
  it back unless asked. Open question if it returns: keep photos on the device, or upload them.

## Structure

- `src/core/`: rules, no DOM, unit tested. `puzzle` (grid, answer key), `edges` (shapes), `session`
  (moves, clock, peeks, submit, save validation), `scoring`, `ranking`, `rng`.
- `src/render/`: `cutter` (photo to piece bitmaps), `board` (canvas drawing, zoom, screen-to-cell).
- `src/data/`: `localGame` (browser storage), `auth`, `results` (Supabase).
- `src/ui/`: one file per screen, plus `dom` helpers. `src/main.ts` moves between screens.
- `supabase/migrations/`: the `results` table and its security rules.
- `tests/`: unit and database tests. `e2e/`: browser tests.
- `.env.local`: Supabase URL and publishable key. Not in git; the game runs without it, minus accounts.
- Generated and safe to delete: `dist/`, `test-results/`, `node_modules/`.

## Rules to keep

- `Puzzle {imageId, cols, rows, seed}` is the only source of sizes and counts. Never hardcode them.
- Never use `Math.random()`. New games use `randomSeed()`; anything derived uses `createRng(seed)`.
- Changing `rng`, `edges` or `solutionCells` changes what a saved seed means. Bump `SavedGame.version`.
- Do not leak the answer: piece ids are shuffled, bitmaps are all one size, and the board draws a plain
  grid, never the real seams.
- Place bitmaps with `pieceOrigin()`. Some grids have fractional cells, and fractional positions blur.
- A peek is spent and saved when it starts, so a reload cannot refund it.
- `finish()` stores the result locally before any network call, because sign-in leaves the page. It is
  removed only after the database accepts it. The game id is the result id, so retries are harmless.
- Points are computed when read, never stored, so the formula can change. Store raw facts only.
- Never edit a migration that has been run on the live project. Add a new file instead.
- Adding a difficulty means updating `DIFFICULTIES` **and** the `pieces` check in a new migration.
- Only the publishable Supabase key may be in a `VITE_` variable. Never the secret / service-role key.
- Scores come from the browser, so players can fake their own. A shared leaderboard would need
  server-side validation first.

## Adding a photo

Crop to 3:2. Add `public/images/<id>.jpg` (1920x1280) and `<id>-thumb.jpg` (720x480), then an entry in
`src/images.ts`. Avoid large areas of plain sky: those pieces look identical.

## Before publishing

- Confirm the licences of both photos. The Lexington photo clearly shows a child's face.
- Add the live address in Supabase's URL settings, and move the Google app out of "Testing".
