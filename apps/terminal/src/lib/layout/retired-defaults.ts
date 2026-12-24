// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Boards the app used to open on.
 *
 * A board is written to storage the first time it is drawn, whether or not
 * anybody touched it. So "saved" does not mean "chosen", and shipping a better
 * default would reach new profiles only. What is saved here is compared with
 * the defaults of past releases: an exact match was never arranged by anyone
 * and gives way to today's default. One panel moved, added or resized and it
 * is somebody's board, which we never replace.
 *
 * When you change a default, add the shape it had to this list. Shapes are
 * written as `width[height:pane+pane|height:pane] …`, in whole percents.
 */
import { PANE_VIEW_SLOT } from './types'
import type { TerminalLayout } from './types'

const RETIRED: Record<string, ReadonlyArray<string>> = {
  'pairlens:terminal.layout': [
    '55[71:chart|24:positions+data-log+depth+pair-info+research+social|5:risk] 21[52:orderbook|48:trade-entry] 24[100:copilot]',
    '55[71:chart|24:trades+positions+data-log+depth+pair-info+research+social|5:risk] 21[52:orderbook|48:trade-entry] 24[100:copilot]',
    '79[71:chart|24:trades+positions+data-log+depth+pair-info|5:risk] 21[23:venue-ladder|34:orderbook|43:trade-entry]',
  ],
  'pairlens:terminal.layout.nft': [
    '57[18:nft-collection-header|46:chart|36:nft-sales+nft-items+nft-traits+nft-holdings] 22[58:nft-book|42:nft-ticket] 21[50:nft-listings|50:nft-offers]',
  ],
  'pairlens:discovery.layout': [
    '47[100:markets] 25[34:fear-greed|66:top-coins+watchlist] 28[100:news]',
    '55[12:market-pulse|61:movers|27:sector-tape] 19[100:news] 26[100:watchlist]',
  ],
  'pairlens:discovery.layout.perp': [
    '62[60:funding-matrix|40:basis-monitor] 38[56:open-interest|44:funding-extremes]',
  ],
  'pairlens:discovery.layout.dex': [
    '20[100:chains] 58[64:pool-map|36:liquidity-flow] 22[100:pool-detail]',
  ],
  'pairlens:discovery.layout.stocks': [
    '52[8:session|52:earnings-calendar|40:economic-calendar] 24[100:movers] 24[100:news]',
  ],
  'pairlens:discovery.layout.prediction': [
    '14[100:categories] 66[38:crypto-updown|62:event-board] 20[52:odds-movers|48:resolving-soon]',
  ],
  'pairlens:discovery.layout.nft': [
    '17[100:nft-chains] 60[22:nft-overview|78:nft-collections] 23[36:nft-movers|28:nft-mints|36:nft-tape]',
  ],
}

/** What a board looks like, whoever it belongs to: no ids, no open tab. */
export function layoutShape(layout: TerminalLayout): string {
  return layout.columns
    .map((column) => {
      const cells = column.cells.map(
        (cell) =>
          `${Math.round(cell.heightPercent)}:${cell.panes.map((pane) => pane.type).join('+')}`,
      )
      return `${Math.round(column.widthPercent)}[${cells.join('|')}]`
    })
    .join(' ')
}

/**
 * What the panels were pinned to: a market, a variable, a timeframe. Which tab
 * a panel shows is left out, because looking at Losers is not arranging a
 * board.
 */
function pins(layout: TerminalLayout): Array<string> {
  return layout.columns.flatMap((column) =>
    column.cells.flatMap((cell) =>
      cell.panes.flatMap((pane) => {
        const { [PANE_VIEW_SLOT]: _, ...overrides } = pane.overrides ?? {}
        const all = { ...overrides, ...pane.bindings }
        return Object.keys(all).length > 0 ? [JSON.stringify(all)] : []
      }),
    ),
  )
}

/** Whether two boards are the same one, whatever tab is open where. */
export function isSameBoard(a: TerminalLayout, b: TerminalLayout): boolean {
  return layoutShape(a) === layoutShape(b) && pins(a).join() === pins(b).join()
}

export function isRetiredDefault(
  storageKey: string,
  layout: TerminalLayout,
): boolean {
  const shapes = RETIRED[storageKey] as ReadonlyArray<string> | undefined
  return (
    shapes !== undefined &&
    shapes.includes(layoutShape(layout)) &&
    // A panel pinned to its own market is a choice, not a default.
    pins(layout).length === 0
  )
}
