// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import {
  OPTION_BOOKS,
  createDeribitOptionsProviderPlugin,
  deribitOptionsProviderManifest as manifest,
} from '../index'
import { maxPain, readContract, readExpiries } from '../mapper'
import type { RawOption } from '../client'
import type { OptionContract } from '../mapper'
import type { OptionsSummary } from '@pairlens/shared/instrument-types'

const NOW = Date.UTC(2026, 11, 27, 8)
const DAY = 86_400_000

const raw = (
  instrument_name: string,
  mark_iv: number,
  open_interest = 1,
  underlying_price = 100,
): RawOption => ({
  instrument_name,
  mark_iv,
  open_interest,
  underlying_price,
})

const contract = (
  strike: number,
  kind: OptionContract['kind'],
  openInterest: number,
  impliedVol = 60,
): OptionContract => ({
  coin: 'BTC',
  expiry: NOW + DAY,
  strike,
  kind,
  impliedVol,
  openInterest,
  underlying: 100,
})

describe('readContract', () => {
  it('reads both ways Deribit writes a name', () => {
    expect(readContract(raw('BTC-29JAN27-90000-C', 55))).toMatchObject({
      coin: 'BTC',
      expiry: Date.UTC(2027, 0, 29, 8),
      strike: 90_000,
      kind: 'call',
    })
    expect(readContract(raw('XRP_USDC-1JAN27-2d15-P', 80))).toMatchObject({
      coin: 'XRP',
      expiry: Date.UTC(2027, 0, 1, 8),
      strike: 2.15,
      kind: 'put',
    })
  })

  it('leaves out what is not an option', () => {
    expect(readContract(raw('BTC-PERPETUAL', 0))).toBeNull()
    expect(readContract(raw('BTC-29JAN27-90000-C', 55, 1, 0))).toBeNull()
  })
})

describe('readExpiries', () => {
  it('reads the volatility at the price, not at the strikes nobody expects', () => {
    const [day] = readExpiries(
      [
        contract(50, 'put', 1, 200),
        contract(90, 'call', 1, 50),
        contract(90, 'put', 1, 54),
        contract(110, 'call', 1, 60),
        contract(200, 'call', 1, 180),
      ],
      NOW,
    )
    // Half way between 52 at 90 and 60 at 110.
    expect(day.impliedVol).toBeCloseTo(56, 10)
    // One day out of a year.
    expect(day.expectedMovePct).toBeCloseTo(56 / Math.sqrt(365), 10)
  })

  it('drops a day that has settled and a day with no strike around the price', () => {
    expect(
      readExpiries(
        [
          { ...contract(90, 'put', 1), expiry: NOW },
          { ...contract(110, 'call', 1), expiry: NOW },
          contract(150, 'call', 1),
        ],
        NOW,
      ),
    ).toEqual([])
  })

  it('counts puts for every call', () => {
    const [day] = readExpiries(
      [contract(90, 'put', 30), contract(110, 'call', 20)],
      NOW,
    )
    expect(day.putCallRatio).toBe(1.5)
    expect(day.openInterest).toBe(50)
  })
})

describe('maxPain', () => {
  it('finds the price that pays the buyers least', () => {
    // At 90 the calls pay nothing and the puts 10 each; at 110 the reverse;
    // at 100 both sides get a little of nothing.
    expect(
      maxPain([
        contract(90, 'call', 10),
        contract(100, 'call', 50),
        contract(100, 'put', 50),
        contract(110, 'put', 10),
      ]),
    ).toBe(100)
  })
})

describe('the plugin', () => {
  const original = globalThis.fetch
  let asked: Array<string> = []
  let broken = false

  beforeEach(() => {
    asked = []
    broken = false
    globalThis.fetch = ((input: string | URL | Request) => {
      const url = String(input)
      // Only our own: another suite's connector may still be winding down.
      if (!url.includes('deribit.com')) return original(input)
      asked.push(url)
      if (broken) return Promise.resolve(new Response('', { status: 500 }))
      const result = url.includes('volatility_index')
        ? {
            data: [
              [NOW - DAY, 40, 45, 38, 44],
              [NOW, 44, 60, 43, 58],
            ],
          }
        : [
            raw('SOL_USDC-1JAN27-90-C', 70),
            raw('SOL_USDC-1JAN27-110-C', 70),
            raw('XRP_USDC-1JAN27-90-C', 90),
            raw('XRP_USDC-1JAN27-110-C', 90),
            raw('BTC-1JAN27-90-C', 50),
            raw('BTC-1JAN27-110-C', 50),
          ]
      return Promise.resolve(Response.json({ result }))
    }) as typeof globalThis.fetch
  })
  afterEach(() => {
    globalThis.fetch = original
  })

  const ask = (
    plugin: ReturnType<typeof createDeribitOptionsProviderPlugin>,
    params: Record<string, unknown>,
  ) =>
    plugin.execute({
      capability: 'market-data:options',
      params,
      context: {
        pair: 'BTC-USDT',
        market: 'okx',
        timeframe: '1h',
        mode: 'paper',
        country: 'ES',
      },
    })

  it('answers for one coin, with the range its index has been in', async () => {
    const plugin = createDeribitOptionsProviderPlugin(manifest, {
      now: () => NOW,
    })
    const btc = (await ask(plugin, { coin: 'btc' })) as OptionsSummary
    expect(btc.expiries).toHaveLength(1)
    expect(btc.expiries[0].impliedVol).toBe(50)
    expect(btc.volatility).toEqual({
      now: 58,
      low: 38,
      high: 60,
      since: NOW - DAY,
    })
  })

  it('fetches the shared book once for two coins', async () => {
    const plugin = createDeribitOptionsProviderPlugin(manifest, {
      now: () => NOW,
    })
    const [sol, xrp] = (await Promise.all([
      ask(plugin, { coin: 'SOL' }),
      ask(plugin, { coin: 'XRP' }),
    ])) as Array<OptionsSummary>
    expect(sol.expiries[0].impliedVol).toBe(70)
    expect(xrp.expiries[0].impliedVol).toBe(90)
    expect(sol.volatility).toBeNull()
    expect(asked).toHaveLength(1)
  })

  it('does not keep a failure', async () => {
    const plugin = createDeribitOptionsProviderPlugin(manifest, {
      now: () => NOW,
    })
    broken = true
    await expect(ask(plugin, { coin: 'SOL' })).rejects.toThrow()
    broken = false
    expect(
      ((await ask(plugin, { coin: 'SOL' })) as OptionsSummary).expiries,
    ).toHaveLength(1)
  })

  it('says which coins there are, and refuses the others by name', async () => {
    const plugin = createDeribitOptionsProviderPlugin(manifest)
    expect(await ask(plugin, { action: 'coins' })).toEqual(
      Object.keys(OPTION_BOOKS),
    )
    await expect(ask(plugin, { coin: 'DOGE' })).rejects.toThrow('DOGE')
    expect(asked).toHaveLength(0)
  })
})
