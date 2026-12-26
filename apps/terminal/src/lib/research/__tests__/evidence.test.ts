// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { stubDeps } from '../../assistant-core/__tests__/data-tools-fakes'
import {
  buildReadingTools,
  factText,
  gatherEvidence,
  isRefusal,
  knownName,
} from '../evidence'
import type { ToolSet } from 'ai'
import type { ResearchSubject } from '../subject'
import type { AssistantDeps } from '@/lib/assistant-core/tool-deps'

/** Tools that write down what they were asked, and answer from a list. */
function reads(answers: Record<string, unknown>) {
  const asked: Array<[string, unknown]> = []
  const tools = new Proxy(
    {},
    {
      get: (_, name: string) => ({
        execute: async (input: unknown) => {
          asked.push([name, input])
          const answer = answers[name]
          if (answer instanceof Error) throw answer
          return answer ?? { error: 'none' }
        },
      }),
    },
  ) as ToolSet
  return { tools, asked }
}

const gather = (
  subject: ResearchSubject,
  answers: Record<string, unknown>,
  execute: () => Promise<unknown> = async () => null,
) => {
  const { tools, asked } = reads(answers)
  const { deps } = stubDeps({ managerExecute: execute })
  const charts: Array<string> = []
  const withCharts = {
    ...deps,
    getMarketData: () => ({
      fetchHistory: async (_: string, pair: string, frame: string) => {
        charts.push(`${pair} ${frame}`)
        return []
      },
    }),
  } as unknown as AssistantDeps
  return gatherEvidence(withCharts, tools, subject).then((evidence) => ({
    ...evidence,
    asked,
    charts,
  }))
}

describe('a fact', () => {
  test('is short, rounded, and without what is empty', () => {
    expect(
      factText({ a: 1.23456789, b: null, c: [], d: { e: '' }, f: 0 }),
    ).toBe('{"a":1.23457,"f":0}')
    expect(factText({ a: null })).toBeNull()
    expect(factText('x'.repeat(5_000))!.length).toBeLessThan(700)
  })

  test('keeps the figures of a coin at a fraction of a cent', () => {
    expect(factText({ price: 0.0000123456789 })).toBe('{"price":0.0000123457}')
  })
})

test('every way a read says there is nothing', () => {
  for (const answer of [
    null,
    undefined,
    'text',
    { error: 'x' },
    { unavailable: 'no server' },
    { noPool: true },
    { covered: false },
  ])
    expect(isRefusal(answer)).toBe(true)
  expect(isRefusal({ covered: true })).toBe(false)
})

test('none of the reads of a report can act', () => {
  const { deps } = stubDeps()
  const names = Object.keys(buildReadingTools(deps))
  expect(names).toContain('get_candles')
  expect(names).toContain('get_company_fundamentals')
  for (const name of names)
    expect(name).toMatch(/^(get|list|search|compare|web)_/)
})

describe('gatherEvidence', () => {
  test('a pair is known by its base and held against bitcoin', async () => {
    const subject = { cls: 'spot', market: 'okx', id: 'SOL-USDT' } as const
    expect(knownName(subject)).toBe('SOL')
    const { charts, asked } = await gather(subject, {})
    expect(charts).toContain('BTC-USDT 1d')
    expect(asked.map(([name]) => name)).toContain('get_funding_rates')
    expect(asked).toContainEqual([
      'get_liquidation_clusters',
      { venue: 'binance-futures', pair: 'SOL-USDT-USDT', hours: 72 },
    ])
  })

  test('a stock is asked about as a company', async () => {
    const { charts, facts, asked, news } = await gather(
      { cls: 'stocks', market: 'alpaca', id: 'NVDA' },
      {
        get_company_fundamentals: { fundamentals: { peRatio: 41 } },
        get_insider_activity: new Error('down'),
        get_news: {
          articles: [
            {
              title: 'Chips',
              url: 'https://a.com',
              source: 'Reuters',
              summary: 'Up.',
            },
            { title: 'No address', url: 'nope' },
          ],
        },
      },
    )
    expect(charts).toContain('SPY 1d')
    expect(asked.map(([name]) => name)).not.toContain('get_funding_rates')
    expect(facts.map(({ text }) => text).join()).toContain('"peRatio":41')
    expect(news).toEqual([
      {
        url: 'https://a.com',
        title: 'Chips',
        excerpt: 'Reuters. Up.',
        publishDate: null,
      },
    ])
  })

  test('an event gives its question and the outcome to chart', async () => {
    const subject = { cls: 'prediction', market: 'kalshi', id: 'FED' } as const
    expect(knownName(subject)).toBeNull()
    const { name, charts } = await gather(subject, {
      get_prediction_event: {
        title: 'Will the Fed cut in March?',
        runners: [{ pairKey: 'FED-YES' }],
      },
    })
    expect(name).toBe('Will the Fed cut in March?')
    expect(charts).toEqual(['FED-YES 1d', 'FED-YES 1h'])
  })

  test('a coin brings the checks the terminal runs on it', async () => {
    const { name, facts, charts } = await gather(
      { cls: 'memecoin', market: 'jupiter', id: 'Mint-USDC' },
      {},
      async () => ({
        address: 'Mint',
        symbol: 'WIF',
        name: 'dogwifhat',
        holderCount: 900,
        audit: { mintAuthorityDisabled: false },
      }),
    )
    expect(name).toBe('dogwifhat (WIF)')
    expect(facts.map(({ title }) => title).join()).toContain(
      'Checks the terminal ran on it',
    )
    expect(charts).toEqual(['Mint-USDC 1h', 'Mint-USDC 5m'])
  })

  test('nothing known is an empty hand, not an error', async () => {
    const { name, facts, news } = await gather(
      { cls: 'nft', market: 'ethereum', id: '0xabc' },
      {},
      async () => {
        throw new Error('down')
      },
    )
    expect({ name, facts, news }).toEqual({
      name: '0xabc',
      facts: [],
      news: [],
    })
  })
})
