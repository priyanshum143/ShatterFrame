import { DIFFICULTIES, difficultyFor, pieceCount } from '../core/puzzle'
import { accuracy, bestFor, points, rankings, type Rank, type Result } from '../core/ranking'
import { totalJoins } from '../core/scoring'
import { photoName, photoUrl } from '../images'
import { formatPercent, formatTime, h } from './dom'

/** What we know about the player's past games. */
export type HistoryState =
  | { kind: 'loading' }
  | { kind: 'guest' }
  | { kind: 'disabled' }
  | { kind: 'error' }
  | { kind: 'ready'; history: Result[] }

export interface ResultsActions {
  home(): void
  signIn(): void
  retry(): void
}

const RECENT = 20
const levelName = (pieces: number) => difficultyFor(pieces)?.name ?? `${pieces} pieces`

function stat(label: string, value: string): HTMLElement {
  return h('div', { class: 'stat' }, h('dt', {}, label), h('dd', {}, value))
}

function rankCard(r: Rank, where: string, how: string): HTMLElement {
  return h('div', { class: 'card rank' },
    h('strong', {}, `#${r.rank}`), ' ',
    h('span', {}, `of ${r.of} ${where}`),
    h('small', { class: 'muted' }, how),
  )
}

function table(head: string[], rows: { cells: string[]; current: boolean }[]): HTMLElement {
  return h('div', { class: 'scroll' },
    h('table', {},
      h('thead', {}, h('tr', {}, ...head.map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {},
        ...rows.map((r) =>
          h('tr', { class: r.current && 'current', 'aria-current': r.current && 'true' }, ...r.cells.map((c) => h('td', {}, c))),
        ),
      ),
    ),
  )
}

const cells = (r: Result) => [
  formatPercent(accuracy(r)), formatTime(r.timeMs), String(r.peeksUsed), points(r).toLocaleString(),
]

function leaderboard(history: Result[], current: Result | null): HTMLElement[] {
  const recent = history.toSorted((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt)).slice(0, RECENT)
  return [
    h('section', { class: 'card' },
      h('h2', {}, 'Your best at each difficulty'),
      table(
        ['Difficulty', 'Accuracy', 'Time', 'Peeks', 'Points'],
        DIFFICULTIES.map((d) => {
          const best = bestFor(pieceCount(d), history)
          return {
            cells: best ? [d.name, ...cells(best)] : [d.name, 'Not played', '', '', ''],
            current: best !== undefined && best.id === current?.id,
          }
        }),
      ),
    ),
    h('section', { class: 'card' },
      h('h2', {}, history.length > RECENT ? `Last ${RECENT} of ${history.length} games` : 'All your games'),
      history.length
        ? table(
            ['Date', 'Photo', 'Difficulty', 'Accuracy', 'Time', 'Peeks', 'Points'],
            recent.map((r) => ({
              cells: [
                new Date(r.finishedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }),
                photoName(r.imageId), levelName(r.pieces), ...cells(r),
              ],
              current: r.id === current?.id,
            })),
          )
        : h('p', { class: 'muted' }, 'Finish a puzzle and it will appear here.'),
    ),
  ]
}

/** current is null when the player opens the leaderboard from the home screen. */
export function resultsScreen(current: Result | null, state: HistoryState, on: ResultsActions): HTMLElement {
  const level = current && difficultyFor(current.pieces)
  const body: (HTMLElement | null)[] = [
    current &&
      h('section', { class: 'card summary' },
        h('img', { src: photoUrl(current.imageId), alt: `Original photo: ${photoName(current.imageId)}` }),
        h('div', {},
          h('p', { class: 'muted' }, `${photoName(current.imageId)}, ${levelName(current.pieces)}`),
          h('p', { class: 'hero' }, formatPercent(accuracy(current)), h('small', {}, ' accuracy')),
          h('dl', {},
            stat('Time', formatTime(current.timeMs)),
            stat('Points', points(current).toLocaleString()),
            stat('Correct pieces', `${current.correct} of ${current.pieces}`),
            stat('Correct joins', level ? `${current.joins} of ${totalJoins(level)}` : String(current.joins)),
            stat('Peeks used', `${current.peeksUsed} of 3`),
          ),
        ),
      ),
  ]
  if (state.kind === 'loading') body.push(h('p', { class: 'muted', role: 'status' }, 'Loading your games…'))
  if (state.kind === 'guest')
    body.push(
      h('section', { class: 'card prompt' },
        h('h2', {}, 'Keep this result'),
        h('p', {}, 'Sign in to save it and see how it ranks against your past games. Other games you finished as a guest in this browser are saved too.'),
        h('button', { class: 'primary', onclick: on.signIn }, 'Sign in with Google'),
      ),
    )
  if (state.kind === 'disabled')
    body.push(h('p', { class: 'muted' }, 'Accounts are not set up on this site yet. This result is kept in this browser until they are.'))
  if (state.kind === 'error')
    body.push(
      h('section', { class: 'card prompt', role: 'alert' },
        h('h2', {}, 'Could not reach your saved games'),
        h('p', {}, 'Any unsaved results are still in this browser. Check your connection and try again.'),
        h('button', { onclick: on.retry }, 'Try again'),
      ),
    )
  if (state.kind === 'ready') {
    if (current) {
      const r = rankings(current, state.history)
      body.push(
        h('div', { class: 'ranks' },
          rankCard(r.difficulty, `on ${levelName(current.pieces)}`, 'By accuracy, then time'),
          rankCard(r.overall, 'overall', 'By points, across all difficulties'),
        ),
      )
    }
    body.push(...leaderboard(state.history, current))
  }
  return h('div', { class: 'page' },
    h('header', { class: 'top' },
      h('h1', {}, current ? (current.correct === current.pieces ? 'Puzzle solved' : 'Your result') : 'My leaderboard'),
      h('nav', {}, h('button', { onclick: on.home }, current ? 'New puzzle' : 'Back')),
    ),
    h('main', {}, ...body),
  )
}
