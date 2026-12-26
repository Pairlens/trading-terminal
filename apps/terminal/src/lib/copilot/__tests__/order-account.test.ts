// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The card says paper or live; the account decides what really happens. These
 * pin that the two are the same thing.
 */
import { describe, expect, test } from 'bun:test'
import {
  accountForOrder,
  startingOrderMode,
  tradesFromWallet,
  unattendedOrderMode,
} from '../order-account'
import { buildTradingTools } from '../trading-tools'
import type { CopilotToolDeps } from '../tool-deps'

type Account = { id: string; market: string; mode: 'paper' | 'live' }

const live: Account = { id: 'okx-live', market: 'okx', mode: 'live' }
const paper: Account = { id: 'okx-paper', market: 'okx', mode: 'paper' }
const elsewhere: Account = { id: 'bybit', market: 'bybit', mode: 'paper' }

describe('the account an order goes to', () => {
  test('a paper order never gets a live account', () => {
    expect(accountForOrder([live], 'okx', 'paper')).toBeUndefined()
    expect(accountForOrder([live, elsewhere], 'okx', 'paper')).toBeUndefined()
  })

  test('with both connected, the card picks, whichever was added first', () => {
    for (const accounts of [
      [live, paper],
      [paper, live],
    ]) {
      expect(accountForOrder(accounts, 'okx', 'paper')).toBe(paper)
      expect(accountForOrder(accounts, 'okx', 'live')).toBe(live)
    }
  })

  test('a live order never gets a paper account', () => {
    expect(accountForOrder([paper], 'okx', 'live')).toBeUndefined()
  })
})

describe('the mode a card starts on', () => {
  test('is live only when every account for the venue is live', () => {
    expect(startingOrderMode([live], 'okx')).toBe('live')
    expect(startingOrderMode([live, elsewhere], 'okx')).toBe('live')
    expect(startingOrderMode([live, paper], 'okx')).toBe('paper')
    expect(startingOrderMode([paper], 'okx')).toBe('paper')
    expect(startingOrderMode([], 'okx')).toBe('paper')
    expect(startingOrderMode([live], 'bybit')).toBe('paper')
  })
})

describe('"Don’t ask again for paper trades"', () => {
  const run = (accounts: Array<Account>, consent = {}) =>
    unattendedOrderMode({
      defaultMode: 'paper',
      paperConsent: true,
      liveConsent: false,
      readOutside: false,
      accounts,
      market: 'okx',
      ...consent,
    })

  test('waits on the card when the only account is live', () => {
    expect(run([live])).toBeNull()
    expect(run([live, elsewhere])).toBeNull()
  })

  test('waits even when live trades were granted too', () => {
    expect(run([live], { liveConsent: true })).toBeNull()
  })

  test('runs on paper when there is a paper account for the venue', () => {
    expect(run([paper])).toBe('paper')
    expect(run([live, paper])).toBe('paper')
  })

  test('waits once the conversation has read the web, live or paper', () => {
    expect(run([paper], { readOutside: true })).toBeNull()
    expect(
      run([live], {
        defaultMode: 'live',
        liveConsent: true,
        readOutside: true,
      }),
    ).toBeNull()
  })

  test('waits with no account, and without the grant', () => {
    expect(run([])).toBeNull()
    expect(run([paper], { paperConsent: false })).toBeNull()
  })
})

describe('a venue traded from a wallet', () => {
  const availableMarkets = [
    { marketId: 'okx' },
    { marketId: 'jupiter', walletChain: 'solana' },
    { marketId: 'polymarket', walletChain: 'ethereum' },
  ]

  const propose = (market: string) => {
    const deps = {
      getCtx: () => null,
      getContextInfo: () => ({}),
      getMarketData: () => ({ availableMarkets }),
      pluginManager: {},
      getChartSnapshot: () => null,
    } as unknown as CopilotToolDeps
    const { place_order } = buildTradingTools(deps)
    const { execute } = place_order as unknown as {
      execute: (a: unknown, o: unknown) => Promise<Record<string, unknown>>
    }
    return execute(
      { market, pair: 'SOL-USDC', side: 'buy', type: 'market', size: 1 },
      { toolCallId: 't', messages: [] },
    )
  }

  test('is told apart from an exchange', () => {
    expect(tradesFromWallet(availableMarkets, 'jupiter')).toBe(true)
    expect(tradesFromWallet(availableMarkets, 'polymarket')).toBe(true)
    expect(tradesFromWallet(availableMarkets, 'okx')).toBe(false)
    expect(tradesFromWallet(availableMarkets, 'unheard-of')).toBe(false)
  })

  test('gets no order card at all, only a pointer to the ticket', async () => {
    for (const market of ['jupiter', 'polymarket']) {
      const result = await propose(market)
      expect(result['status']).toBe('invalid')
      expect(result['order']).toBeUndefined()
      expect(String(result['error'])).toContain('trade ticket')
    }
  })

  test('changes nothing for an exchange', async () => {
    expect((await propose('okx'))['status']).toBe('awaiting_confirmation')
  })

  test('has no exchange account to fall back on either', () => {
    expect(accountForOrder([live, paper], 'jupiter', 'paper')).toBeUndefined()
    expect(accountForOrder([live, paper], 'jupiter', 'live')).toBeUndefined()
  })
})
