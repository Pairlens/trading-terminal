// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'

import type { TerminalLayout } from '@/lib/layout/types'
import { PANEL_READS, panelsOf } from '@/components/discovery/discovery-warmers'
import { discoveryWorkspaceFor } from '@/lib/layout/workspaces/discovery-workspace'

/** Panels of the ready-made boards that nothing is fetched ahead for. */
const NOT_AHEAD: Record<string, string> = {
  'liquidity-flow': 'the swaps of the pool panel, asked for with that one',
  watchlist: 'live prices, and the pairs are in the list every board shares',
  heatmap: 'the coins every crypto board already has',
  'futures-positions': 'an account of the user: read when it is looked at',
  'prediction-positions': 'an account of the user: read when it is looked at',
  'nft-chains': 'the overview, asked for with the collections',
  'nft-overview': 'the overview, asked for with the collections',
  'nft-movers': 'one history per collection, on an hourly allowance',
  'nft-mints': 'an hourly allowance',
  'nft-tape': 'an hourly allowance',
}

describe('what is asked for before a class of Discovery is opened', () => {
  test.each([...INSTRUMENT_CLASSES])(
    'every panel on the %s boards is fetched ahead or says why not',
    (cls) => {
      const { defaultPreset, widePreset } = discoveryWorkspaceFor(cls)
      const missing = [defaultPreset, widePreset]
        .flatMap((layout) => (layout ? panelsOf(layout).all : []))
        .filter((type) => !PANEL_READS[type] && !NOT_AHEAD[type])
      expect(missing).toEqual([])
    },
  )

  test('only the open tab of a place counts as on show', () => {
    const pane = (type: string) => ({ id: type, type })
    const layout: TerminalLayout = {
      version: 1,
      columns: [
        {
          id: 'a',
          widthPercent: 100,
          cells: [
            {
              id: 'b',
              heightPercent: 100,
              activeTabIndex: 1,
              panes: [pane('news'), pane('movers')],
            },
          ],
        },
      ],
    }
    expect(panelsOf(layout)).toEqual({
      all: ['news', 'movers'],
      open: ['movers'],
    })
  })
})
