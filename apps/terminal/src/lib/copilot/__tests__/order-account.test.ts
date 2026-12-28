// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The card says paper or live; the account decides what really happens. These
 * pin that the two are the same thing.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import {
  accountForOrder,
  startingOrderMode,
  tradesFromWallet,
  unattendedOrderMode,
} from '../order-account'
import { buildTradingTools } from '../trading-tools'
import type { CopilotToolDeps } from '../tool-deps'
import { LEGAL_ACK_KEY, LEGAL_VERSION } from '@/lib/onboarding-state'
import { okFor } from '@/lib/orders/standing-ok'
import { COUNTRY_KEY } from '@/lib/region-settings'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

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

describe('an order the assistant need not ask about', () => {
  const allowed = (mode: 'paper' | 'live', evenAfterWeb = false) => ({
    ...okFor(mode, 'okx'),
    lasts: 'always' as const,
    until: null,
    run: null,
    evenAfterWeb,
  })
  const run = (
    accounts: Array<Account>,
    more: Partial<Parameters<typeof unattendedOrderMode>[0]> = {},
  ) =>
    unattendedOrderMode({
      defaultMode: 'paper',
      oks: [allowed('paper')],
      readOutside: false,
      accounts,
      market: 'okx',
      ...more,
    })

  beforeEach(() => {
    localStorage.setItem(COUNTRY_KEY, 'ES')
    localStorage.setItem(
      LEGAL_ACK_KEY,
      JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-28T00:00:00Z' }),
    )
  })
  afterEach(() => localStorage.removeItem(LEGAL_ACK_KEY))

  test('waits on the card when the only account is live', () => {
    expect(run([live])).toBeNull()
    expect(run([live, elsewhere])).toBeNull()
  })

  test('waits even when live trades were allowed too', () => {
    expect(run([live], { oks: [allowed('paper'), allowed('live')] })).toBeNull()
  })

  test('runs on paper when there is a paper account for the venue', () => {
    expect(run([paper])).toBe('paper')
    expect(run([live, paper])).toBe('paper')
  })

  test('waits once the conversation has read the web, live or paper', () => {
    const readOutside = true
    expect(run([paper], { readOutside })).toBeNull()
    const onLive = { defaultMode: 'live', readOutside } as const
    expect(run([live], { ...onLive, oks: [allowed('live')] })).toBeNull()
    // Said on a card that told them it had.
    expect(run([live], { ...onLive, oks: [allowed('live', true)] })).toBe(
      'live',
    )
  })

  test('waits with no account, and when nothing was allowed', () => {
    expect(run([])).toBeNull()
    expect(run([paper], { oks: [] })).toBeNull()
  })

  test('waits for somebody who has not finished "Before you trade"', () => {
    localStorage.removeItem(LEGAL_ACK_KEY)
    expect(run([paper])).toBeNull()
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
