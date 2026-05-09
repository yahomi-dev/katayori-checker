export {}

type Mode = 'idle' | 'picking' | 'active'
type Axis = 'h' | 'v'

type Guide = {
  el: HTMLElement
  axis: Axis
  pos: number
  isCenter: boolean
  pair?: Guide
}

type DragState = {
  guide: Guide
  startClientX: number
  startClientY: number
  startPos: number
  pairStartPos?: number
  moved: boolean
}

type State = {
  mode: Mode
  centerX: number
  centerY: number
  guides: Guide[]
  root?: HTMLDivElement
  highlight?: HTMLDivElement
  banner?: HTMLDivElement
  resizeObserver?: ResizeObserver
  drag?: DragState
}

type ToggleMessage = { type: 'toggle' }

const DRAG_THRESHOLD = 4

const state: State = {
  mode: 'idle',
  centerX: 0,
  centerY: 0,
  guides: [],
}

const orthogonal = (axis: Axis): Axis => {
  if (axis === 'v') {
    return 'h'
  }

  return 'v'
}

const byAxis = <T>(axis: Axis, ifVertical: T, ifHorizontal: T): T => {
  if (axis === 'v') {
    return ifVertical
  }

  return ifHorizontal
}

const isToggleMessage = (message: unknown): message is ToggleMessage => {
  if (typeof message !== 'object' || message === null) {
    return false
  }

  return (message as Record<string, unknown>).type === 'toggle'
}

const isInsideOverlay = (node: Node): boolean => {
  if (!state.root) {
    return false
  }

  return node === state.root || state.root.contains(node)
}

const sizeRootToDocument = (root: HTMLElement): void => {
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

const ensureRoot = (): void => {
  if (state.root) {
    return
  }

  const root = document.createElement('div')
  root.className = 'ag-root'
  sizeRootToDocument(root)
  document.documentElement.appendChild(root)
  state.root = root

  const ro = new ResizeObserver(() => {
    sizeRootToDocument(root)
  })
  ro.observe(document.documentElement)
  ro.observe(document.body)
  state.resizeObserver = ro
}

const showBanner = (text: string): void => {
  if (!state.banner) {
    const el = document.createElement('div')
    el.className = 'ag-banner'
    document.documentElement.appendChild(el)
    state.banner = el
  }

  state.banner.textContent = text
}

const elementAtPointIgnoringOverlay = (
  cx: number,
  cy: number,
): HTMLElement | undefined => {
  if (!state.root) {
    return undefined
  }

  const prevPe = state.root.style.pointerEvents
  state.root.style.pointerEvents = 'none'
  const stack = document.elementsFromPoint(cx, cy)
  state.root.style.pointerEvents = prevPe

  const found = stack.find((el) => {
    return !isInsideOverlay(el) && el instanceof HTMLElement
  })

  if (found instanceof HTMLElement) {
    return found
  }

  return undefined
}

const drawHighlight = (el: HTMLElement): void => {
  if (!state.root) {
    return
  }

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

const drawCenterDot = (): void => {
  if (!state.root) {
    return
  }

  const dot = document.createElement('div')
  dot.className = 'ag-center-dot'
  dot.style.left = `${state.centerX}px`
  dot.style.top = `${state.centerY}px`
  state.root.appendChild(dot)
}

const applyGuidePosition = (el: HTMLElement, axis: Axis, pos: number): void => {
  if (axis === 'v') {
    el.style.left = `${pos}px`
    return
  }

  el.style.top = `${pos}px`
}

const addGuide = (
  axis: Axis,
  pos: number,
  isCenter: boolean,
  pair: Guide | undefined,
): Guide => {
  const el = document.createElement('div')
  el.className = `ag-guide ag-guide-${axis}`
  if (isCenter) {
    el.classList.add('ag-guide-center')
  }

  if (!isCenter && pair === undefined) {
    el.classList.add('ag-guide-derived')
  }

  applyGuidePosition(el, axis, pos)
  state.root!.appendChild(el)
  const guide: Guide = { el, axis, pos, isCenter, pair }
  state.guides = [...state.guides, guide]
  el.addEventListener('mousedown', (e) => {
    onGuideMouseDown(e, guide)
  })
  return guide
}

const selectElement = (el: HTMLElement): void => {
  const rect = el.getBoundingClientRect()
  state.centerX = rect.left + window.scrollX + rect.width / 2
  state.centerY = rect.top + window.scrollY + rect.height / 2
  addGuide('v', state.centerX, true, undefined)
  addGuide('h', state.centerY, true, undefined)
  drawCenterDot()
}

const onPickMove = (e: MouseEvent): void => {
  if (state.mode !== 'picking') {
    return
  }

  const target = elementAtPointIgnoringOverlay(e.clientX, e.clientY)
  if (!target) {
    state.highlight?.remove()
    state.highlight = undefined
    return
  }

  drawHighlight(target)
}

const onPickClick = (e: MouseEvent): void => {
  if (state.mode !== 'picking') {
    return
  }

  e.preventDefault()
  e.stopPropagation()
  const target = elementAtPointIgnoringOverlay(e.clientX, e.clientY)
  if (!target) {
    return
  }

  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  state.mode = 'active'
  state.highlight?.remove()
  state.highlight = undefined
  selectElement(target)
  showBanner('補助線をクリック=分岐+対称線、ドラッグ=移動、ESC=終了')
}

const onGuideMouseDown = (e: MouseEvent, guide: Guide): void => {
  if (state.mode !== 'active') {
    return
  }

  e.preventDefault()
  e.stopPropagation()
  state.drag = {
    guide,
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPos: guide.pos,
    pairStartPos: guide.pair?.pos,
    moved: false,
  }
  document.addEventListener('mousemove', onDragMove, true)
  document.addEventListener('mouseup', onDragEnd, true)
}

const onDragMove = (e: MouseEvent): void => {
  const drag = state.drag
  if (!drag) {
    return
  }

  const dx = e.clientX - drag.startClientX
  const dy = e.clientY - drag.startClientY
  if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
    return
  }

  drag.moved = true
  const delta = byAxis(drag.guide.axis, dx, dy)
  const newPos = drag.startPos + delta
  drag.guide.pos = newPos
  applyGuidePosition(drag.guide.el, drag.guide.axis, newPos)

  if (drag.guide.pair && drag.pairStartPos !== undefined) {
    const pair = drag.guide.pair
    const center = byAxis(drag.guide.axis, state.centerX, state.centerY)
    const mirroredPos = 2 * center - newPos
    pair.pos = mirroredPos
    applyGuidePosition(pair.el, pair.axis, mirroredPos)
  }
}

const onDragEnd = (e: MouseEvent): void => {
  const drag = state.drag
  if (!drag) {
    return
  }

  document.removeEventListener('mousemove', onDragMove, true)
  document.removeEventListener('mouseup', onDragEnd, true)
  state.drag = undefined
  if (!drag.moved) {
    onGuideClick(e, drag.guide)
  }
}

const onGuideClick = (e: MouseEvent, guide: Guide): void => {
  const newAxis = orthogonal(guide.axis)
  const clickPos = byAxis(
    guide.axis,
    e.clientY + window.scrollY,
    e.clientX + window.scrollX,
  )
  const center = byAxis(newAxis, state.centerX, state.centerY)
  const mirrorPos = 2 * center - clickPos

  const a = addGuide(newAxis, clickPos, false, undefined)
  const b = addGuide(newAxis, mirrorPos, false, a)
  a.pair = b
  a.el.classList.remove('ag-guide-derived')
  b.el.classList.add('ag-guide-mirror')
}

const onKeyDown = (e: KeyboardEvent): void => {
  if (e.key === 'Escape') {
    e.preventDefault()
    stop()
  }
}

const startPicking = (): void => {
  ensureRoot()
  state.mode = 'picking'
  showBanner('要素をクリックして選択 / ESCでキャンセル')
  document.addEventListener('mousemove', onPickMove, true)
  document.addEventListener('click', onPickClick, true)
  document.addEventListener('keydown', onKeyDown, true)
}

const stop = (): void => {
  state.mode = 'idle'
  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  document.removeEventListener('keydown', onKeyDown, true)
  if (state.resizeObserver) {
    state.resizeObserver.disconnect()
    state.resizeObserver = undefined
  }

  state.banner?.remove()
  state.banner = undefined
  state.root?.remove()
  state.root = undefined
  state.guides = []
  state.highlight = undefined
}

const toggle = (): void => {
  if (state.mode === 'idle') {
    startPicking()
    return
  }

  stop()
}

chrome.runtime.onMessage.addListener((msg: unknown) => {
  if (isToggleMessage(msg)) {
    toggle()
  }
})
