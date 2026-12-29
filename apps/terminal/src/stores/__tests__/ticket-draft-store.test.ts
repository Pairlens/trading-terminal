// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  ticketFields,
  ticketKey,
  useTicketDraftStore,
} from '../ticket-draft-store'
import type { TicketDraft } from '../ticket-draft-store'

const size = { amount: 7_246.789, units: 0.146_392 }
const plan = { side: 'buy' as const, ...size }
const draft: TicketDraft = {
  market: 'okx',
  pairKey: 'BTC-USDT',
  side: 'buy',
  size,
  price: null,
  at: Date.now(),
}

describe('ticketFields', () => {
  it('buys in money and sells in the coin', () => {
    expect(ticketFields(plan, null)).toEqual({
      size: '7246.78',
      unit: 'quote',
    })
    expect(ticketFields({ ...plan, side: 'sell' }, null)).toEqual({
      size: '0.146392',
      unit: 'base',
    })
  })

  it('counts contracts, and never rounds up into more risk', () => {
    expect(ticketFields(plan, 0.01)).toEqual({ size: '14.6' })
    expect(ticketFields(plan, 0.0001)).toEqual({ size: '1463' })
    // One contract is one whole coin.
    expect(ticketFields(plan, 1)).toEqual({ size: '0.146' })
  })

  it('writes small amounts out in full', () => {
    expect(ticketFields({ ...plan, amount: 0.000_012_345 }, null).size).toBe(
      '0.00001234',
    )
  })
})

describe('the way to the ticket', () => {
  const okx = ticketKey('okx', 'BTC-USDT')
  beforeEach(() => useTicketDraftStore.setState({ draft: null, open: [] }))

  it('is only for the ticket of that pair, and only once', () => {
    const { put, take } = useTicketDraftStore.getState()
    put({ ...draft, at: Date.now() })
    expect(take(ticketKey('okx', 'ETH-USDT'))).toBeNull()
    expect(take(ticketKey('kraken', 'BTC-USDT'))).toBeNull()
    expect(take(okx)?.size).toEqual(size)
    expect(take(okx)).toBeNull()
  })

  it('forgets an amount worked out from an old price', () => {
    const { put, take } = useTicketDraftStore.getState()
    put({ ...draft, at: Date.now() - 10 * 60_000 })
    expect(take(okx)).toBeNull()
    expect(useTicketDraftStore.getState().draft).toBeNull()
  })

  it('knows which tickets are on the board', () => {
    const { arrive } = useTicketDraftStore.getState()
    const leave = arrive(okx)
    arrive(okx)
    leave()
    expect(useTicketDraftStore.getState().open).toEqual([okx])
  })
})
