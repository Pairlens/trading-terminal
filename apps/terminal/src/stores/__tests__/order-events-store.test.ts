// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  cancelParams,
  getOrderEvents,
  upsertOrderEvent,
} from '../order-events-store'
import type { OrderEvent } from '../order-events-store'

function resting(orderId: string, more: Partial<OrderEvent> = {}): OrderEvent {
  return {
    orderId,
    market: 'kraken',
    pair: 'BTC-USD',
    side: 'buy',
    type: 'limit',
    size: '1',
    price: '40000',
    fillSize: '0',
    avgPrice: '0',
    mode: 'live',
    status: 'live',
    fee: '0',
    feeCcy: '',
    ts: 1,
    ...more,
  }
}

describe('cancelling an order', () => {
  test('goes to the account that holds it, not to the first on the exchange', () => {
    upsertOrderEvent(
      resting('paper-1', {
        mode: 'paper',
        account: { credentialId: 'cred-paper' },
      }),
    )
    upsertOrderEvent(
      resting('live-1', { account: { credentialId: 'cred-live' } }),
    )

    expect(cancelParams('live-1', 'BTC-USD')).toEqual({
      action: 'cancel',
      orderId: 'live-1',
      pair: 'BTC-USD',
      credentialId: 'cred-live',
    })
    expect(cancelParams('paper-1', 'BTC-USD')['credentialId']).toBe(
      'cred-paper',
    )
  })

  test('names the wallet for an order a wallet signed', () => {
    upsertOrderEvent(
      resting('dex-1', {
        market: 'jupiter',
        account: { walletId: 'wallet-2' },
      }),
    )
    const params = cancelParams('dex-1', 'SOL-USDC')
    expect(params['walletId']).toBe('wallet-2')
    expect(params).not.toHaveProperty('credentialId')
  })

  test('says so for a stop loss or a take profit, whoever asks', () => {
    upsertOrderEvent(
      resting('sl-1', {
        triggerOrder: true,
        account: { credentialId: 'cred-live' },
      }),
    )
    expect(cancelParams('sl-1', 'BTC-USD')['trigger']).toBe(true)
  })

  test('an update that names no account does not lose the one we knew', () => {
    upsertOrderEvent(
      resting('live-2', { account: { credentialId: 'cred-live' } }),
    )
    upsertOrderEvent(resting('live-2', { status: 'partially_filled' }))
    expect(cancelParams('live-2', 'BTC-USD')['credentialId']).toBe('cred-live')
    expect(
      getOrderEvents().find((order) => order.orderId === 'live-2')?.status,
    ).toBe('partially_filled')
  })

  test('an order nobody has seen still goes out by its id', () => {
    expect(cancelParams('unknown', 'BTC-USD')).toEqual({
      action: 'cancel',
      orderId: 'unknown',
      pair: 'BTC-USD',
    })
  })
})
