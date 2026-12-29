// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When a slide is an order. The button lives on frames and pointer events, so
 * both are driven by hand here: no frame runs unless the test asks for one.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { createOrderButtonMotion } from '../order-button/order-button-motion'

const WIDTH = 370
/** The handle's way from one end to the other. */
const TRACK = WIDTH - 78

type Listener = (event: Record<string, unknown>) => void

function target() {
  const listeners = new Map<string, Set<Listener>>()
  return {
    addEventListener: (type: string, listener: Listener) =>
      listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)),
    removeEventListener: (type: string, listener: Listener) =>
      listeners.get(type)?.delete(listener),
    fire: (type: string, event: Record<string, unknown> = {}) => {
      for (const listener of [...(listeners.get(type) ?? [])]) {
        listener({ type, button: 0, preventDefault: () => {}, ...event })
      }
    },
  }
}

const real = {
  window: globalThis.window,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
}
let page: ReturnType<typeof target>
let nextFrame: ((now: number) => void) | null

beforeEach(() => {
  page = target()
  nextFrame = null
  Object.assign(globalThis, {
    window: page,
    requestAnimationFrame: (run: (now: number) => void) => {
      nextFrame = run
      return 1
    },
    cancelAnimationFrame: () => {
      nextFrame = null
    },
  })
})

afterEach(() => {
  Object.assign(globalThis, real)
})

function drawFrame() {
  const run = nextFrame
  nextFrame = null
  run?.(performance.now())
}

function slideButton() {
  let orders = 0
  const keyed: Array<boolean> = []
  const button = {
    ...target(),
    dataset: {},
    style: {},
    offsetWidth: WIDTH,
    getBoundingClientRect: () => ({ width: WIDTH }),
    querySelector: () => null,
    querySelectorAll: () => [],
    getAnimations: () => [],
    focus: () => {},
  }
  const motion = createOrderButtonMotion(() => ({
    gesture: 'slide',
    holdMs: 700,
    disabled: false,
    onFull: (byKey) => {
      orders++
      keyed.push(byKey)
    },
    onHold: () => {},
    onTip: () => {},
    onDone: () => {},
  }))
  const detach = motion.attach(button as unknown as HTMLButtonElement)
  return {
    motion,
    detach,
    keyed: () => keyed,
    press: (pointerId = 1) =>
      button.fire('pointerdown', { pointerId, clientX: 40 }),
    /** How far across, 0 to 1. */
    move: (share: number, pointerId = 1) =>
      page.fire('pointermove', { pointerId, clientX: 40 + TRACK * share }),
    lift: (pointerId = 1) => page.fire('pointerup', { pointerId }),
    cancel: () => page.fire('pointercancel', { pointerId: 1 }),
    orders: () => orders,
  }
}

describe('sliding an order across', () => {
  test('it leaves when the handle arrives, once', () => {
    const slide = slideButton()
    slide.press()
    slide.move(1)
    drawFrame()
    expect(slide.orders()).toBe(1)
    slide.lift()
    expect(slide.orders()).toBe(1)
  })

  test('a slide quicker than a frame counts too', () => {
    const slide = slideButton()
    slide.press()
    slide.move(0.5)
    slide.move(1)
    slide.lift()
    drawFrame()
    expect(slide.orders()).toBe(1)
  })

  test('letting go before the end sends nothing', () => {
    const slide = slideButton()
    slide.press()
    slide.move(0.9)
    slide.lift()
    drawFrame()
    expect(slide.orders()).toBe(0)
  })

  test('going back before letting go sends nothing', () => {
    const slide = slideButton()
    slide.press()
    slide.move(1)
    slide.move(0.4)
    slide.lift()
    drawFrame()
    expect(slide.orders()).toBe(0)
  })

  test('a gesture the phone took over sends nothing', () => {
    const slide = slideButton()
    slide.press()
    slide.move(1)
    slide.cancel()
    drawFrame()
    expect(slide.orders()).toBe(0)
  })

  test('another finger on the screen does not move it', () => {
    const slide = slideButton()
    slide.press()
    slide.move(1, 2)
    drawFrame()
    slide.lift(2)
    drawFrame()
    expect(slide.orders()).toBe(0)
    // The first one still holds it.
    slide.move(1)
    drawFrame()
    expect(slide.orders()).toBe(1)
  })
})

describe('sending with a key', () => {
  test('a press is an order, and says a key sent it', () => {
    const { motion, keyed } = slideButton()
    expect(motion.press()).toBe(true)
    expect(keyed()).toEqual([true])
  })

  test('the next key waits until the exchange has answered', () => {
    const { motion, orders } = slideButton()
    motion.press()
    expect(motion.press()).toBe(false)
    motion.settle('placed')
    expect(motion.press()).toBe(true)
    expect(orders()).toBe(2)
  })

  test('a key in the middle of a slide sends nothing', () => {
    const slide = slideButton()
    slide.press()
    slide.move(0.5)
    expect(slide.motion.press()).toBe(false)
    expect(slide.orders()).toBe(0)
  })

  // The ticket empties itself when the finish has played. Until then the
  // amount of the order that just left is still in it.
  test('after an order by hand a key waits for the ticket to clear', () => {
    const slide = slideButton()
    slide.press()
    slide.move(1)
    slide.lift()
    slide.motion.settle('placed')
    expect(slide.motion.press()).toBe(false)
    slide.motion.reset()
    expect(slide.motion.press()).toBe(true)
    expect(slide.keyed()).toEqual([false, true])
  })
})
