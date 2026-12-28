import type { Puzzle } from '../core/puzzle'
import { EMPTY } from '../core/scoring'
import { BOARD_WIDTH, pieceOrigin, type PieceSet } from './cutter'

export interface BoardMarks {
  selected: number
  hoverCell: number
}

const MAX_ZOOM = 5
const MARGIN = 8
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/** Draws the board and converts between screen and cells. Holds the view, not the game. */
export class BoardView {
  readonly canvas: HTMLCanvasElement
  zoom = 1
  private readonly puzzle: Puzzle
  private readonly pieces: PieceSet
  private readonly height: number
  private panX = 0
  private panY = 0
  private scale = 1
  private left = 0
  private top = 0

  constructor(canvas: HTMLCanvasElement, puzzle: Puzzle, pieces: PieceSet) {
    this.canvas = canvas
    this.puzzle = puzzle
    this.pieces = pieces
    this.height = pieces.cell * puzzle.rows
  }

  /** Screen pixels per board pixel. */
  get screenScale() {
    return this.scale
  }

  /** Recompute after a resize, zoom or pan. Keeps the board from being lost off screen. */
  layout(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas
    const fit = Math.min((w - MARGIN * 2) / BOARD_WIDTH, (h - MARGIN * 2) / this.height)
    this.scale = Math.max(0.01, fit * this.zoom)
    const bw = BOARD_WIDTH * this.scale
    const bh = this.height * this.scale
    const maxX = Math.max(0, (bw - w) / 2 + MARGIN)
    const maxY = Math.max(0, (bh - h) / 2 + MARGIN)
    this.panX = clamp(this.panX, -maxX, maxX)
    this.panY = clamp(this.panY, -maxY, maxY)
    this.left = (w - bw) / 2 + this.panX
    this.top = (h - bh) / 2 + this.panY
    const dpr = window.devicePixelRatio || 1
    const pw = Math.round(w * dpr)
    const ph = Math.round(h * dpr)
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw
      this.canvas.height = ph
    }
  }

  panBy(dx: number, dy: number): void {
    this.panX += dx
    this.panY += dy
    this.layout()
  }

  /** Zoom while keeping the given screen point still. Defaults to the centre. */
  zoomTo(zoom: number, clientX?: number, clientY?: number): void {
    const next = clamp(zoom, 1, MAX_ZOOM)
    const r = this.canvas.getBoundingClientRect()
    const x = clientX === undefined ? 0 : clientX - r.left - r.width / 2
    const y = clientY === undefined ? 0 : clientY - r.top - r.height / 2
    const ratio = next / this.zoom
    this.panX = x + (this.panX - x) * ratio
    this.panY = y + (this.panY - y) * ratio
    this.zoom = next
    this.layout()
  }

  cellAt(clientX: number, clientY: number): number {
    const r = this.canvas.getBoundingClientRect()
    if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) return -1
    const size = this.pieces.cell * this.scale
    const col = Math.floor((clientX - r.left - this.left) / size)
    const row = Math.floor((clientY - r.top - this.top) / size)
    const { cols, rows } = this.puzzle
    return col < 0 || row < 0 || col >= cols || row >= rows ? -1 : row * cols + col
  }

  /** Centre of a cell in page coordinates. */
  cellCentre(cell: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect()
    const size = this.pieces.cell * this.scale
    const { cols } = this.puzzle
    return {
      x: r.left + this.left + ((cell % cols) + 0.5) * size,
      y: r.top + this.top + (Math.floor(cell / cols) + 0.5) * size,
    }
  }

  /** Pan just enough to show a cell, for keyboard play. */
  reveal(cell: number): void {
    const { x, y } = this.cellCentre(cell)
    const r = this.canvas.getBoundingClientRect()
    const half = (this.pieces.cell * this.scale) / 2
    this.panBy(
      Math.max(0, r.left - (x - half)) - Math.max(0, x + half - r.right),
      Math.max(0, r.top - (y - half)) - Math.max(0, y + half - r.bottom),
    )
  }

  draw(board: readonly number[], marks: BoardMarks): void {
    const ctx = this.canvas.getContext('2d')!
    const { cols, rows } = this.puzzle
    const { cell, bitmaps } = this.pieces
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const s = this.scale * dpr
    ctx.setTransform(s, 0, 0, s, this.left * dpr, this.top * dpr)
    ctx.imageSmoothingQuality = 'high'

    ctx.fillStyle = '#262b3a'
    ctx.fillRect(0, 0, BOARD_WIDTH, this.height)

    // A plain grid. Drawing the real seams would let players match outlines instead of the picture.
    ctx.beginPath()
    for (let c = 0; c <= cols; c++) {
      ctx.moveTo(c * cell, 0)
      ctx.lineTo(c * cell, this.height)
    }
    for (let r = 0; r <= rows; r++) {
      ctx.moveTo(0, r * cell)
      ctx.lineTo(BOARD_WIDTH, r * cell)
    }
    ctx.lineWidth = 1 / this.scale
    ctx.strokeStyle = '#4a5269'
    ctx.stroke()

    board.forEach((piece, i) => {
      if (piece === EMPTY) return
      const { x, y } = pieceOrigin(this.pieces, cols, i)
      ctx.drawImage(bitmaps[piece], x, y)
    })

    const mark = (i: number, fill: string) => {
      if (i < 0) return
      const x = (i % cols) * cell
      const y = Math.floor(i / cols) * cell
      const w = 2.5 / this.scale
      ctx.fillStyle = fill
      ctx.fillRect(x, y, cell, cell)
      ctx.lineWidth = w
      ctx.strokeStyle = '#8cebd5'
      ctx.strokeRect(x + w / 2, y + w / 2, cell - w, cell - w)
    }
    mark(marks.hoverCell, '#8cebd530')
    if (marks.selected !== EMPTY) mark(board.indexOf(marks.selected), '#8cebd538')
  }
}
