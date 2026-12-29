// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Four coins on one board. A workspace takes as many charts as somebody puts
 * there, each of a pair of its own, and none of them takes the board's own
 * pair with it: that is what the book and the ticket are of.
 */
import { describe, expect, test } from 'bun:test'

import { pairlensCoreManifest } from '@pairlens/plugins/pairlens-core'
import { canAddPane, isOnePerBoard, layoutReducer } from '../reducer'
import {
  boardVariableOf,
  chartsFollowing,
  chartsOf,
  firstPairOn,
  followBoardPair,
  pageStreamTaken,
  secondChartStart,
} from '../several-charts'
import type {
  LayoutAction,
  PaneDefinition,
  PaneInstance,
  TerminalLayout,
  WorkspaceConfig,
} from '../types'

const at = (pairKey: string, market = 'okx') => ({ pairKey, market })
const chart = (
  id: string,
  extra: Partial<PaneInstance> = {},
): PaneInstance => ({
  id,
  type: 'chart',
  ...extra,
})
const pinned = (id: string, pair: string, timeframe?: string) =>
  chart(id, {
    overrides: {
      'active-pair': at(pair),
      ...(timeframe ? { 'active-timeframe': timeframe } : {}),
    },
  })
const board = (...panes: Array<PaneInstance>): TerminalLayout => ({
  version: 1,
  columns: panes.map((pane, i) => ({
    id: `c${i}`,
    widthPercent: 100 / panes.length,
    cells: [
      { id: `e${i}`, heightPercent: 100, activeTabIndex: 0, panes: [pane] },
    ],
  })),
})
const PAIR = 'workspace:active-pair' as const
const defs: Record<string, PaneDefinition> = {
  chart: { type: 'chart', labelKey: 'c', icon: 'X', requires: [PAIR] },
  ticket: {
    type: 'ticket',
    labelKey: 't',
    icon: 'X',
    singleton: true,
    requires: [PAIR],
  },
  watchlist: { type: 'watchlist', labelKey: 'w', icon: 'X', singleton: true },
}
const page: WorkspaceConfig = {
  storageKey: 'page',
  defaultPreset: board(chart('p1')),
  presets: {},
}
const saved: WorkspaceConfig = { ...page, id: 'ws1', variables: [] }
const does = (
  layout: TerminalLayout,
  workspace: WorkspaceConfig,
  ...actions: Array<LayoutAction>
) =>
  actions.reduce(
    (now, action) => layoutReducer(now, action, defs, workspace),
    layout,
  )
const widths = (layout: TerminalLayout) =>
  layout.columns.map((column) => Math.round(column.widthPercent))

describe('how many of a panel fit', () => {
  test('the chart Pairlens ships is not one of a kind', () => {
    const panel = pairlensCoreManifest.contributes?.panels?.find(
      ({ id }) => id === 'chart',
    )
    expect(panel?.requires).toContain('workspace:active-pair')
    expect(panel?.singleton ?? false).toBe(false)
  })

  test('charts fit on a page and on a workspace', () => {
    for (const workspace of [page, saved])
      expect(canAddPane('chart', defs, workspace, board(chart('p1')))).toBe(
        true,
      )
  })

  test('a workspace takes a second ticket, a page does not', () => {
    expect(isOnePerBoard(defs.ticket, saved)).toBe(false)
    expect(isOnePerBoard(defs.ticket, page)).toBe(true)
  })

  test('one watchlist is enough anywhere: it is of no pair', () => {
    for (const workspace of [page, saved, undefined])
      expect(isOnePerBoard(defs.watchlist, workspace)).toBe(true)
  })
})

describe('adding charts', () => {
  const add = (paneId: string, pair: string): LayoutAction => ({
    type: 'ADD_PANE_NEW_COLUMN',
    paneType: 'chart',
    columnIndex: 8,
    overrides: { 'active-pair': at(pair) },
    paneId,
  })

  test('three in one go land in order, each with its pair', () => {
    const after = does(
      board(chart('btc')),
      saved,
      add('eth', 'ETH-USDT'),
      add('xrp', 'XRP-USDT'),
      add('pepe', 'PEPE-USDT'),
    )
    expect(chartsOf(after).map(({ id }) => id)).toEqual([
      'btc',
      'eth',
      'xrp',
      'pepe',
    ])
    expect(chartsOf(after)[2].overrides).toEqual({
      'active-pair': at('XRP-USDT'),
    })
  })

  test('two charts beside each other are as wide', () => {
    expect(
      widths(does(board(chart('btc')), saved, add('eth', 'ETH-USDT'))),
    ).toEqual([50, 50])
  })

  test('the second opens on the interval of the first', () => {
    expect(secondChartStart(board(chart('btc')), '4h')).toEqual({
      'active-timeframe': '4h',
    })
    // The first one goes by the page, and one that says so is believed.
    expect(secondChartStart(board(), '4h')).toBeUndefined()
    const own = { 'active-timeframe': '1d' }
    expect(secondChartStart(board(chart('btc')), '4h', own)).toBe(own)
  })

  test('to follow a variable is to give up the pair it was held on', () => {
    const after = does(board(pinned('eth', 'ETH-USDT', '1h')), saved, {
      type: 'SET_PANE_BINDING',
      paneId: 'eth',
      slot: 'active-pair',
      variableName: '$pair',
    })
    expect(chartsOf(after)[0]).toEqual(
      chart('eth', {
        overrides: { 'active-timeframe': '1h' },
        bindings: { 'active-pair': '$pair' },
      }),
    )
  })
})

describe('who follows the board', () => {
  test('one chart has the stream of the page', () => {
    expect(pageStreamTaken(board(pinned('eth', 'ETH-USDT')))).toBe(false)
    const two = board(chart('btc'), pinned('eth', 'ETH-USDT'))
    expect(pageStreamTaken(two)).toBe(true)
    expect(pageStreamTaken(two, 'btc')).toBe(false)
  })

  test('charts of one variable are found, held ones are not', () => {
    const bound = { bindings: { 'active-pair': '$pair' } }
    const layout = board(
      chart('a', bound),
      chart('b', { ...bound, overrides: { 'active-pair': at('ETH-USDT') } }),
      chart('c', { bindings: { 'active-pair': '$pair2' } }),
    )
    expect(chartsFollowing(layout, '$pair').map(({ id }) => id)).toEqual(['a'])
  })

  test('the pair of a workspace is its first pair variable', () => {
    expect(
      boardVariableOf([
        { name: '$wallet', label: 'Account', type: 'wallet' },
        { name: '$pair', label: 'Pair', type: 'pair' },
      ]),
    ).toBe('$pair')
    expect(boardVariableOf([])).toBeUndefined()
  })
})

describe('a board written in one go', () => {
  const written = board(
    pinned('btc', 'BTC-USDT'),
    pinned('eth', 'ETH-USDT'),
    chart('rest'),
  )

  test('what is of the board’s pair follows it, the others keep theirs', () => {
    const [btc, eth, rest] = chartsOf(followBoardPair(written, at('BTC-USDT')))
    expect(btc).toEqual(chart('btc'))
    expect(eth).toEqual(pinned('eth', 'ETH-USDT'))
    expect(rest).toEqual(chart('rest'))
  })

  test('the same coin on another exchange is another pair', () => {
    const [btc] = chartsOf(followBoardPair(written, at('BTC-USDT', 'kraken')))
    expect(btc).toEqual(pinned('btc', 'BTC-USDT'))
  })

  test('on a page every chart but the first has a stream of its own', () => {
    expect(
      chartsOf(followBoardPair(written, at('BTC-USDT'), '15m')).map(
        ({ overrides }) => overrides?.['active-timeframe'],
      ),
    ).toEqual([undefined, '15m', '15m'])
  })

  test('the first pair it names', () => {
    expect(firstPairOn(written)).toEqual(at('BTC-USDT'))
    expect(firstPairOn(board(chart('a')))).toBeNull()
  })
})
