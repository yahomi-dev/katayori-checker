export type Axis = 'h' | 'v'

export type Point = {
  x: number
  y: number
}

export type Size = {
  width: number
  height: number
}

export type Rect = {
  left: number
  top: number
  width: number
  height: number
}

export type DocumentMetrics = {
  scrollWidth: number
  clientWidth: number
  scrollHeight: number
  clientHeight: number
}

export const byAxis = <T>(axis: Axis, ifVertical: T, ifHorizontal: T): T => {
  if (axis === 'v') {
    return ifVertical
  }

  return ifHorizontal
}

export const orthogonal = (axis: Axis): Axis => {
  return byAxis(axis, 'h', 'v')
}

export const coordOnAxis = (axis: Axis, point: Point): number => {
  return byAxis(axis, point.x, point.y)
}

export const mirrorPosition = (center: number, pos: number): number => {
  return 2 * center - pos
}

export const elementCenter = (rect: Rect, scroll: Point): Point => {
  return {
    x: rect.left + scroll.x + rect.width / 2,
    y: rect.top + scroll.y + rect.height / 2,
  }
}

export const documentSize = (metrics: DocumentMetrics): Size => {
  return {
    width: Math.max(metrics.scrollWidth, metrics.clientWidth),
    height: Math.max(metrics.scrollHeight, metrics.clientHeight),
  }
}
