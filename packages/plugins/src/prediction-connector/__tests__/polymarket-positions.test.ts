// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket positions, driven through the REAL ccxt class.
 *
 * The runtime suite replaces the exchange with a fake, so it stayed green when
 * the venue retired the route ccxt calls (Data API v1, 2026-11-02). Here only
 * the network is faked: the v1 route answers 410 exactly as the venue does,
 * and the rows are v2 rows as it sends them, cut to the fields that matter.
 */

import { describe, expect, it } from 'bun:test'
import { PredictionTradingRuntime } from '../orders'
import { OutcomeKeyMap } from '../outcome-keys'
import { OutcomeResolver } from '../outcomes'
import { polymarketPredictionVenue } from '../venues/polymarket'
import { memoryStorage } from './fake-exchange'
import type { NormalizedPredictionPosition } from '../../exchange-connector/predictions'
import type { PredictionExchangeHost } from '../exchange-host'
import type { PredictionExchangeLike, PredictionSlot } from '../types'

const WALLET = '0x00000000000000000000000000000000000000aa'
const TOKEN_ID = '1016543548256241837736600181506760383105212550575419705345'

const OPEN_ROW = {
  proxy_wallet: WALLET,
  token_id: TOKEN_ID,
  current_size: 150.5,
  avg_price: 0.62,
  current_price: 0.7,
  current_value: 105.35,
  realized_pnl: -1.25,
  status: 'OPEN',
  redeemable: false,
  title: 'Will Everton FC vs. Sunderland AFC end in a draw?',
  slug: 'epl-eve-sun-2026-12-26-draw',
  event_slug: 'epl-eve-sun-2026-12-26',
  outcome: 'No',
  outcome_index: 1,
  end_date: '2026-12-26',
}

/** Settled: the winning side pays its value, the losing side pays nothing. */
const WON_ROW = {
  ...OPEN_ROW,
  token_id: `${TOKEN_ID}1`,
  current_size: 40,
  current_price: 1,
  current_value: 40,
  status: 'REDEEMABLE',
  redeemable: true,
}
const LOST_ROW = {
  ...WON_ROW,
  token_id: `${TOKEN_ID}2`,
  outcome: 'Yes',
  current_price: 0,
  current_value: 0,
}

const SLOT: PredictionSlot = {
  id: 'w1',
  kind: 'wallet',
  fields: { walletAddress: WALLET },
  secretRef: async () => '0xprivatekey',
  mode: 'live',
  country: 'DE',
  currentPair: '',
  orderCallback: null,
  balanceCallback: null,
}

async function readPositions(
  rows: Array<Record<string, unknown>>,
  prepare: (exchange: PredictionExchangeLike) => void = () => {},
): Promise<{
  positions: Array<NormalizedPredictionPosition>
  error?: string
  requests: Array<URL>
  resolver: OutcomeResolver
  exchange: PredictionExchangeLike
}> {
  const requests: Array<URL> = []
  const Exchange = await polymarketPredictionVenue.loadExchangeClass()
  const exchange = new Exchange({
    enableRateLimit: false,
    walletAddress: WALLET,
  })
  exchange.fetchImplementation = async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    if (url.pathname === '/positions') {
      return Response.json(
        {
          error: 'Data API v1 has been retired',
          migration: 'https://data-api.polymarket.com/v2/',
        },
        { status: 410, statusText: 'Gone' },
      )
    }
    return Response.json({
      data: rows,
      pagination: { limit: 500, offset: 0, has_more: false, next_cursor: null },
    })
  }
  prepare(exchange)

  const resolver = new OutcomeResolver(
    polymarketPredictionVenue,
    new OutcomeKeyMap('polymarket', memoryStorage()),
  )
  const runtime = new PredictionTradingRuntime({
    venue: polymarketPredictionVenue,
    resolver,
    createHost: () =>
      ({
        setCountry: () => false,
        acquire: async () => ({ exchange, generation: 0 }),
        destroy: async () => undefined,
      }) as unknown as PredictionExchangeHost,
  })
  const result = await runtime.fetchPositions(SLOT)
  return { ...result, requests, resolver, exchange }
}

describe('polymarket positions', () => {
  it('reads the v2 route for the connected wallet', async () => {
    const { requests, error } = await readPositions([OPEN_ROW])

    expect(error).toBeUndefined()
    expect(requests.length).toBe(1)
    const url = requests[0]
    expect(`${url.origin}${url.pathname}`).toBe(
      'https://data-api.polymarket.com/v2/positions',
    )
    expect(Object.fromEntries(url.searchParams)).toEqual({
      user: WALLET,
      status: 'OPEN',
      limit: '500',
    })
  })

  it('names a holding by its question, on a cold outcome cache', async () => {
    const { positions } = await readPositions([OPEN_ROW])

    expect(positions).toEqual([
      {
        pairKey: 'EPL-EVE-SUN-2026-12-26-EPL-EVE-SUN-2026-12-26-DRAW-NO',
        outcomeLabel: 'No',
        contracts: '150.5',
        avgPrice: '0.62',
        side: 'long',
        marketTitle: 'Will Everton FC vs. Sunderland AFC end in a draw?',
        // The venue sends a date only: open until that day is over.
        endMs: Date.UTC(2026, 11, 26, 23, 59, 59),
      },
    ])
  })

  it('links to the same chart key as the events browser', async () => {
    const { positions, resolver, exchange } = await readPositions(
      [OPEN_ROW],
      (cold) => {
        // What ccxt holds after an order: a token id resolved on its own gives
        // a handle with no event in it.
        Object.assign(cold, {
          outcomes_by_id: {
            [TOKEN_ID]: {
              outcome: 'EPL_EVE_SUN_2026_12_26_DRAW:NO',
              outcomeId: TOKEN_ID,
            },
          },
        })
      },
    )

    const markets = exchange.parseEventToMarkets?.({
      slug: OPEN_ROW.event_slug,
      markets: [
        {
          slug: OPEN_ROW.slug,
          outcomes: '["Yes", "No"]',
          clobTokenIds: `["9${TOKEN_ID}", "${TOKEN_ID}"]`,
        },
      ],
    })
    const browser = new OutcomeKeyMap('polymarket', memoryStorage())
    new OutcomeResolver(polymarketPredictionVenue, browser).registerEvents([
      { markets },
    ])

    const { pairKey } = positions[0]
    expect(browser.resolve(pairKey)).toBe(TOKEN_ID)
    // And it opens without a search, on a profile that never browsed there.
    expect(resolver.peek(pairKey)).toBe(TOKEN_ID)
  })

  it('marks settled holdings and what they pay, losers included', async () => {
    const { positions } = await readPositions([WON_ROW, LOST_ROW])

    expect(
      positions.map(({ outcomeLabel, resolved, payout }) => ({
        outcomeLabel,
        resolved,
        payout,
      })),
    ).toEqual([
      { outcomeLabel: 'No', resolved: true, payout: '40' },
      { outcomeLabel: 'Yes', resolved: true, payout: '0' },
    ])
  })
})
