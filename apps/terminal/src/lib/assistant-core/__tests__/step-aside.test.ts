// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { asidePosition } from '../step-aside'

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

describe('the window steps aside for what it points at', () => {
  const frame = box(68, 150, 420, 600)

  test('it stays when it only covers a corner', () => {
    expect(asidePosition(frame, box(60, 50, 1040, 660), 1440)).toBeNull()
  })

  test('it goes to the right of a narrow panel it covers', () => {
    expect(asidePosition(frame, box(68, 50, 500, 800), 1440)).toEqual({
      x: 582,
      y: 150,
    })
  })

  test('and to the left when there is no room on the right', () => {
    const right = box(1000, 150, 420, 600)
    expect(asidePosition(right, box(900, 50, 530, 700), 1440)).toEqual({
      x: 466,
      y: 150,
    })
  })

  test('it stays when neither side has room', () => {
    expect(asidePosition(frame, box(60, 50, 700, 700), 800)).toBeNull()
  })
})
