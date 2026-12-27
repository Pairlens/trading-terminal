// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { HeldPayload } from '../use-switch-transition'

const okx = { from: 'okx' }
const kraken = { from: 'kraken' }

describe('HeldPayload', () => {
  test('shows the newest payload of a stream', () => {
    const held = new HeldPayload<object>('okx', 'BTC-USDT', null)
    held.read('okx', 'BTC-USDT', okx)
    expect(held.display).toBe(okx)
    expect(held.switching).toBe(false)
  })

  test('keeps the last book over a switch, and says so', () => {
    const held = new HeldPayload<object>('okx', 'BTC-USDT', okx)
    // The render that brings the new venue still carries the old book.
    held.read('kraken', 'BTC-USDT', okx)
    expect(held.switching).toBe(true)
    expect(held.marketChanged).toBe(true)
    held.read('kraken', 'BTC-USDT', null)
    expect(held.display).toBe(okx)
    expect(held.switching).toBe(true)
    held.read('kraken', 'BTC-USDT', kraken)
    expect(held.display).toBe(kraken)
    expect(held.switching).toBe(false)
    expect(held.drop()).toBe(false)
  })

  test('another pair on the same venue is a switch too', () => {
    const held = new HeldPayload<object>('okx', 'BTC-USDT', okx)
    held.read('okx', 'ETH-USDT', null)
    expect(held.switching).toBe(true)
    expect(held.marketChanged).toBe(false)
  })

  test('a venue that never answers does not keep another one on screen', () => {
    const held = new HeldPayload<object>('okx', 'BTC-USDT', okx)
    held.read('kraken', 'BTC-USDT', null)
    expect(held.drop()).toBe(true)
    expect(held.display).toBeNull()
    // Not even when the old book is handed over once more.
    held.read('kraken', 'BTC-USDT', okx)
    expect(held.display).toBeNull()
    held.read('kraken', 'BTC-USDT', kraken)
    expect(held.display).toBe(kraken)
  })

  test('nothing to dim on a cold start', () => {
    const held = new HeldPayload<object>('okx', 'BTC-USDT', null)
    held.read('kraken', 'BTC-USDT', null)
    expect(held.switching).toBe(false)
  })
})
