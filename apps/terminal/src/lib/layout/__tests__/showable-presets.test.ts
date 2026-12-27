// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { board, webAt } from '@pairlens/shared/board'

import { desktopPanels, paneTypesOf } from '../desktop-panels'
import { showablePresets } from '../use-route-presets'
import type { PaneDefinition } from '../types'
import type { RoutePreset } from '@/lib/workspace-store/catalog'

const def = (type: string, more: Partial<PaneDefinition> = {}) =>
  [type, { type, labelKey: type, icon: 'Plus', ...more }] as const

const DEFS = Object.fromEntries([
  def('chart'),
  def('orderbook'),
  def('trades'),
  def('web', { requiresDesktop: true }),
]) as Record<string, PaneDefinition>

const preset = (label: string, layout: RoutePreset['layout']): RoutePreset => ({
  label,
  layout,
})

describe('the boards a menu offers', () => {
  const withWeb = preset(
    'Chart and X',
    board([60, [100, 'chart']], [40, [100, webAt('x')]]),
  )

  test('leave out what only the desktop app can show, and only in a browser', () => {
    expect(desktopPanels(withWeb.layout, DEFS)).toEqual(['web'])
    expect(showablePresets({ a: withWeb }, DEFS, false)).toEqual({})
    expect(Object.keys(showablePresets({ a: withWeb }, DEFS, true))).toEqual([
      'a',
    ])
  })

  test('close the gap a switched-off plugin leaves behind', () => {
    const { a } = showablePresets(
      {
        a: preset(
          'Perps',
          board(
            [50, [30, 'funding-belt'], [70, 'chart']],
            [30, [100, 'orderbook', 'trades']],
            [20, [100, 'margin-health']],
          ),
        ),
      },
      DEFS,
      false,
    )
    expect(paneTypesOf(a.layout)).toEqual(['chart', 'orderbook', 'trades'])
    expect(a.layout.columns).toHaveLength(2)
    expect(
      Math.round(a.layout.columns.reduce((s, c) => s + c.widthPercent, 0)),
    ).toBe(100)
    expect(a.layout.columns[0].cells).toHaveLength(1)
  })

  test('drop a board nothing is left of', () => {
    const gone = preset('Liquidations', board([100, [100, 'liquidation-map']]))
    expect(showablePresets({ gone }, DEFS, true)).toEqual({})
  })

  test('always keep the way back to the board the page opens on', () => {
    const home = preset('Default', board([100, [100, 'liquidation-map']]))
    expect(showablePresets({ home }, DEFS, false)).toEqual({ home })
  })
})
