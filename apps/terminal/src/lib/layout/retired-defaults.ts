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
 *
 * `~` stands for a panel that sized itself. Up to 0.9 a column that held one
 * was saved again on every visit, with the other panels scaled to add up to
 * 100: 23/34/43 read 28/42/30 after one visit and 31/46/23 after two, and
 * nobody had touched it. What never changed is how the others share the room,
 * so in such a column their heights are written without it: 40/60/~.
 */
import { PANE_VIEW_SLOT } from './types'
import type { LayoutColumn, TerminalLayout } from './types'

const RETIRED: Record<string, ReadonlyArray<string>> = {
  'pairlens:terminal.layout': [
    '55[75:chart|25:positions+data-log+depth+pair-info+research+social|~:risk] 21[100:orderbook|~:trade-entry] 24[100:copilot]',
    '55[75:chart|25:trades+positions+data-log+depth+pair-info+research+social|~:risk] 21[100:orderbook|~:trade-entry] 24[100:copilot]',
    '79[75:chart|25:trades+positions+data-log+depth+pair-info|~:risk] 21[40:venue-ladder|60:orderbook|~:trade-entry]',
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
    '52[~:session|57:earnings-calendar|43:economic-calendar] 24[100:movers] 24[100:news]',
  ],
  'pairlens:discovery.layout.prediction': [
    '14[100:categories] 66[38:crypto-updown|62:event-board] 20[52:odds-movers|48:resolving-soon]',
  ],
  'pairlens:discovery.layout.nft': [
    '17[100:nft-chains] 60[22:nft-overview|78:nft-collections] 23[36:nft-movers|28:nft-mints|36:nft-tape]',
  ],
}

/** `sized` says which cells sized themselves, and are left out of the count. */
function columnShape(
  column: LayoutColumn,
  sized: ReadonlyArray<boolean> = [],
): string {
  const rest = column.cells.filter((_, i) => !sized[i])
  const total = sized.includes(true)
    ? rest.reduce((sum, cell) => sum + cell.heightPercent, 0)
    : 100
  const cells = column.cells.map((cell, i) => {
    const height = sized[i]
      ? '~'
      : Math.round((cell.heightPercent / total) * 100)
    return `${height}:${cell.panes.map((pane) => pane.type).join('+')}`
  })
  return `${Math.round(column.widthPercent)}[${cells.join('|')}]`
}

/** What a board looks like, whoever it belongs to: no ids, no open tab. */
export function layoutShape(layout: TerminalLayout): string {
  return layout.columns.map((column) => columnShape(column)).join(' ')
}

function hasShape(layout: TerminalLayout, shape: string): boolean {
  const columns = shape.split(' ')
  return (
    columns.length === layout.columns.length &&
    columns.every((written, i) => {
      const heights = written.split(/[[|]/).slice(1)
      const sized = heights.map((cell) => cell.startsWith('~'))
      return columnShape(layout.columns[i], sized) === written
    })
  )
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
    shapes.some((shape) => hasShape(layout, shape)) &&
    // A panel pinned to its own market is a choice, not a default.
    pins(layout).length === 0
  )
}
