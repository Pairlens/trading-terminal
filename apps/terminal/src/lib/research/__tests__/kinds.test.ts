// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { kindOf, partsFor, questionsFor } from '../ask'
import { coinKind, isFund, stockBehind } from '../kinds'
import { coin, company } from './fixtures'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { AskKind, AskQuestion } from '../ask'

const one = (cls: InstrumentClass, id: string, name = id.split('-')[0]) => ({
  kind: 'one' as const,
  ref: { cls, market: 'x', id },
  name,
})

describe('what a coin is', () => {
  test('by its letters, on whichever venue', () => {
    const kinds: Record<string, string> = {
      BTC: 'money',
      ETH: 'network',
      HYPE: 'project',
      USDC: 'stable',
      XAUT: 'metal',
      DOGE: 'meme',
      EUR: 'macro',
      NOBODYKNOWS: 'coin',
    }
    for (const [base, kind] of Object.entries(kinds)) {
      expect(coinKind(base)).toBe(kind as ReturnType<typeof coinKind>)
      expect(kindOf(one('spot', `${base}-USDT`))).toBe(kind as AskKind)
      expect(kindOf(one('perp', `${base}-USDT-USDT`))).toBe(kind as AskKind)
    }
  })

  test('a thousand of them are still the same coin', () => {
    expect(coinKind('1000PEPE')).toBe('meme')
    expect(coinKind('1MBABYDOGE')).toBe('meme')
    expect(coinKind('1INCH')).toBe('project')
  })

  test('on a chain a name proves nothing', () => {
    expect(kindOf(one('dex', 'So1ana-SOL', 'USDC'))).toBe('token')
    expect(kindOf(one('memecoin', 'So1ana-SOL', 'BTC'))).toBe('memecoin')
  })
})

describe('a stock is a stock, however it is listed', () => {
  test('a fund is no company', () => {
    expect(isFund('SPY')).toBe(true)
    expect(isFund('XYZW', 'iShares Something ETF')).toBe(true)
    expect(isFund('NTRS', 'Northern Trust Corporation')).toBe(false)
    expect(kindOf(one('stocks', 'QQQ'))).toBe('fund')
    expect(kindOf(one('stocks', 'NVDA'))).toBe('company')
  })

  test('sold as a coin, or bet on', () => {
    expect(stockBehind('TSLAX', 'spot')).toBe('TSLA')
    expect(stockBehind('AAPLON', 'spot')).toBe('AAPL')
    expect(stockBehind('OIL(USOON)', 'spot')).toBe('USO')
    expect(stockBehind('MSTR', 'perp')).toBe('MSTR')
    expect(kindOf(one('spot', 'NVDAX-USDT'))).toBe('company')
    expect(kindOf(one('spot', 'OIL(USOON)-USDT'))).toBe('fund')
  })

  test('and a coin with letters like that stays a coin', () => {
    for (const base of ['GMX', 'AVAX', 'TRX', 'STX', 'DYDX', 'IMX', 'TON'])
      expect(stockBehind(base, 'spot')).toBeNull()
    for (const base of ['META', 'DIA', 'TAN', 'BTC'])
      expect(stockBehind(base, 'perp')).toBeNull()
  })
})

describe('the questions fit the thing', () => {
  const EARNS: ReadonlyArray<AskQuestion> = [
    'earns',
    'understand',
    'around',
    'expect',
    'worth',
  ]

  test('nobody earns with bitcoin, a dollar, a dog or a bar of gold', () => {
    for (const base of ['BTC', 'ETH', 'USDC', 'DOGE', 'PAXG', 'EUR', 'WHO'])
      for (const question of questionsFor(one('spot', `${base}-USDT`)))
        expect(EARNS).not.toContain(question)
    for (const question of questionsFor(one('stocks', 'SPY')))
      expect(EARNS).not.toContain(question)
  })

  test('what a project charges is asked of a project', () => {
    expect(questionsFor(one('spot', 'HYPE-USDT'))).toContain('earns')
  })

  test('nobody reads the chart of a dollar', () => {
    const asked = questionsFor(one('spot', 'USDC-USDT'))
    expect(asked[0]).toBe('backing')
    expect(asked).not.toContain('chart')
  })

  test('a perpetual has the bets of everybody, a spot pair has not', () => {
    expect(questionsFor(one('perp', 'BTC-USDT-USDT'))[1]).toBe('crowd')
    expect(questionsFor(one('spot', 'BTC-USDT'))).not.toContain('crowd')
  })

  test('a group of companies has reports to wait for, one of coins has none', () => {
    const group = (...members: Array<ReturnType<typeof coin>>) =>
      questionsFor({ kind: 'group', name: 'Mine', members })
    expect(group(company('NVDA'), company('AMD'))).toContain('reports')
    expect(group(company('NVDA'), coin('BTC'))).not.toContain('reports')
    expect(group(company('NVDA'), company('SPY'))).not.toContain('reports')
  })

  test('what goes in fits it too', () => {
    const of = (about: ReturnType<typeof one>) =>
      partsFor({ about, question: 'why' }).map(({ id }) => id)
    expect(of(one('spot', 'BTC-USDT'))).toEqual(
      expect.arrayContaining(['funds', 'network']),
    )
    for (const about of [one('stocks', 'NVDA'), one('nft', '0x1')])
      for (const id of of(about)) expect(['funds', 'network']).not.toContain(id)
  })
})
