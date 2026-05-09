import {
  type Axis,
  byAxis,
  coordOnAxis,
  documentSize,
  elementCenter,
  mirrorPosition,
  orthogonal,
  type Point,
} from './geometry'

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

type OverlayUi = {
  root: HTMLDivElement
  banner: HTMLDivElement
  resizeObserver: ResizeObserver
}

type AppState =
  | { tag: 'idle' }
  | {
      tag: 'picking'
      ui: OverlayUi
      highlight?: HTMLDivElement
    }
  | {
      tag: 'active'
      ui: OverlayUi
      center: Point
      guides: Guide[]
      drag?: DragState
    }

type ToggleMessage = { type: 'toggle' }

const DRAG_THRESHOLD = 4

const state: { current: AppState } = { current: { tag: 'idle' } }

const assertNever = (value: never): never => {
  throw new Error(`Unexpected app state: ${JSON.stringify(value)}`)
}

const isToggleMessage = (message: unknown): message is ToggleMessage => {
  if (typeof message !== 'object' || message === null) {
    return false
  }

  return (message as Record<string, unknown>).type === 'toggle'
}

const sizeRootToDocument = (root: HTMLElement): void => {
  const { width, height } = documentSize(document.documentElement)
  root.style.width = `${width}px`
  root.style.height = `${height}px`
}

const createOverlayUi = (): OverlayUi => {
  const root = document.createElement('div')
  root.className = 'ag-root'
  sizeRootToDocument(root)
  document.documentElement.appendChild(root)

  const banner = document.createElement('div')
  banner.className = 'ag-banner'
  document.documentElement.appendChild(banner)

  const resizeObserver = new ResizeObserver(() => {
    sizeRootToDocument(root)
  })
  resizeObserver.observe(document.documentElement)
  resizeObserver.observe(document.body)

  return { root, banner, resizeObserver }
}

const teardownOverlay = (ui: OverlayUi): void => {
  ui.resizeObserver.disconnect()
  ui.banner.remove()
  ui.root.remove()
}

const setBannerText = (ui: OverlayUi, text: string): void => {
  ui.banner.textContent = text
}

const isInsideOverlay = (root: HTMLElement, node: Node): boolean => {
  return node === root || root.contains(node)
}

const elementAtPointIgnoringOverlay = (
  root: HTMLElement,
  cx: number,
  cy: number,
): HTMLElement | undefined => {
  const prevPe = root.style.pointerEvents
  root.style.pointerEvents = 'none'
  const stack = document.elementsFromPoint(cx, cy)
  root.style.pointerEvents = prevPe

  const found = stack.find((el) => {
    return !isInsideOverlay(root, el) && el instanceof HTMLElement
  })

  if (found instanceof HTMLElement) {
    return found
  }

  return undefined
}

const ensureHighlight = (picking: {
  ui: OverlayUi
  highlight?: HTMLDivElement
}): HTMLDivElement => {
  if (picking.highlight) {
    return picking.highlight
  }

  const h = document.createElement('div')
  h.className = 'ag-highlight'
  picking.ui.root.appendChild(h)
  picking.highlight = h
  return h
}

const positionHighlight = (
  highlight: HTMLDivElement,
  el: HTMLElement,
): void => {
  const rect = el.getBoundingClientRect()
  highlight.style.left = `${rect.left + window.scrollX}px`
  highlight.style.top = `${rect.top + window.scrollY}px`
  highlight.style.width = `${rect.width}px`
  highlight.style.height = `${rect.height}px`
}

const drawCenterDot = (root: HTMLElement, center: Point): void => {
  const dot = document.createElement('div')
  dot.className = 'ag-center-dot'
  dot.style.left = `${center.x}px`
  dot.style.top = `${center.y}px`
  root.appendChild(dot)
}

const applyGuidePosition = (el: HTMLElement, axis: Axis, pos: number): void => {
  if (axis === 'v') {
    el.style.left = `${pos}px`
    return
  }

  el.style.top = `${pos}px`
}

const addGuide = (
  active: { ui: OverlayUi; guides: Guide[] },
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
  active.ui.root.appendChild(el)
  const guide: Guide = { el, axis, pos, isCenter, pair }
  active.guides = [...active.guides, guide]
  el.addEventListener('mousedown', (e) => {
    onGuideMouseDown(e, guide)
  })
  return guide
}

const onPickMove = (e: MouseEvent): void => {
  const cur = state.current
  if (cur.tag !== 'picking') {
    return
  }

  const target = elementAtPointIgnoringOverlay(
    cur.ui.root,
    e.clientX,
    e.clientY,
  )
  if (!target) {
    cur.highlight?.remove()
    cur.highlight = undefined
    return
  }

  const highlight = ensureHighlight(cur)
  positionHighlight(highlight, target)
}

const onPickClick = (e: MouseEvent): void => {
  const cur = state.current
  if (cur.tag !== 'picking') {
    return
  }

  e.preventDefault()
  e.stopPropagation()
  const target = elementAtPointIgnoringOverlay(
    cur.ui.root,
    e.clientX,
    e.clientY,
  )
  if (!target) {
    return
  }

  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  cur.highlight?.remove()

  const center = elementCenter(target.getBoundingClientRect(), {
    x: window.scrollX,
    y: window.scrollY,
  })
  const active: AppState = {
    tag: 'active',
    ui: cur.ui,
    center,
    guides: [],
  }
  state.current = active

  addGuide(active, 'v', center.x, true, undefined)
  addGuide(active, 'h', center.y, true, undefined)
  drawCenterDot(cur.ui.root, center)
  setBannerText(cur.ui, '補助線をクリック=分岐+対称線、ドラッグ=移動、ESC=終了')
}

const onGuideMouseDown = (e: MouseEvent, guide: Guide): void => {
  const cur = state.current
  if (cur.tag !== 'active') {
    return
  }

  e.preventDefault()
  e.stopPropagation()
  cur.drag = {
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
  const cur = state.current
  if (cur.tag !== 'active' || !cur.drag) {
    return
  }

  const drag = cur.drag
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
    const center = byAxis(drag.guide.axis, cur.center.x, cur.center.y)
    const mirroredPos = mirrorPosition(center, newPos)
    pair.pos = mirroredPos
    applyGuidePosition(pair.el, pair.axis, mirroredPos)
  }
}

const onDragEnd = (e: MouseEvent): void => {
  const cur = state.current
  if (cur.tag !== 'active' || !cur.drag) {
    return
  }

  const drag = cur.drag
  document.removeEventListener('mousemove', onDragMove, true)
  document.removeEventListener('mouseup', onDragEnd, true)
  cur.drag = undefined
  if (!drag.moved) {
    onGuideClick(e, drag.guide)
  }
}

const onGuideClick = (e: MouseEvent, guide: Guide): void => {
  const cur = state.current
  if (cur.tag !== 'active') {
    return
  }

  const newAxis = orthogonal(guide.axis)
  const clickPoint: Point = {
    x: e.clientX + window.scrollX,
    y: e.clientY + window.scrollY,
  }
  const clickPos = coordOnAxis(newAxis, clickPoint)
  const center = byAxis(newAxis, cur.center.x, cur.center.y)
  const mirrorPos = mirrorPosition(center, clickPos)

  const a = addGuide(cur, newAxis, clickPos, false, undefined)
  const b = addGuide(cur, newAxis, mirrorPos, false, a)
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
  if (state.current.tag !== 'idle') {
    return
  }

  const ui = createOverlayUi()
  state.current = { tag: 'picking', ui }
  setBannerText(ui, '要素をクリックして選択 / ESCでキャンセル')
  document.addEventListener('mousemove', onPickMove, true)
  document.addEventListener('click', onPickClick, true)
  document.addEventListener('keydown', onKeyDown, true)
}

const stop = (): void => {
  const cur = state.current
  document.removeEventListener('mousemove', onPickMove, true)
  document.removeEventListener('click', onPickClick, true)
  document.removeEventListener('keydown', onKeyDown, true)

  if (cur.tag === 'idle') {
    return
  }

  if (cur.tag === 'picking') {
    teardownOverlay(cur.ui)
    state.current = { tag: 'idle' }
    return
  }

  if (cur.tag === 'active') {
    if (cur.drag) {
      document.removeEventListener('mousemove', onDragMove, true)
      document.removeEventListener('mouseup', onDragEnd, true)
    }

    teardownOverlay(cur.ui)
    state.current = { tag: 'idle' }
    return
  }

  assertNever(cur)
}

const toggle = (): void => {
  if (state.current.tag === 'idle') {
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
