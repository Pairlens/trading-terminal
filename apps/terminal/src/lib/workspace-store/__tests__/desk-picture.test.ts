// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the store looks at a board with: a layout of its own, something to show
 * in it, and a size it would really have.
 */
import { describe, expect, test } from 'bun:test'

import { BUILTIN_WORKSPACE_TEMPLATES } from '../catalog'
import { drawPane } from '../desk-drawing'
import {
  answers,
  busiestOf,
  pictureOf,
  pictureSize,
  reachable,
  shareElsewhere,
  startOf,
} from '../desk-picture'
import type { MarketOption } from '@/hooks/use-available-markets'
import type { TerminalLayout } from '@/lib/layout/types'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'

const BOARDS = [
  ...BUILTIN_WORKSPACE_TEMPLATES,
  ...BOOTSTRAP_PLUGINS.flatMap(
    ({ manifest }) => manifest.contributes?.workspaces ?? [],
  ),
] as Array<(typeof BUILTIN_WORKSPACE_TEMPLATES)[number]>

const panesOf = (layout: TerminalLayout) =>
  layout.columns.flatMap((column) => column.cells.flatMap((cell) => cell.panes))

const board = (...panes: TerminalLayout['columns'][number]['cells']) =>
  ({
    version: 1,
    columns: [{ id: 'a', widthPercent: 100, cells: panes }],
  }) satisfies TerminalLayout

const cell = (
  id: string,
  ...panes: Array<
    TerminalLayout['columns'][number]['cells'][number]['panes'][number]
  >
) => ({ id, heightPercent: 50, activeTabIndex: 0, panes })

const market = (
  value: string,
  assetClasses: Array<string>,
  more: Partial<MarketOption> = {},
) => ({ value, label: value, assetClasses, ...more }) as MarketOption

const OKX = market('okx', ['crypto-spot'])
const PERPS = market('okx-futures', ['crypto-futures'])

describe('the layout a board is looked at in', () => {
  test('has every panel of the board, and no name one of its panels has', () => {
    for (const { id, layout, variables } of BOARDS) {
      const picture = pictureOf(layout, variables ?? [])
      const own = panesOf(layout)
      const seen = panesOf(picture)
      expect(
        seen.map((pane) => pane.type),
        id,
      ).toEqual(own.map((pane) => pane.type))
      const names = new Set(own.map((pane) => pane.id))
      expect(
        seen.filter((pane) => names.has(pane.id)),
        id,
      ).toEqual([])
    }
  })

  test('never has an account in it', () => {
    const layout = board(
      cell('c', {
        id: 'p',
        type: 'trade-entry',
        bindings: { 'active-pair': 'pair', 'active-wallet': 'wallet' },
      }),
    )
    const picture = pictureOf(layout, [
      {
        name: 'pair',
        label: 'Pair',
        type: 'pair',
        defaultValue: { pairKey: 'BTC-USDT', market: 'okx' },
      },
      {
        name: 'wallet',
        label: 'Account',
        type: 'wallet',
        defaultValue: { id: 'mine' },
      },
    ])
    expect(panesOf(picture)).toEqual([
      { id: 'store-picture:p', type: 'trade-entry' },
    ])
  })

  test('says on each chart which pair is on it, where there are several', () => {
    const chart = (id: string, name: string) => ({
      id,
      type: 'chart',
      bindings: { 'active-pair': name },
    })
    const start = (name: string, pairKey: string) => ({
      name,
      label: name,
      type: 'pair' as const,
      defaultValue: { pairKey, market: 'okx' },
    })
    const picture = pictureOf(
      board(cell('1', chart('p1', 'one')), cell('2', chart('p2', 'two'))),
      [start('one', 'BTC-USDT'), start('two', 'ETH-USDT')],
    )
    expect(
      panesOf(picture).map((pane) => pane.overrides?.['active-pair']),
    ).toEqual([
      { pairKey: 'BTC-USDT', market: 'okx' },
      { pairKey: 'ETH-USDT', market: 'okx' },
    ])
  })

  test('is less for a shared board that is broken, and does not throw', () => {
    const broken = [
      {},
      { columns: null },
      { columns: [{ cells: null }] },
      { columns: [{ cells: [{ panes: [] }] }] },
    ] as Array<unknown>
    for (const layout of broken) {
      expect(pictureOf(layout as TerminalLayout, []).columns).toEqual([])
    }
  })
})

describe('where the example is looked at', () => {
  const place = { pairKey: 'BTC-USDT', market: 'binance' }

  test('is the exchange of the board, or another one for the same thing', () => {
    expect(reachable(place, [market('binance', ['crypto-spot'])])).toBe(place)
    expect(reachable(place, [PERPS, OKX])).toEqual({
      pairKey: 'BTC-USDT',
      market: 'okx',
    })
    expect(reachable(place, [PERPS])).toBeNull()
  })

  test('is nowhere else for what lives on one chain', () => {
    const token = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm-USDC'
    expect(
      reachable({ pairKey: token, market: 'jupiter' }, [
        market('ethereum', ['crypto-dex']),
      ]),
    ).toBeNull()
  })

  test('is never an exchange that cannot answer here', () => {
    const noKey = () => false
    expect(answers(OKX, 'ES', noKey)).toBe(true)
    expect(answers({ ...OKX, desktopOnly: true }, 'ES', noKey)).toBe(false)
    const broker = market('alpaca', ['equities'], {
      credentialedMarketData: true,
    })
    expect(answers(broker, 'ES', noKey)).toBe(false)
    expect(answers(broker, 'ES', (id) => id === 'alpaca')).toBe(true)
    expect(answers(market('bybit', ['crypto-spot']), 'US', noKey)).toBe(false)
  })

  test('a share has a price without a broker, on the panels that show one', () => {
    const apple = { pairKey: 'AAPL', market: 'alpaca' }
    const alpaca = market('alpaca', ['equities'])
    expect(shareElsewhere(apple, [alpaca, PERPS])).toBeNull()
    expect(shareElsewhere(place, [PERPS])).toBeNull()
    const elsewhere = shareElsewhere(apple, [PERPS])
    expect(elsewhere).toEqual({
      pairKey: 'AAPL-USDT-USDT',
      market: 'okx-futures',
    })

    const stocks = BOARDS.find(({ id }) => id === 'template:equities-terminal')!
    expect(startOf(stocks.variables ?? [])).toBeNull()
    const told = panesOf(
      pictureOf(stocks.layout, [], (at) => at, elsewhere),
    ).filter((pane) => pane.overrides)
    expect(told.map((pane) => pane.type).sort()).toEqual([
      'chart',
      'level-1',
      'trades',
    ])
  })
})

test('a board about predictions opens on the question most money is on', () => {
  const event = (id: string, volume: number | null) =>
    ({ id, volume, markets: [] }) as unknown as Parameters<
      typeof busiestOf
    >[0][number]['events'][number]
  expect(
    busiestOf([
      { market: 'kalshi', events: [event('rain', 12), event('fed', 900)] },
      { market: 'polymarket', events: [event('new', null), event('cup', 5e6)] },
    ]),
  ).toEqual({ pairKey: 'cup', market: 'polymarket' })
  expect(busiestOf([{ market: 'kalshi', events: [] }])).toBeNull()
})

describe('the size it is laid out at', () => {
  test('is a window somebody has, drawn smaller and never larger', () => {
    for (const box of [
      { width: 636, height: 356 },
      { width: 920, height: 600 },
      { width: 2900, height: 1100 },
    ]) {
      for (const columns of [0, 1, 3, 5, 9]) {
        const { width, height, scale } = pictureSize(columns, box)
        expect(scale).toBeLessThanOrEqual(1)
        expect(width).toBeGreaterThanOrEqual(1100)
        expect(height).toBeGreaterThanOrEqual(400)
        expect(width * scale).toBeCloseTo(box.width, 0)
        expect(Math.abs(height * scale - box.height)).toBeLessThan(1)
      }
    }
  })
})

test('one panel can be drawn by itself, whatever is in it', () => {
  const box = { width: 400, height: 300, scale: 2 }
  for (const { layout } of BOARDS) {
    for (const { type } of panesOf(layout)) {
      const marks = drawPane(type, box, 'seed')
      expect(marks.length, type).toBeGreaterThan(0)
      for (const mark of marks) expect(mark.d, type).not.toContain('NaN')
    }
  }
  expect(drawPane('chart', { width: 9, height: 4, scale: 2 })).toEqual([])
})
