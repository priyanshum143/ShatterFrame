import './style.css'
import { createPuzzle, type Difficulty } from './core/puzzle'
import type { Result } from './core/ranking'
import { newGame, type SavedGame } from './core/session'
import { accountsEnabled, currentUser, signIn, signOut, type User } from './data/auth'
import { addPending, clearGame, loadGame, loadLastResult, saveLastResult } from './data/localGame'
import { loadHistory, uploadPending } from './data/results'
import { loadPhoto } from './images'
import { confirmDialog, h, toast } from './ui/dom'
import { gameScreen } from './ui/game'
import { homeScreen } from './ui/home'
import { resultsScreen, type HistoryState } from './ui/results'

const app = document.getElementById('app')!
let user: User | null = null
let destroy: (() => void) | null = null
/** Increases with every screen change, so a slow request cannot draw over a newer screen. */
let visit = 0

function show(el: HTMLElement, cleanup: (() => void) | null = null): void {
  destroy?.()
  destroy = cleanup
  visit++
  app.replaceChildren(el)
}

function home(): void {
  saveLastResult(null)
  show(homeScreen(loadGame(), user, {
    start,
    resume: () => {
      const saved = loadGame()
      if (saved) void play(saved)
      else home()
    },
    leaderboard: () => void results(null),
    signIn: () => void leaveToSignIn(),
    signOut: async () => {
      try {
        await signOut()
        user = null
        home()
      } catch {
        toast('Could not sign out. Please try again.')
      }
    },
  }))
  scrollTo(0, 0)
}

async function start(imageId: string, difficulty: Difficulty): Promise<void> {
  const saved = loadGame()
  if (saved && saved.ms > 0) {
    const ok = await confirmDialog('Start a new puzzle?', 'Your unfinished puzzle will be lost.', 'Start new')
    if (!ok) return
  }
  // createPuzzle draws a fresh random seed, so the pieces differ every time.
  await play(newGame(createPuzzle(imageId, difficulty)))
}

async function play(game: SavedGame): Promise<void> {
  show(h('p', { class: 'loading', role: 'status' }, 'Cutting the photo…'))
  const mine = visit
  try {
    const photo = await loadPhoto(game.puzzle.imageId)
    if (mine !== visit) return
    const screen = gameScreen(game, photo, { finish, quit: home })
    show(screen.el, screen.destroy)
    app.querySelector<HTMLElement>('.cover button')?.focus()
  } catch (error) {
    console.error(error)
    if (mine !== visit) return
    home()
    toast('Could not load that photo. Check your connection and try again.')
  }
}

function finish(result: Result): void {
  // Stored before anything else: signing in leaves the page, and an upload can fail.
  if (!addPending({ result, owner: user?.id ?? null })) toast('This browser is blocking storage, so this result may not be saved.')
  saveLastResult(result)
  clearGame()
  void results(result)
}

async function results(current: Result | null): Promise<void> {
  const render = (state: HistoryState) =>
    show(resultsScreen(current, state, {
      home,
      signIn: () => void leaveToSignIn(),
      retry: () => void results(current),
    }))
  scrollTo(0, 0)
  if (!accountsEnabled) return render({ kind: 'disabled' })
  if (!user) return render({ kind: 'guest' })
  render({ kind: 'loading' })
  const mine = visit
  try {
    await uploadPending(user)
    const history = await loadHistory()
    if (mine === visit) render({ kind: 'ready', history })
  } catch (error) {
    console.error(error)
    if (mine === visit) render({ kind: 'error' })
  }
}

async function leaveToSignIn(): Promise<void> {
  try {
    await signIn()
  } catch (error) {
    console.error(error)
    toast('Could not open Google sign-in. Please try again.')
  }
}

async function boot(): Promise<void> {
  const failed = new URLSearchParams(location.search).has('error')
  const last = loadLastResult()
  if (accountsEnabled) {
    show(h('p', { class: 'loading', role: 'status' }, 'Loading…'))
    try {
      user = await currentUser()
    } catch (error) {
      console.error(error)
    }
  }
  if (failed) {
    history.replaceState(null, '', location.pathname)
    toast('Sign-in was not completed.')
  }
  if (last) await results(last)
  else {
    home()
    if (user) uploadPending(user).catch(console.error)
  }
}

void boot()
