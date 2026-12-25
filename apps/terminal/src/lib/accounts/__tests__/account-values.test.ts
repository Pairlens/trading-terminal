// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  accountsShown,
  maskedKey,
  mergeHoldings,
  priceSource,
  priceSources,
  valueAccounts,
} from '../account-values'
import type { AccountSource } from '../account-values'
import type { BalanceRecord } from '@/stores/balances-store'

const account = (over: Partial<AccountSource> = {}): AccountSource => ({
  id: 'a',
  kind: 'exchange',
  venue: 'binance',
  label: 'Main',
  paper: false,
  createdAt: 1,
  ...over,
})

const holds = (
  credentialId: string,
  currency: string,
  total: number,
  market = 'binance',
  sameAsSpot?: boolean,
): BalanceRecord => ({
  credentialId,
  currency,
  total: String(total),
  available: String(total),
  frozen: '0',
  market,
  updatedAt: 0,
  sameAsSpot,
})

const value = (
  accounts: Array<AccountSource>,
  balances: Array<BalanceRecord>,
  prices: Record<string, number> = {},
) =>
  valueAccounts(accounts, balances, new Map(Object.entries(prices)), 'kraken')

describe('what an account is worth', () => {
  it('counts a dollar coin as a dollar and prices the rest on its own venue', () => {
    const [main] = value(
      [account()],
      [holds('a', 'BTC', 2), holds('a', 'USDT', 50)],
      { 'binance|BTC-USDT': 100 },
    )
    expect(main.usd).toBe(250)
    expect(main.holdings.map((h) => h.currency)).toEqual(['BTC', 'USDT'])
  })

  it('adds the futures side of the same key', () => {
    const [main] = value(
      [account()],
      [
        holds('a', 'USDT', 50),
        holds('a@binance-futures', 'USDT', 30, 'binance-futures'),
      ],
    )
    expect(main.holdings).toEqual([{ currency: 'USDT', amount: 80, usd: 80 }])
  })

  it('does not count one wallet twice when an exchange reports it on both sides', () => {
    const [okx] = value(
      [account({ venue: 'okx' })],
      [
        holds('a', 'USDT', 50, 'okx'),
        holds('a@okx-futures', 'USDT', 50, 'okx-futures', true),
      ],
    )
    expect(okx.usd).toBe(50)
  })

  it('reads that wallet from the futures side when the spot side is off', () => {
    const [okx] = value(
      [account({ venue: 'okx' })],
      [holds('a@okx-futures', 'USDT', 50, 'okx-futures', true)],
    )
    expect(okx.usd).toBe(50)
  })

  it('never mixes up accounts whose ids start the same', () => {
    const [first] = value(
      [account({ id: 'a' }), account({ id: 'ab' })],
      [holds('a', 'USDT', 1), holds('ab', 'USDT', 9), holds('ab@x', 'USDT', 9)],
    ).filter((a) => a.id === 'a')
    expect(first.usd).toBe(1)
  })

  it('leaves out what has no price and says so', () => {
    const [main] = value([account()], [holds('a', 'XYZ', 7)])
    expect(main.usd).toBe(0)
    expect(main.holdings[0].usd).toBeNull()
    expect(main.heard).toBe(true)
  })

  it('goes through the euro where coins trade in euros', () => {
    const [vavo] = value(
      [account({ venue: 'bitvavo' })],
      [holds('a', 'BTC', 1, 'bitvavo'), holds('a', 'EUR', 8, 'bitvavo')],
      { 'bitvavo|BTC-EUR': 80, 'bitvavo|USDT-EUR': 0.8 },
    )
    expect(vavo.usd).toBeCloseTo(110)
  })

  it('prices shares in dollars', () => {
    expect(
      priceSource({ kind: 'broker', venue: 'alpaca' }, 'AAPL', 'kraken'),
    ).toEqual({ market: 'alpaca', pair: 'AAPL-USD' })
  })
})

describe('a wallet', () => {
  const wallet = account({ kind: 'wallet', venue: 'solana' })

  it('prices the coins of its chain', () => {
    const [sol] = value([wallet], [holds('a@jupiter', 'SOL', 2, 'jupiter')], {
      'kraken|SOL-USDT': 60,
    })
    expect(sol.usd).toBe(120)
  })

  // Anybody can mint a token called BTC.
  it('does not believe a token by its name', () => {
    expect(priceSource(wallet, 'BTC', 'kraken')).toBeNull()
    expect(
      priceSources([wallet], [holds('a@jupiter', 'BTC', 9)], 'kraken'),
    ).toEqual([])
  })
})

describe('mergeHoldings', () => {
  it('keeps the price of the part that has one', () => {
    expect(
      mergeHoldings([
        [{ currency: 'SOL', amount: 1, usd: 60 }],
        [{ currency: 'SOL', amount: 1, usd: null }],
      ]),
    ).toEqual([{ currency: 'SOL', amount: 2, usd: 60 }])
  })
})

it('never shows a short key', () => {
  expect(maskedKey('9f3c5b1e27a4e27a')).toBe('9f3c…e27a')
  expect(maskedKey('short')).toBe('****')
})

describe('the accounts a panel adds up', () => {
  const all = value(
    [
      account({ id: 'a' }),
      account({ id: 'b', venue: 'okx' }),
      account({ id: 'p', paper: true }),
    ],
    [holds('a', 'USDT', 10), holds('b', 'USDT', 20), holds('p', 'USDT', 999)],
  )
  const ids = (picked?: string) =>
    accountsShown(all, picked)
      .map((a) => a.id)
      .sort()

  it('is the one that is picked, practice money included', () => {
    expect(ids('b')).toEqual(['b'])
    expect(ids('p')).toEqual(['p'])
  })

  it('is everything real when none is, or when it is gone', () => {
    expect(ids()).toEqual(['a', 'b'])
    expect(ids('removed')).toEqual(['a', 'b'])
  })

  it('is practice money only when there is nothing else', () => {
    const paper = all.filter((a) => a.paper)
    expect(accountsShown(paper, undefined)).toEqual(paper)
  })
})
