import { describe, expect, test } from 'vitest'
import {
  byAxis,
  coordOnAxis,
  documentSize,
  elementCenter,
  mirrorPosition,
  orthogonal,
} from './geometry'

describe('byAxis', () => {
  test('returns the vertical-side value for axis "v"', () => {
    expect(byAxis('v', 'left', 'right')).toBe('left')
  })

  test('returns the horizontal-side value for axis "h"', () => {
    expect(byAxis('h', 'left', 'right')).toBe('right')
  })

  test('preserves the value type', () => {
    expect(byAxis('v', 1, 2)).toBe(1)
    expect(byAxis('h', 1, 2)).toBe(2)
  })
})

describe('orthogonal', () => {
  test('v becomes h', () => {
    expect(orthogonal('v')).toBe('h')
  })

  test('h becomes v', () => {
    expect(orthogonal('h')).toBe('v')
  })

  test('applying twice returns the original', () => {
    expect(orthogonal(orthogonal('v'))).toBe('v')
    expect(orthogonal(orthogonal('h'))).toBe('h')
  })
})

describe('coordOnAxis', () => {
  test('vertical axis varies along x', () => {
    expect(coordOnAxis('v', { x: 10, y: 20 })).toBe(10)
  })

  test('horizontal axis varies along y', () => {
    expect(coordOnAxis('h', { x: 10, y: 20 })).toBe(20)
  })
})

describe('mirrorPosition', () => {
  test('reflects pos across center', () => {
    expect(mirrorPosition(100, 80)).toBe(120)
    expect(mirrorPosition(100, 120)).toBe(80)
  })

  test('returns center when pos equals center', () => {
    expect(mirrorPosition(50, 50)).toBe(50)
  })

  test('handles negative results', () => {
    expect(mirrorPosition(0, 10)).toBe(-10)
  })

  test('is involutive: f(c, f(c, x)) === x', () => {
    const center = 75
    const original = 200
    expect(mirrorPosition(center, mirrorPosition(center, original))).toBe(
      original,
    )
  })
})

describe('elementCenter', () => {
  test('returns the document-space center of a rect', () => {
    const rect = { left: 100, top: 50, width: 80, height: 40 }
    const scroll = { x: 20, y: 10 }
    expect(elementCenter(rect, scroll)).toEqual({
      x: 100 + 20 + 80 / 2,
      y: 50 + 10 + 40 / 2,
    })
  })

  test('without scroll returns the viewport center', () => {
    const rect = { left: 0, top: 0, width: 100, height: 100 }
    const scroll = { x: 0, y: 0 }
    expect(elementCenter(rect, scroll)).toEqual({ x: 50, y: 50 })
  })
})

describe('documentSize', () => {
  test('takes the max of scroll and client for both dimensions', () => {
    expect(
      documentSize({
        scrollWidth: 1200,
        clientWidth: 800,
        scrollHeight: 2000,
        clientHeight: 600,
      }),
    ).toEqual({ width: 1200, height: 2000 })
  })

  test('uses client when scroll is smaller', () => {
    expect(
      documentSize({
        scrollWidth: 500,
        clientWidth: 800,
        scrollHeight: 400,
        clientHeight: 600,
      }),
    ).toEqual({ width: 800, height: 600 })
  })
})
