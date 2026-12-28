// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A drawing in an answer is of whatever the question was about. What must
 * never happen is that it shows the prices of one under the name of another.
 */
import { describe, expect, test } from 'bun:test'

import { drawAnswer } from '../answer-blocks'
import { blockReads } from '../block-reads'
import { gatherFor } from '../gather'
import { linesOf } from '../report-text'
import { Library } from '../web'
import { DAY, askOf, coin, company, daily } from './fixtures'
import { VENUES, world } from './pretend'
import type { DraftBlock } from '../draft'
import type { ReportBlock } from '../report'
import type { ResearchAsk } from '../ask'

/** Each has its own price, so that a mix-up can be seen. */
const PRICES: Record<string, number> = {
  'alpaca:AAPL': 200,
  'alpaca:MSFT': 400,
  // The fund that a broker lists under it.
  'alpaca:BTC': 40,
  'okx:BTC-USDT': 88_000,
  'okx:ETH-USDT': 3_000,
  'bybit-futures:BTC-USDT-USDT': 88_100,
}
const TODAY = Math.floor(Date.now() / DAY) * DAY
const barsOf = (market: string, pair: string) => {
  const price = PRICES[`${market}:${pair}`]
  return price
    ? daily(
        Array.from(
          { length: 400 },
          (_, i) => price * (1 + 0.1 * Math.sin(i / 7 + price)),
        ),
        undefined,
        TODAY,
      )
    : []
}
const deps = world({ venues: VENUES, barsOf })
const apple = askOf({
  about: { kind: 'one', ...company('AAPL') },
  question: 'understand',
})

const draw = async (
  draft: DraftBlock,
  ask: ResearchAsk = apple,
): Promise<ReportBlock | null> => {
  const { blocks } = await drawAnswer([draft], {
    deps,
    ask,
    library: new Library(),
    readEvidence: async () => (await gatherFor(deps, ask)).evidence,
  })
  return blocks[0]
}
const line = (of?: string): DraftBlock => ({
  kind: 'line',
  title: 'Its year',
  events: [],
  of,
})
const versus = (...symbols: Array<string>): DraftBlock => ({
  kind: 'versus',
  title: 'Side by side',
  since: undefined,
  symbols,
  notes: [],
})
/** About which price it moves: that says whose it is. */
const priceOf = (block: ReportBlock | null) => {
  if (block?.kind !== 'line') return null
  const closes = block.closes.map(([, close]) => close)
  return closes.reduce((sum, close) => sum + close, 0) / closes.length
}

describe('whose prices a drawing shows', () => {
  test('of bitcoin under a report about Apple', async () => {
    const drawn = await draw(line('BTC-USDT'))
    expect(drawn).toMatchObject({
      of: {
        name: 'Bitcoin',
        on: 'OKX',
        ref: { cls: 'spot', market: 'okx', id: 'BTC-USDT' },
      },
    })
    expect(priceOf(drawn)! / 88_000).toBeCloseTo(1, 1)
    expect(linesOf(drawn!)[1]).toBe(
      'The prices are of Bitcoin (BTC-USDT on OKX).',
    )
  })

  test.each([
    ['BTC', 'spot', 'okx'],
    ['okx:ETH-USDT', 'spot', 'okx'],
    ['BTC-USDT-USDT', 'perp', 'bybit-futures'],
    ['MSFT', 'stocks', 'alpaca'],
  ])('%s is a %s on %s', async (written, cls, market) => {
    expect(await draw(line(written))).toMatchObject({
      of: { ref: { cls, market } },
    })
  })

  test('of Apple itself it needs no name', async () => {
    for (const of of [undefined, 'AAPL']) {
      const drawn = await draw(line(of))
      expect(drawn).not.toHaveProperty('of')
      expect(priceOf(drawn)! / 200).toBeCloseTo(1, 1)
    }
  })

  test('one that trades nowhere here is not drawn as Apple', async () => {
    expect(await draw(line('ZZZZZ'))).toBeNull()
    expect(await draw(line('kalshi:NOTHING'))).toBeNull()
    // Nor is another exchange asked than the one that was named.
    expect(await draw(line('kraken:BTC-USDT'))).toBeNull()
  })

  test('a box and years of days work for the other one too', async () => {
    const chart = await draw({
      kind: 'chart',
      of: 'BTC-USDT',
      top: 97_000,
      bottom: 79_000,
      labels: { above: 'On', inside: '', below: 'Off' },
      above: '',
      below: '',
      onDay: '',
      join: undefined,
    })
    expect(chart).toMatchObject({ kind: 'chart', of: { name: 'Bitcoin' } })
    if (chart?.kind !== 'chart') throw new Error('no chart')
    expect(chart.top).toBeGreaterThan(80_000)
    const kinds = ['months', 'falls', 'swings', 'profile'] as const
    for (const kind of kinds)
      expect(
        await draw({ kind, of: 'BTC-USDT', title: 'Its years' }),
      ).toMatchObject({ kind, of: { name: 'Bitcoin' } })
  })

  test('a report about no instrument at all can still draw one', async () => {
    const fed = askOf({
      about: { kind: 'topic', words: 'The Fed' },
      question: 'explain',
    })
    expect(await draw(line('BTC-USDT'), fed)).toMatchObject({
      of: { name: 'Bitcoin' },
    })
    expect(await draw(line(), fed)).toBeNull()
  })
})

describe('a comparison', () => {
  const names = (block: ReportBlock | null) =>
    block?.kind === 'versus' || block?.kind === 'moves'
      ? block.rows.map(({ name }) => name).sort()
      : null

  test('holds what it names, of any kind', async () => {
    expect(names(await draw(versus('AAPL', 'BTC-USDT')))).toEqual([
      'AAPL',
      'Bitcoin',
    ])
    // Apple has nothing to do with this one.
    expect(names(await draw(versus('ETH-USDT', 'BTC-USDT')))).toEqual([
      'Bitcoin',
      'Ethereum',
    ])
    expect(
      names(
        await draw({
          kind: 'moves',
          title: 'What each did',
          since: undefined,
          symbols: ['MSFT', 'BTC'],
          notes: [],
        }),
      ),
    ).toEqual(['Bitcoin', 'Microsoft'])
  })

  test('with one name is with what the report is about', async () => {
    expect(names(await draw(versus('BTC')))).toEqual(['AAPL', 'Bitcoin'])
  })

  test('is not made up when one of the two is missing', async () => {
    expect(await draw(versus('BTC-USDT', 'ZZZZZ'))).toBeNull()
  })

  test('works from a coin to a company as well', async () => {
    const bitcoin = askOf({ about: { kind: 'one', ...coin('BTC') } })
    const drawn = await draw(versus('BTC-USDT', 'AAPL'), bitcoin)
    expect(names(drawn)).toEqual(['Apple', 'BTC'])
    if (drawn?.kind !== 'versus') throw new Error('no lines')
    expect(drawn.rows.find(({ own }) => own)?.name).toBe('BTC')
  })
})

test('a report about a company means bitcoin by BTC, and shares by the rest', async () => {
  const reads = blockReads(deps, apple, (await gatherFor(deps, apple)).evidence)
  const { around } = await reads([versus('BTC', 'MSFT')])
  expect(
    around.map(({ symbol, instrument: { ref } }) => [symbol, ref.market]),
  ).toEqual([
    ['AAPL', 'alpaca'],
    ['BTC', 'okx'],
    ['MSFT', 'alpaca'],
  ])
})

test('who pays whom is of the company it names', async () => {
  const library = new Library()
  library.add([{ url: 'https://a.example/x', title: 'x', excerpt: 'x' }])
  const side = [{ name: 'Microsoft', symbol: 'MSFT', note: '', weight: 1 }]
  const { blocks } = await drawAnswer(
    ['NVDA', 'A company nobody lists'].map((of) => ({
      kind: 'flow',
      of,
      title: 'Follow the money',
      note: '',
      centre: 'Chips',
      payers: side,
      suppliers: side,
      sources: [{ from: 'https://a.example/x' }],
    })),
    {
      deps,
      ask: apple,
      library,
      readEvidence: () => Promise.reject(new Error('not needed')),
    },
  )
  expect(blocks).toMatchObject([
    { centre: { name: 'NVIDIA', symbol: 'NVDA' } },
    { centre: { name: 'A company nobody lists' } },
  ])
})
