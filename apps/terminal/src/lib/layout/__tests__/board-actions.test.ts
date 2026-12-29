// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the assistant can do with the board on screen, with a real reducer. */
import { beforeEach, describe, expect, test } from 'bun:test'

import { buildBoardActions } from '../board-actions'
import { layoutReducer } from '../reducer'
import { boardVariableOf, chartsOf } from '../several-charts'
import type { PaneDefinition, TerminalLayout, WorkspaceConfig } from '../types'
import { paneReader } from '@/lib/assistant-core/board-panes'

const PAIR = 'workspace:active-pair' as const
const definitions: Record<string, PaneDefinition> = {
  chart: { type: 'chart', labelKey: 'c', icon: 'X', requires: [PAIR] },
  orderbook: { type: 'orderbook', labelKey: 'o', icon: 'X', requires: [PAIR] },
  watchlist: { type: 'watchlist', labelKey: 'w', icon: 'X', singleton: true },
}
const one = (bound: boolean): TerminalLayout => ({
  version: 1,
  columns: [
    {
      id: 'c',
      widthPercent: 100,
      cells: [
        {
          id: 'e',
          heightPercent: 100,
          activeTabIndex: 0,
          panes: [
            {
              id: 'first',
              type: 'chart',
              ...(bound ? { bindings: { 'active-pair': '$pair' } } : {}),
            },
          ],
        },
      ],
    },
  ],
})
const page: WorkspaceConfig = {
  storageKey: 'page',
  defaultPreset: one(false),
  presets: {},
}
const saved: WorkspaceConfig = {
  ...page,
  id: 'ws1',
  variables: [{ name: '$pair', label: 'Pair', type: 'pair' }],
}
const btc = { pairKey: 'BTC-USDT', market: 'okx' }

let layout: TerminalLayout
let workspace: WorkspaceConfig
let pair: typeof btc | null
let lit: Array<string>

const actions = buildBoardActions({
  now: () => ({
    layout,
    definitions,
    workspace,
    pair,
    variable: boardVariableOf(workspace.variables),
    valueOf: (name) => (name === '$pair' ? pair : undefined),
    timeframe: '15m',
  }),
  dispatch: (action) => {
    layout = layoutReducer(layout, action, definitions, workspace)
  },
  applyBoard: (next) => {
    layout = next
  },
  read: paneReader({
    getMarketData: () => ({
      availableMarkets: [
        { marketId: 'okx', displayName: 'OKX', assetClasses: ['crypto-spot'] },
        {
          marketId: 'kraken',
          displayName: 'Kraken',
          assetClasses: ['crypto-spot'],
        },
      ],
    }),
    getFocus: () => (pair ? { pair: pair.pairKey, market: pair.market } : null),
  }),
  light: (type) => lit.push(type),
})
const run = (name: string, args: unknown = {}) =>
  actions.find((action) => action.name === name)!.execute(args) as Record<
    string,
    unknown
  >
const shown = () =>
  chartsOf(layout).map(({ overrides }) => overrides?.['active-pair'] ?? 'board')
const eth = { pairKey: 'ETH-USDT', market: 'okx' }

beforeEach(() => {
  layout = one(true)
  workspace = saved
  pair = btc
  lit = []
})

describe('add_pane', () => {
  test('a chart of another coin, beside the one that is there', () => {
    const answer = run('add_pane', { paneType: 'chart', pair: 'ETH' })
    expect(answer).toMatchObject({ added: 'chart', shows: eth })
    expect(shown()).toEqual(['board', eth])
    expect(chartsOf(layout)[1].id).toBe(answer.paneId as string)
    expect(lit).toEqual(['chart'])
  })

  test('the board’s own pair is followed, not written down', () => {
    run('add_pane', { paneType: 'orderbook', pair: 'BTC-USDT' })
    expect(layout.columns[1].cells[0].panes[0].overrides).toBeUndefined()
  })

  test('says why nothing was added', () => {
    const before = layout
    expect(run('add_pane', { paneType: 'moon' }).error).toContain('moon')
    expect(
      run('add_pane', { paneType: 'watchlist', pair: 'ETH' }).error,
    ).toContain('no pair')
    expect(
      run('add_pane', { paneType: 'chart', pair: 'ETH', market: 'nowhere' })
        .error,
    ).toContain('nowhere')
    expect(
      run('add_pane', { paneType: 'chart', timeframe: '7q' }).error,
    ).toContain('7q')
    expect(layout).toBe(before)
    run('add_pane', { paneType: 'watchlist' })
    expect(run('add_pane', { paneType: 'watchlist' }).error).toContain(
      'only one',
    )
    for (let i = 0; i < 6; i++) run('add_pane', { paneType: 'chart' })
    expect(layout.columns).toHaveLength(8)
    expect(run('add_pane', { paneType: 'chart' }).error).toContain('8 columns')
  })
})

describe('set_pane_pair', () => {
  test('one chart changes, and goes back to the board', () => {
    const { paneId } = run('add_pane', { paneType: 'chart' })
    run('set_pane_pair', { paneId, pair: 'ETH-USDT', timeframe: '4h' })
    expect(shown()).toEqual(['board', eth])
    expect(chartsOf(layout)[1].overrides?.['active-timeframe']).toBe('4h')
    run('set_pane_pair', { paneId, pair: 'board' })
    expect(shown()).toEqual(['board', 'board'])
    expect(chartsOf(layout)[1]).toMatchObject({
      bindings: { 'active-pair': '$pair' },
      overrides: { 'active-timeframe': '4h' },
    })
  })

  test('says what it cannot find', () => {
    expect(
      run('set_pane_pair', { paneId: 'gone', pair: 'ETH' }).error,
    ).toContain('gone')
    pair = null
    expect(
      run('set_pane_pair', { paneId: 'first', pair: 'board' }).error,
    ).toContain('no pair of its own')
  })
})

describe('apply_board_layout', () => {
  const four = {
    layout: {
      columns: ['BTC', 'XRP', 'ETH', 'PEPE'].map((coin) => ({
        cells: [{ panes: [{ type: 'chart', pair: coin }] }],
      })),
    },
  }
  const pairs = ['XRP-USDT', 'ETH-USDT', 'PEPE-USDT'].map((pairKey) => ({
    pairKey,
    market: 'okx',
  }))

  test('it asks first', () => {
    expect(
      actions.find(({ name }) => name === 'apply_board_layout')?.needsApproval,
    ).toBe(true)
  })

  test('four coins on a workspace', () => {
    run('apply_board_layout', four)
    expect(shown()).toEqual(['board', ...pairs])
    for (const { bindings } of chartsOf(layout))
      expect(bindings).toEqual({ 'active-pair': '$pair' })
  })

  test('four coins on a page, each with its own stream', () => {
    workspace = page
    run('apply_board_layout', four)
    expect(shown()).toEqual(['board', ...pairs])
    expect(
      chartsOf(layout).map((pane) => pane.overrides?.['active-timeframe']),
    ).toEqual([undefined, '15m', '15m', '15m'])
  })

  test('a workspace without a pair writes one on every panel', () => {
    workspace = { ...saved, variables: [] }
    pair = null
    run('apply_board_layout', {
      layout: {
        columns: [
          { cells: [{ panes: [{ type: 'chart', pair: 'ETH' }] }] },
          { cells: [{ panes: ['orderbook'] }, { panes: ['watchlist'] }] },
        ],
      },
    })
    expect(shown()).toEqual([eth])
    const [book, list] = layout.columns[1].cells.map(({ panes }) => panes[0])
    expect(book.overrides).toEqual({ 'active-pair': eth })
    expect(list.overrides).toBeUndefined()
  })

  test('what is read back is what was asked for', () => {
    run('apply_board_layout', four)
    expect(run('list_workspace_panes')).toMatchObject({
      pair: btc,
      open: [
        { type: 'chart' },
        ...pairs.map(({ pairKey, market }) => ({
          type: 'chart',
          pair: pairKey,
          market,
        })),
      ],
    })
  })
})
