type Mode = 'idle' | 'picking' | 'active'
type Axis = 'h' | 'v'

interface Guide {
  el: HTMLElement
  axis: Axis
  pos: number
  isCenter: boolean
  pair: Guide | null
}

interface State {
  mode: Mode
  centerX: number
  centerY: number
  guides: Guide[]
  root: HTMLDivElement | null
  highlight: HTMLDivElement | null
  banner: HTMLDivElement | null
  resizeObserver: ResizeObserver | null
  drag: DragState | null
}

interface DragState {
  guide: Guide
  startClientX: number
  startClientY: number
  startPos: number
  pairStartPos: number | null
  moved: boolean
}

const DRAG_THRESHOLD = 4

const state: State = {
  mode: 'idle',
  centerX: 0,
  centerY: 0,
  guides: [],
  root: null,
  highlight: null,
  banner: null,
  resizeObserver: null,
  drag: null,
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'toggle') toggle()
})

function toggle(): void {
  if (state.mode === 'idle') startPicking()
  else stop()
}

function startPicking(): void {
  ensureRoot()
  state.mode = 'picking'
  showBanner('要素をクリックして選択 / ESCでキャンセル')
  document.addEventListener('mousemove', onPickMove, true)
  document.addEventListener('click', onPickClick, true)
  document.addEventListener('keydown', onKeyDown, true)
}

function stop(): void {
  state.mode = 'idle'
  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  document.removeEventListener('keydown', onKeyDown, true)
  if (state.resizeObserver) {
    state.resizeObserver.disconnect()
    state.resizeObserver = null
  }
  state.guides.forEach((g) => g.el.remove())
  state.guides = []
  state.highlight?.remove()
  state.highlight = null
  state.banner?.remove()
  state.banner = null
  state.root?.remove()
  state.root = null
}

function ensureRoot(): void {
  if (state.root) return
  const root = document.createElement('div')
  root.className = 'ag-root'
  sizeRootToDocument(root)
  document.documentElement.appendChild(root)
  state.root = root

  const ro = new ResizeObserver(() => sizeRootToDocument(root))
  ro.observe(document.documentElement)
  ro.observe(document.body)
  state.resizeObserver = ro
}

function sizeRootToDocument(root: HTMLElement): void {
  const w = Math.max(
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  )
  const h = Math.max(
    document.documentElement.scrollHeight,
    document.documentElement.clientHeight,
  )
  root.style.width = `${w}px`
  root.style.height = `${h}px`
}

function showBanner(text: string): void {
  if (!state.banner) {
    const el = document.createElement('div')
    el.className = 'ag-banner'
    document.documentElement.appendChild(el)
    state.banner = el
  }
  state.banner.textContent = text
}

function isInsideOverlay(node: Node | null): boolean {
  return !!(
    node &&
    state.root &&
    (node === state.root || state.root.contains(node))
  )
}

function onPickMove(e: MouseEvent): void {
  if (state.mode !== 'picking') return
  const target = elementAtPointIgnoringOverlay(e.clientX, e.clientY)
  if (!target) {
    state.highlight?.remove()
    state.highlight = null
    return
  }
  drawHighlight(target)
}

function onPickClick(e: MouseEvent): void {
  if (state.mode !== 'picking') return
  e.preventDefault()
  e.stopPropagation()
  const target = elementAtPointIgnoringOverlay(e.clientX, e.clientY)
  if (!target) return
  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  state.mode = 'active'
  state.highlight?.remove()
  state.highlight = null
  selectElement(target)
  showBanner('補助線をクリック=分岐+対称線、ドラッグ=移動、ESC=終了')
}

function elementAtPointIgnoringOverlay(
  cx: number,
  cy: number,
): HTMLElement | null {
  if (!state.root) return null
  const prevPe = state.root.style.pointerEvents
  state.root.style.pointerEvents = 'none'
  const stack = document.elementsFromPoint(cx, cy)
  state.root.style.pointerEvents = prevPe
  for (const el of stack) {
    if (!isInsideOverlay(el) && el instanceof HTMLElement) return el
  }
  return null
}

function drawHighlight(el: HTMLElement): void {
  if (!state.root) return
  const rect = el.getBoundingClientRect()
  if (!state.highlight) {
    const h = document.createElement('div')
    h.className = 'ag-highlight'
    state.root.appendChild(h)
    state.highlight = h
  }
  state.highlight.style.left = `${rect.left + window.scrollX}px`
  state.highlight.style.top = `${rect.top + window.scrollY}px`
  state.highlight.style.width = `${rect.width}px`
  state.highlight.style.height = `${rect.height}px`
}

function selectElement(el: HTMLElement): void {
  const rect = el.getBoundingClientRect()
  state.centerX = rect.left + window.scrollX + rect.width / 2
  state.centerY = rect.top + window.scrollY + rect.height / 2
  addGuide('v', state.centerX, true, null)
  addGuide('h', state.centerY, true, null)
  drawCenterDot()
}

function drawCenterDot(): void {
  if (!state.root) return
  const dot = document.createElement('div')
  dot.className = 'ag-center-dot'
  dot.style.left = `${state.centerX}px`
  dot.style.top = `${state.centerY}px`
  state.root.appendChild(dot)
}

function addGuide(
  axis: Axis,
  pos: number,
  isCenter: boolean,
  pair: Guide | null,
): Guide {
  const el = document.createElement('div')
  el.className = `ag-guide ag-guide-${axis}`
  if (isCenter) el.classList.add('ag-guide-center')
  if (!isCenter && pair === null) el.classList.add('ag-guide-derived')

  applyGuidePosition(el, axis, pos)
  state.root!.appendChild(el)
  const guide: Guide = { el, axis, pos, isCenter, pair }
  state.guides.push(guide)
  el.addEventListener('mousedown', (e) => onGuideMouseDown(e, guide))
  return guide
}

function applyGuidePosition(el: HTMLElement, axis: Axis, pos: number): void {
  if (axis === 'v') el.style.left = `${pos}px`
  else el.style.top = `${pos}px`
}

function onGuideMouseDown(e: MouseEvent, guide: Guide): void {
  if (state.mode !== 'active') return
  e.preventDefault()
  e.stopPropagation()
  state.drag = {
    guide,
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPos: guide.pos,
    pairStartPos: guide.pair ? guide.pair.pos : null,
    moved: false,
  }
  document.addEventListener('mousemove', onDragMove, true)
  document.addEventListener('mouseup', onDragEnd, true)
}

function onDragMove(e: MouseEvent): void {
  const drag = state.drag
  if (!drag) return
  const dx = e.clientX - drag.startClientX
  const dy = e.clientY - drag.startClientY
  if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
  drag.moved = true
  const delta = drag.guide.axis === 'v' ? dx : dy
  const newPos = drag.startPos + delta
  drag.guide.pos = newPos
  applyGuidePosition(drag.guide.el, drag.guide.axis, newPos)

  if (drag.guide.pair && drag.pairStartPos !== null) {
    const pair = drag.guide.pair
    const center = drag.guide.axis === 'v' ? state.centerX : state.centerY
    const mirroredPos = 2 * center - newPos
    pair.pos = mirroredPos
    applyGuidePosition(pair.el, pair.axis, mirroredPos)
  }
}

function onDragEnd(e: MouseEvent): void {
  const drag = state.drag
  if (!drag) return
  document.removeEventListener('mousemove', onDragMove, true)
  document.removeEventListener('mouseup', onDragEnd, true)
  state.drag = null
  if (!drag.moved) onGuideClick(e, drag.guide)
}

function onGuideClick(e: MouseEvent, guide: Guide): void {
  const newAxis: Axis = guide.axis === 'v' ? 'h' : 'v'
  const clickPos =
    guide.axis === 'v'
      ? e.clientY + window.scrollY
      : e.clientX + window.scrollX
  const center = newAxis === 'v' ? state.centerX : state.centerY
  const mirrorPos = 2 * center - clickPos

  const a = addGuide(newAxis, clickPos, false, null)
  const b = addGuide(newAxis, mirrorPos, false, a)
  a.pair = b
  a.el.classList.remove('ag-guide-derived')
  b.el.classList.add('ag-guide-mirror')
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    stop()
  }
}
