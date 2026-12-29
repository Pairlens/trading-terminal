// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import {
  NO_EXITS,
  exitsPlan,
  exitsWay,
  hasExits,
  orderExits,
  resultAt,
  sentOrder,
  wrongExits,
} from '../ticket-exits'

type Venue = Parameters<typeof exitsWay>[0]
const venue = (rest: Partial<Venue> = {}): Venue => ({
  assetClasses: ['crypto-spot'],
  triggerOrders: true,
  ...rest,
})

describe('how the exits reach the exchange', () => {
  const both = (one: Venue, amountIn: 'base' | 'quote' = 'base') => [
    exitsWay(one, 'market', amountIn),
    exitsWay(one, 'limit', amountIn),
  ]

  it('with the order where the exchange takes them', () => {
    expect(both(venue({ exitsOnOrder: true }))).toEqual([
      'together',
      'together',
    ])
    expect(both(venue({ exitsOnOrder: 'limit' }))).toEqual([
      'after',
      'together',
    ])
  })

  // OKX takes them along with a purchase for 600 and not with one of 0.01 BTC.
  it('with a market order for money, where it is only that', () => {
    const okx = venue({ exitsOnOrder: 'limit-or-money' })
    expect(both(okx, 'quote')).toEqual(['together', 'together'])
    expect(both(okx, 'base')).toEqual(['after', 'together'])
  })

  it('right after a market order elsewhere, and never after a limit order', () => {
    expect(both(venue())).toEqual(['after', 'market-only'])
  })

  it('not at all where nothing can wait for a price', () => {
    for (const one of [
      venue({ triggerOrders: false }),
      venue({ walletChain: 'solana' }),
      venue({ assetClasses: ['stocks'] }),
    ]) {
      expect(both(one)).toEqual(['never', 'never'])
    }
  })
})

it('leaves out the one nobody asked for', () => {
  expect(hasExits(NO_EXITS)).toBe(false)
  expect(hasExits({ target: '', stop: '57000' })).toBe(true)
  expect(orderExits({ target: '', stop: '57000' })).toEqual({
    stopPrice: '57000',
  })
  expect(orderExits({ target: '63000', stop: '57000' })).toEqual({
    stopPrice: '57000',
    targetPrice: '63000',
  })
})

describe('an exit on the wrong side', () => {
  const right = { target: false, stop: false }

  it('of the price of the order', () => {
    const buy = { target: '63000', stop: '57000' }
    expect(wrongExits(buy, 'buy', 60000)).toEqual(right)
    expect(wrongExits(buy, 'buy', 64000)).toEqual({ target: true, stop: false })
    expect(wrongExits(buy, 'buy', 56000)).toEqual({ target: false, stop: true })
    expect(wrongExits(buy, 'sell', 60000)).toEqual({ target: true, stop: true })
  })

  it('of the other one, while there is no price', () => {
    const buy = { target: '63000', stop: '57000' }
    expect(wrongExits(buy, 'buy', null)).toEqual(right)
    expect(wrongExits(buy, 'sell', null).stop).toBe(true)
  })

  it('is one that is no price', () => {
    for (const typed of ['0', '.', '-5']) {
      expect(wrongExits({ target: typed, stop: typed }, 'buy', 60000)).toEqual({
        target: true,
        stop: true,
      })
    }
    expect(wrongExits(NO_EXITS, 'buy', 60000)).toEqual(right)
  })
})

it('counts what it comes to, for both sides', () => {
  expect(resultAt('49800', 'buy', 48900, 0.1)).toBeCloseTo(90)
  expect(resultAt('48600', 'buy', 48900, 0.1)).toBeCloseTo(-30)
  expect(resultAt('48600', 'sell', 48900, 0.1)).toBeCloseTo(30)
  expect(resultAt('', 'buy', 48900, 0.1)).toBeNull()
  expect(resultAt('49800', 'buy', null, 0.1)).toBeNull()
  expect(resultAt('49800', 'buy', 48900, 0)).toBeNull()
})

describe('the plan of an exchange that takes them one by one', () => {
  it('places the stop loss before the take profit', () => {
    const { steps, edges } = exitsPlan({ target: '63000', stop: '57000' }, 'x')
    expect(steps.map(({ type }) => type)).toEqual([
      'trigger',
      'market-order',
      'stop-loss',
      'take-profit',
    ])
    expect(edges.filter(({ source }) => source === 'order')).toHaveLength(2)
  })

  it('has only what was asked for', () => {
    const { steps } = exitsPlan({ target: '', stop: '57000' }, 'x')
    expect(steps.map(({ type }) => type)).toEqual([
      'trigger',
      'market-order',
      'stop-loss',
    ])
  })

  it('knows that the order went when an exit did not', () => {
    const step = (stepId: string, status: 'executed' | 'failed') => ({
      stepId,
      stepType: stepId,
      stepLabel: stepId,
      status,
      timestamp: 0,
    })
    expect(
      sentOrder({
        results: [step('order', 'executed'), step('stop-loss', 'failed')],
      }),
    ).toBe(true)
    expect(sentOrder({ results: [step('order', 'failed')] })).toBe(false)
  })
})
