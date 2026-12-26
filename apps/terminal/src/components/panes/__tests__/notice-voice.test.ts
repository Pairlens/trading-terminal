// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { createNoticeRoom } from '../notice-voice'

describe('which panel carries the button', () => {
  test('a panel that always speaks wins over the ones that would rather not', () => {
    const room = createNoticeRoom()
    room.join('account', 'balances', false)
    expect(room.speaker('account')).toBe('balances')
    const leave = room.join('account', 'chart', true)
    expect(room.speaker('account')).toBe('chart')
    leave()
    expect(room.speaker('account')).toBe('balances')
  })

  test('with only quiet panels, the first one speaks for the rest', () => {
    const room = createNoticeRoom()
    const leave = room.join('account', 'positions', false)
    room.join('account', 'portfolio', false)
    expect(room.speaker('account')).toBe('positions')
    // Closing it hands the button on: the board is never left without one.
    leave()
    expect(room.speaker('account')).toBe('portfolio')
  })

  test('panels waiting for different things do not hush each other', () => {
    const room = createNoticeRoom()
    room.join('alpaca', 'session', true)
    room.join('okx', 'margin', false)
    expect(room.speaker('okx')).toBe('margin')
  })

  test('nobody speaks once every notice is gone, and listeners are told', () => {
    const room = createNoticeRoom()
    let told = 0
    const stop = room.subscribe(() => told++)
    const leave = room.join('account', 'chart', true)
    leave()
    expect(room.speaker('account')).toBeNull()
    expect(told).toBe(2)
    stop()
    room.join('account', 'chart', true)
    expect(told).toBe(2)
  })
})
