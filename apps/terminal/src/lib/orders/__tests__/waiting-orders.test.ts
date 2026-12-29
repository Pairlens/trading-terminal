// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { followSent, justSent, waitingOrders } from '../waiting-orders'
import type { OrderEvent } from '@/stores/order-events-store'

const order = (
  orderId: string,
  rest: Partial<OrderEvent> = {},
): OrderEvent => ({
  orderId,
  market: 'okx',
  pair: 'BTC-USDT',
  side: 'buy',
  type: 'limit',
  size: '1',
  price: '50000',
  fillSize: '0',
  avgPrice: '0',
  mode: 'paper',
  status: 'live',
  fee: '0',
  feeCcy: '',
  ts: 1,
  account: { credentialId: 'mine' },
  ...rest,
})
const here = { market: 'okx', pair: 'BTC-USDT', accountId: 'mine' }
const ids = (events: Array<OrderEvent>, on = here) =>
  waitingOrders(events, on).toCancel.map(({ orderId }) => orderId)

describe('what "cancel waiting orders" cancels', () => {
  it('what waits, wholly or in part', () => {
    expect(
      ids([
        order('waits'),
        order('half', { status: 'partially_filled' }),
        order('done', { status: 'filled' }),
        order('gone', { status: 'cancelled' }),
        order('refused', { status: 'failed' }),
      ]),
    ).toEqual(['waits', 'half'])
  })

  it('nothing of another pair, exchange or account', () => {
    expect(
      ids([
        order('pair', { pair: 'ETH-USDT' }),
        order('futures', { market: 'okx-futures' }),
        order('account', { account: { credentialId: 'other' } }),
        order('nobody', { account: undefined }),
      ]),
    ).toEqual([])
    expect(
      ids([order('mine', { account: { walletId: 'purse' } })], {
        ...here,
        accountId: 'purse',
      }),
    ).toEqual(['mine'])
  })

  it('never a stop loss, nor what takes one with it', () => {
    const { toCancel, staying } = waitingOrders(
      [
        order('entry'),
        order('stop', { triggerOrder: true, triggerPrice: '49000' }),
        order('target of a pair', { side: 'sell', pairedWithStop: true }),
      ],
      here,
    )
    expect(toCancel.map(({ orderId }) => orderId)).toEqual(['entry'])
    expect(staying).toBe(2)
  })
})

// An exchange says "there is a new order" after it said "taken". Pressed in
// between, the key used to answer that nothing was waiting.
describe('an order nobody has told us about yet', () => {
  const at = (pair: string) => ({ ...here, pair })
  const taken = (orderId: string) => Promise.resolve({ success: true, orderId })

  it('is waited for while it is still on its way', async () => {
    let answer = (_: { success: boolean; orderId?: string }) => {}
    const way = new Promise<{ success: boolean; orderId?: string }>(
      (resolve) => (answer = resolve),
    )
    expect(followSent(at('A-USDT'), way)).toBe(way)
    const ids = justSent(at('A-USDT'), () => [])
    answer({ success: true, orderId: 'new' })
    expect(await ids).toEqual(['new'])
  })

  it('counts until the exchange says it is over', async () => {
    await followSent(at('B-USDT'), taken('one'))
    await followSent(at('B-USDT'), taken('two'))
    const known = [order('one', { status: 'filled' }), order('two')]
    expect(await justSent(at('B-USDT'), () => known)).toEqual(['two'])
  })

  it('is nothing when it was refused, or never got there', async () => {
    await followSent(at('C-USDT'), Promise.resolve({ success: false }))
    await followSent(at('C-USDT'), Promise.reject(new Error('no net'))).catch(
      () => {},
    )
    expect(await justSent(at('C-USDT'), () => [])).toEqual([])
  })

  it('belongs to its own pair and account, and nobody waits without one', () => {
    void followSent(at('D-USDT'), taken('mine'))
    expect(justSent(at('E-USDT'), () => [])).toBeNull()
    expect(
      justSent({ ...at('D-USDT'), accountId: 'other' }, () => []),
    ).toBeNull()
  })
})
