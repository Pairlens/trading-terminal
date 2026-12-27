// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { afterPaint } from '../after-paint'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('afterPaint', () => {
  const had = globalThis.requestAnimationFrame
  let frames: Array<FrameRequestCallback> = []

  beforeEach(() => {
    frames = []
    globalThis.requestAnimationFrame = (callback) => frames.push(callback)
  })
  afterEach(() => {
    globalThis.requestAnimationFrame = had
  })

  test('waits for the frame, and runs after it once', async () => {
    let runs = 0
    afterPaint(() => runs++)
    expect(runs).toBe(0)
    frames[0](0)
    // Still inside the frame: the drawing comes first.
    expect(runs).toBe(0)
    await wait(5)
    expect(runs).toBe(1)
    await wait(150)
    expect(runs).toBe(1)
  })

  test('a page nobody sees gets there too', async () => {
    let runs = 0
    afterPaint(() => runs++)
    await wait(160)
    expect(runs).toBe(1)
  })

  test('can be called off', async () => {
    let runs = 0
    const cancel = afterPaint(() => runs++)
    frames[0](0)
    cancel()
    await wait(160)
    expect(runs).toBe(0)
  })
})
