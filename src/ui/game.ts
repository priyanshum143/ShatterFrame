import { difficultyFor, isBorderCell, pieceCount } from '../core/puzzle'
import type { Result } from '../core/ranking'
import { createRng, randomSeed } from '../core/rng'
import { EMPTY } from '../core/scoring'
import { Session, type SavedGame, type Status } from '../core/session'
import { saveGame } from '../data/localGame'
import { photoName } from '../images'
import { BoardView } from '../render/board'
import { cutPieces } from '../render/cutter'
import { confirmDialog, formatTime, h, toast } from './dom'

const DRAG_THRESHOLD = 6
const AUTOSAVE_MS = 2000

interface Drag {
  pointer: number
  piece: number
  cell: number
  fromTray: boolean
  pan: boolean
  active: boolean
  startX: number
  startY: number
  x: number
  y: number
}

export interface GameActions {
  finish(result: Result): void
  quit(): void
}

export function gameScreen(game: SavedGame, photo: HTMLImageElement, on: GameActions): { el: HTMLElement; destroy(): void } {
  const { puzzle } = game
  const total = pieceCount(puzzle)
  const session = new Session(game)
  const pieces = cutPieces(photo, puzzle)
  const life = new AbortController()
  const { signal } = life

  let selected = EMPTY
  let hoverCell = -1
  let cursor = 0
  let edgesOnly = false
  let drag: Drag | null = null
  let suppressClick = false
  let shownStatus: Status | null = null
  let saveWarned = false
  let dialog: AbortController | null = null
  let frame = 0

  // ---- Elements
  const time = h('b', { class: 'time' })
  const pauseBtn = h('button', { onclick: () => pause(), title: 'Pause (P)' }, 'Pause')
  const peekBtn = h('button', { onclick: peek, title: 'See the original for 10 seconds. The clock stops.' })
  const submitBtn = h('button', { class: 'primary', onclick: submit }, 'Submit')
  const progress = h('span', { class: 'progress' })
  const undoBtn = h('button', { onclick: () => session.undo() && changed(), title: 'Undo (Ctrl Z)' }, 'Undo')
  const redoBtn = h('button', { onclick: () => session.redo() && changed(), title: 'Redo (Ctrl Shift Z)' }, 'Redo')
  const takeBtn = h('button', { onclick: takeSelected, title: 'Return the selected piece to the tray (Delete)' }, 'To tray')
  const zoomOut = h('button', { onclick: () => zoom(view.zoom / 1.4), 'aria-label': 'Zoom out' }, '−')
  const zoomFit = h('button', { class: 'zoom', onclick: () => zoom(1), title: 'Fit to screen' })
  const zoomIn = h('button', { onclick: () => zoom(view.zoom * 1.4), 'aria-label': 'Zoom in' }, '+')
  const canvas = h('canvas', {
    id: 'board', tabindex: 0, role: 'application',
    'aria-label': 'Puzzle board. Arrow keys move, Enter picks up or places, Delete returns a piece to the tray.',
  })
  const live = h('p', { class: 'sr-only', 'aria-live': 'polite' })
  const trayCount = h('h2', {})
  const edgeBtn = h('button', { 'aria-pressed': 'false', onclick: toggleEdges }, 'Edges only')
  const shuffleBtn = h('button', { onclick: shuffle }, 'Shuffle')
  const trayList = h('div', { class: 'tiles' })
  const trayEmpty = h('p', { class: 'muted empty' })
  const tray = h('aside', { 'aria-label': 'Piece tray' },
    h('div', { class: 'trayhead' }, trayCount, edgeBtn, shuffleBtn),
    h('div', { class: 'traylist' }, trayList, trayEmpty),
  )
  const table = h('div', { class: 'table' },
    h('section', { class: 'workspace', 'aria-label': 'Puzzle' },
      h('div', { class: 'tools' }, progress, undoBtn, redoBtn, takeBtn, h('span', { class: 'zoomer' }, zoomOut, zoomFit, zoomIn)),
      canvas,
    ),
    tray,
  )
  const cover = h('div', { class: 'cover' })
  const peekClock = h('strong', { class: 'time' })
  const ghost = h('div', { class: 'ghost', hidden: true })
  const el = h('div', { class: 'game' },
    h('header', { class: 'top' },
      h('button', { onclick: () => { pause(); on.quit() }, title: 'Your progress is saved' }, 'Save and exit'),
      h('h1', {}, photoName(puzzle.imageId), h('small', { class: 'muted' }, ` ${difficultyFor(total)?.name}`)),
      h('nav', {}, time, pauseBtn, peekBtn, submitBtn),
    ),
    h('main', {}, table, cover),
    ghost, live,
  )

  const view = new BoardView(canvas, puzzle, pieces)
  const tiles = pieces.bitmaps.map((bitmap, id) => {
    const tile = h('button', { class: 'tile', 'data-piece': id, 'aria-label': `Piece ${id + 1}` })
    tile.append(bitmap)
    tile.addEventListener('click', (e) => {
      if (suppressClick || session.status !== 'playing') return
      select(selected === id ? EMPTY : id)
      // Keyboard activation: continue on the board, where the piece will be placed.
      if (e.detail === 0 && selected === id) {
        canvas.focus()
        say(`Piece ${id + 1} selected. Choose a cell.`)
      }
    })
    return tile
  })

  // ---- Rendering
  function draw() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => view.draw(game.board, { selected, hoverCell }))
  }
  function renderTray() {
    const onBoard = new Set(game.board)
    const left = game.order.filter((id) => !onBoard.has(id))
    const shown = edgesOnly ? left.filter((id) => isBorderCell(session.solution[id], puzzle)) : left
    trayList.replaceChildren(...shown.map((id) => tiles[id]))
    trayCount.textContent = `${left.length} left`
    trayEmpty.hidden = shown.length > 0
    trayEmpty.textContent = left.length ? 'No edge pieces left.' : 'Every piece is on the board.'
  }
  function sync() {
    const playing = session.status === 'playing'
    time.textContent = formatTime(game.ms)
    progress.textContent = `${session.placed} of ${total} placed`
    peekBtn.textContent = `Peek (${session.peeksLeft} left)`
    peekBtn.disabled = !playing || session.peeksLeft === 0
    pauseBtn.disabled = submitBtn.disabled = !playing
    undoBtn.disabled = !session.canUndo
    redoBtn.disabled = !session.canRedo
    takeBtn.disabled = !playing || !game.board.includes(selected) || selected === EMPTY
    zoomFit.textContent = `${Math.round(view.zoom * 100)}%`
    zoomOut.disabled = view.zoom <= 1
    tiles.forEach((t, id) => {
      t.classList.toggle('selected', id === selected)
      t.setAttribute('aria-pressed', String(id === selected))
    })
    if (session.status !== shownStatus) showStatus()
    draw()
  }
  /** Paused and peeking both hide the board and tray, so neither gives free thinking time. */
  function showStatus() {
    const { status } = session
    shownStatus = status
    const playing = status === 'playing'
    table.classList.toggle('covered', !playing)
    table.inert = !playing
    cover.hidden = playing
    cover.replaceChildren()
    if (status === 'paused') {
      const resume = h('button', { class: 'primary big', onclick: () => { session.resume(); sync(); canvas.focus() } },
        game.ms > 0 ? 'Resume' : 'Start')
      cover.append(
        h('h2', {}, game.ms > 0 ? 'Paused' : 'Ready?'),
        h('p', { class: 'muted' }, game.ms > 0 ? 'The clock is stopped and your progress is saved.' : 'Drag pieces onto the board, or tap a piece and then a cell.'),
        resume,
      )
      resume.focus()
    } else if (status === 'peeking') {
      const done = h('button', { onclick: () => { session.endPeek(); sync() } }, 'Back to puzzle')
      photo.alt = 'The original photo'
      photo.className = 'original'
      cover.append(h('p', { class: 'peekbar' }, 'Clock stopped. Closing in ', peekClock, done), photo)
      done.focus()
    }
  }
  function say(text: string) {
    live.textContent = text
  }

  // ---- Changes
  function save() {
    if (session.status === 'done') return
    if (!saveGame(game) && !saveWarned) {
      saveWarned = true
      toast('This browser is blocking storage, so progress will be lost if you leave.')
    }
  }
  function changed() {
    selected = EMPTY
    renderTray()
    sync()
    save()
    if (session.placed === total) toast('Every piece is on the board. Submit when you are happy with it.')
  }
  function select(piece: number) {
    selected = piece
    if (piece === EMPTY) hoverCell = -1
    sync()
  }
  function place(piece: number, cell: number) {
    if (session.place(piece, cell)) changed()
    else select(EMPTY)
  }
  function takeSelected() {
    if (selected !== EMPTY && session.take(selected)) changed()
  }
  function activate(cell: number) {
    if (cell < 0) select(EMPTY)
    else if (selected !== EMPTY) place(selected, cell)
    else select(game.board[cell])
  }
  function toggleEdges() {
    edgesOnly = !edgesOnly
    edgeBtn.setAttribute('aria-pressed', String(edgesOnly))
    renderTray()
  }
  function shuffle() {
    session.shuffleTray(createRng(randomSeed()))
    renderTray()
    save()
  }
  function zoom(value: number, x?: number, y?: number) {
    view.zoomTo(value, x, y)
    sync()
  }
  function pause() {
    dialog?.abort()
    cancelDrag()
    session.pause()
    selected = EMPTY
    sync()
    save()
  }
  function peek() {
    cancelDrag()
    if (!session.startPeek()) return
    save() // Saved as spent before the photo is shown.
    selected = EMPTY
    sync()
    tickClock()
  }
  async function submit() {
    if (dialog) return
    dialog = new AbortController()
    const empty = total - session.placed
    const ok = await confirmDialog(
      'Submit this puzzle?',
      empty ? `${empty} of ${total} cells are empty and will count as wrong. You cannot change it afterwards.` : 'You cannot change it afterwards.',
      'Submit',
      dialog.signal,
    )
    dialog = null
    if (!ok) return
    const result = session.submit()
    if (result) on.finish(result)
  }

  // ---- Pointer input: drag, or tap a piece and then a cell
  const touches = new Map<number, { x: number; y: number }>()
  const spread = () => {
    const [a, b] = [...touches.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  function cancelDrag() {
    drag = null
    hoverCell = -1
    ghost.hidden = true
    ghost.replaceChildren()
    tray.classList.remove('over')
    draw()
  }
  function overTray(x: number, y: number) {
    const r = tray.getBoundingClientRect()
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  function showGhost(piece: number) {
    const source = pieces.bitmaps[piece]
    const copy = h('canvas', { width: source.width, height: source.height })
    copy.getContext('2d')!.drawImage(source, 0, 0)
    copy.style.width = `${source.width * view.screenScale}px`
    ghost.replaceChildren(copy)
    ghost.hidden = false
  }

  el.addEventListener('pointerdown', (e) => {
    suppressClick = false
    if (session.status !== 'playing' || e.button !== 0) return
    const tile = (e.target as Element).closest<HTMLElement>('.tile')
    const onBoard = e.target === canvas
    if (onBoard) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      canvas.setPointerCapture(e.pointerId)
      if (touches.size === 2) return cancelDrag() // Second finger: pinch instead.
    }
    if (drag || (!tile && !onBoard)) return
    const cell = onBoard ? view.cellAt(e.clientX, e.clientY) : -1
    const piece = tile ? Number(tile.dataset.piece) : cell < 0 ? EMPTY : game.board[cell]
    drag = {
      pointer: e.pointerId, piece, cell, fromTray: Boolean(tile), pan: piece === EMPTY, active: false,
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
    }
  }, { signal })

  window.addEventListener('pointermove', (e) => {
    if (session.status !== 'playing') return
    const { clientX: x, clientY: y, pointerId } = e
    if (touches.has(pointerId)) {
      if (touches.size === 2) {
        const before = spread()
        touches.set(pointerId, { x, y })
        const after = spread()
        view.panBy(after.x - before.x, after.y - before.y)
        if (before.d > 0) zoom(view.zoom * (after.d / before.d), after.x, after.y)
        return
      }
      touches.set(pointerId, { x, y })
    }
    if (!drag) {
      const cell = selected !== EMPTY && e.pointerType === 'mouse' && e.target === canvas ? view.cellAt(x, y) : -1
      if (cell !== hoverCell) {
        hoverCell = cell
        draw()
      }
      return
    }
    if (pointerId !== drag.pointer) return
    if (!drag.active) {
      if (Math.hypot(x - drag.startX, y - drag.startY) < DRAG_THRESHOLD) return
      drag.active = true
      if (!drag.pan) {
        select(drag.piece)
        showGhost(drag.piece)
      }
    }
    if (drag.pan) {
      view.panBy(x - drag.x, y - drag.y)
      draw()
    } else {
      ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
      hoverCell = view.cellAt(x, y)
      tray.classList.toggle('over', !drag.fromTray && overTray(x, y))
      draw()
    }
    drag.x = x
    drag.y = y
  }, { signal })

  window.addEventListener('pointerup', (e) => {
    const pinched = touches.size === 2
    touches.delete(e.pointerId)
    if (pinched || !drag || e.pointerId !== drag.pointer) return
    const d = drag
    cancelDrag()
    if (session.status !== 'playing') return
    const cell = view.cellAt(e.clientX, e.clientY)
    if (d.active) {
      suppressClick = true
      if (d.pan) return
      if (cell >= 0) place(d.piece, cell)
      else if (!d.fromTray && overTray(e.clientX, e.clientY)) takeSelected()
      else select(EMPTY)
    } else if (!d.fromTray && cell === d.cell) activate(cell)
  }, { signal })

  window.addEventListener('pointercancel', (e) => {
    touches.delete(e.pointerId)
    if (drag?.pointer === e.pointerId) cancelDrag()
  }, { signal })

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    if (session.status === 'playing') zoom(view.zoom * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY)
  }, { passive: false, signal })

  // ---- Keyboard input
  canvas.addEventListener('blur', () => { hoverCell = -1; draw() }, { signal })
  canvas.addEventListener('keydown', (e) => {
    if (session.status !== 'playing') return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (step) {
      e.preventDefault()
      const col = Math.max(0, Math.min(puzzle.cols - 1, (cursor % puzzle.cols) + step[0]))
      const row = Math.max(0, Math.min(puzzle.rows - 1, Math.floor(cursor / puzzle.cols) + step[1]))
      cursor = hoverCell = row * puzzle.cols + col
      view.reveal(cursor)
      const piece = game.board[cursor]
      say(`Row ${row + 1}, column ${col + 1}, ${piece === EMPTY ? 'empty' : `piece ${piece + 1}`}`)
      draw()
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const held = selected
      activate(cursor)
      hoverCell = cursor
      say(held !== EMPTY ? `Piece ${held + 1} placed.` : selected !== EMPTY ? `Piece ${selected + 1} picked up.` : 'Empty cell.')
      draw()
    }
  }, { signal })
  window.addEventListener('keydown', (e) => {
    if (session.status !== 'playing' || dialog) return
    const k = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault()
      if (k === 'y' || e.shiftKey ? session.redo() : session.undo()) changed()
    } else if (e.ctrlKey || e.metaKey || e.altKey) return
    else if (k === 'escape') { cancelDrag(); select(EMPTY) }
    else if (k === 'delete' || k === 'backspace') takeSelected()
    else if (k === 'p') pause()
  }, { signal })

  // ---- Clock and lifecycle
  function tickClock() {
    session.tick()
    time.textContent = formatTime(game.ms)
    peekClock.textContent = `${Math.ceil(session.peekLeftMs / 1000)}s`
    if (session.status !== shownStatus) sync()
  }
  const clock = setInterval(tickClock, 100)
  const autosave = setInterval(() => session.status === 'playing' && save(), AUTOSAVE_MS)
  document.addEventListener('visibilitychange', () => document.hidden && pause(), { signal })
  window.addEventListener('pagehide', () => pause(), { signal })
  const resize = new ResizeObserver(() => { view.layout(); draw() })
  resize.observe(canvas)

  renderTray()
  sync()
  save()

  return {
    el,
    destroy() {
      life.abort()
      dialog?.abort()
      clearInterval(clock)
      clearInterval(autosave)
      cancelAnimationFrame(frame)
      resize.disconnect()
    },
  }
}
