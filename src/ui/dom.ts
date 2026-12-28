type Child = Node | string | null | false | undefined
type Props = Record<string, unknown>

/** Small element builder. Text children are never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  el.append(...children.filter((c): c is Node | string => c !== null && c !== false && c !== undefined))
  return el
}

export function formatTime(ms: number): string {
  const t = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(t / 3600)
  return `${hours ? `${hours}:` : ''}${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`
}

export const formatPercent = (ratio: number): string =>
  ratio === 0 || ratio === 1 ? `${ratio * 100}%` : `${(Math.floor(ratio * 1000) / 10).toFixed(1)}%`

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(message: string): void {
  let el = document.getElementById('toast')
  if (!el) {
    el = h('div', { id: 'toast', role: 'status' })
    document.body.append(el)
  }
  el.textContent = message
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), 5000)
}

/** Resolves true only if the player confirms. Aborting the signal counts as cancelling. */
export function confirmDialog(title: string, text: string, confirm: string, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = h('dialog', { 'aria-labelledby': 'dialog-title' })
    const close = (ok: boolean) => {
      signal?.removeEventListener('abort', cancel)
      dialog.close()
      dialog.remove()
      resolve(ok)
    }
    const cancel = () => close(false)
    dialog.append(
      h('h2', { id: 'dialog-title' }, title),
      h('p', {}, text),
      h('div', { class: 'actions' },
        h('button', { onclick: cancel }, 'Cancel'),
        h('button', { class: 'primary', onclick: () => close(true) }, confirm),
      ),
    )
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault()
      cancel()
    })
    signal?.addEventListener('abort', cancel)
    document.body.append(dialog)
    dialog.showModal()
  })
}
