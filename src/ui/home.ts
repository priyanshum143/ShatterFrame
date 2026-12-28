import { DIFFICULTIES, difficultyFor, pieceCount, type Difficulty } from '../core/puzzle'
import type { SavedGame } from '../core/session'
import { EMPTY } from '../core/scoring'
import { accountsEnabled, type User } from '../data/auth'
import { PHOTOS, photoName, thumbUrl } from '../images'
import { formatTime, h } from './dom'

export interface HomeActions {
  start(imageId: string, difficulty: Difficulty): void
  resume(): void
  leaderboard(): void
  signIn(): void
  signOut(): void
}

export function homeScreen(saved: SavedGame | null, user: User | null, on: HomeActions): HTMLElement {
  const form = h('form', {
    onsubmit: (e: Event) => {
      e.preventDefault()
      const data = new FormData(form)
      on.start(String(data.get('photo')), DIFFICULTIES.find((d) => d.id === data.get('difficulty'))!)
    },
  })
  form.append(
    h('fieldset', {},
      h('legend', {}, 'Choose a photo'),
      h('div', { class: 'photos' },
        ...PHOTOS.map((p, i) =>
          h('label', { class: 'photo' },
            h('input', { type: 'radio', name: 'photo', value: p.id, checked: i === 0 }),
            h('img', { src: thumbUrl(p.id), alt: '', width: 720, height: 480 }),
            h('span', {}, p.name),
          ),
        ),
      ),
    ),
    h('fieldset', {},
      h('legend', {}, 'Choose a difficulty'),
      h('div', { class: 'levels' },
        ...DIFFICULTIES.map((d) =>
          h('label', { class: 'level' },
            h('input', { type: 'radio', name: 'difficulty', value: d.id, checked: d.id === 'easy' }),
            h('strong', {}, d.name),
            h('span', {}, `${pieceCount(d)} pieces`),
          ),
        ),
      ),
    ),
    h('button', { class: 'primary big', type: 'submit' }, 'Start puzzle'),
  )

  const account = user
    ? [
        h('button', { onclick: on.leaderboard }, 'My leaderboard'),
        h('span', { class: 'muted name' }, user.name),
        h('button', { onclick: on.signOut }, 'Sign out'),
      ]
    : accountsEnabled
      ? [h('button', { onclick: on.signIn }, 'Sign in with Google')]
      : []

  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('h1', {}, 'ShatterFrame'), h('nav', {}, ...account)),
    h('main', {},
      h('p', { class: 'lead' }, 'Rebuild the photo from its pieces. You get three 10-second looks at the original.'),
      saved &&
        h('section', { class: 'card resume' },
          h('img', { src: thumbUrl(saved.puzzle.imageId), alt: '' }),
          h('div', {},
            h('h2', {}, 'Unfinished puzzle'),
            h('p', { class: 'muted' },
              `${photoName(saved.puzzle.imageId)}, ${difficultyFor(pieceCount(saved.puzzle))?.name}. ` +
                `${saved.board.filter((p) => p !== EMPTY).length} of ${pieceCount(saved.puzzle)} placed, ${formatTime(saved.ms)} played.`,
            ),
          ),
          h('button', { class: 'primary', onclick: on.resume }, 'Continue'),
        ),
      form,
    ),
  )
}
