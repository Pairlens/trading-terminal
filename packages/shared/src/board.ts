// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writing down a board.
 *
 * A saved layout is columns of cells of panes with an id on every one of them,
 * which makes sixty lines of a board anybody could draw in five. Here a board
 * is written the way it looks: columns left to right, and in each one the
 * cells from the top down, every one with its share in percent.
 *
 *     board(
 *       [79, [71, 'chart'], [24, 'trades', 'positions'], [5, 'risk']],
 *       [21, [52, 'orderbook'], [48, 'trade-entry']],
 *     )
 *
 * More than one name in a cell makes tabs, and the first one is open unless
 * another is wrapped in `open()`.
 *
 * Pane ids come from the pane's type, so the chart is `pane-chart` on every
 * ready-made board. That is on purpose: the board keeps a panel that is on both
 * the old and the new arrangement, so a chart moves to its new place with its
 * drawings and its zoom instead of loading again.
 */

/** What a pane opens pinned to: slot name to value, e.g. a timeframe. */
type Pins = Record<string, unknown>

export type BoardPane = string | { type: string; pins?: Pins; open?: boolean }

/** A share of the column's height, and what stands there. */
export type BoardCell = [height: number, ...panes: Array<BoardPane>]

/** A share of the board's width, and its cells from the top down. */
export type BoardColumn = [width: number, ...cells: Array<BoardCell>]

/** Structurally the terminal's `TerminalLayout`, with every field present. */
export type Board = {
  version: 1
  columns: Array<{
    id: string
    widthPercent: number
    cells: Array<{
      id: string
      heightPercent: number
      activeTabIndex: number
      panes: Array<{ id: string; type: string; overrides?: Pins }>
    }>
  }>
}

/** The tab a cell opens on, where it is not the first. */
export function open(pane: BoardPane): BoardPane {
  return { ...(typeof pane === 'string' ? { type: pane } : pane), open: true }
}

/** A chart that stands at its own timeframe beside the one you work in. */
export function chartAt(timeframe: string): BoardPane {
  return { type: 'chart', pins: { 'active-timeframe': timeframe } }
}

/** A list that opens on one of its own tabs, e.g. the losers of Movers. */
export function viewOf(type: string, view: string): BoardPane {
  return { type, pins: { view } }
}

/** A pane that keeps its own market, whatever the board is on. */
export function onPair(
  type: string,
  pair: { pairKey: string; market: string },
): BoardPane {
  return { type, pins: { 'active-pair': pair } }
}

/**
 * A Web panel on one of the sites it knows by name. It opens the site on what
 * is on the chart and follows it, so a board never has to carry an address.
 */
export function webAt(site: string): BoardPane {
  return { type: 'web', pins: { site } }
}

export function board(...columns: Array<BoardColumn>): Board {
  const taken = new Set<string>()
  const idFor = (type: string, pins: Pins | undefined): string => {
    const words = Object.values(pins ?? {}).filter((v) => typeof v === 'string')
    const name = ['pane', type, ...words].join('-')
    let id = name
    for (let n = 2; taken.has(id); n++) id = `${name}-${n}`
    taken.add(id)
    return id
  }

  return {
    version: 1,
    columns: columns.map(([widthPercent, ...cells], c) => ({
      id: `col-${c + 1}`,
      widthPercent,
      cells: cells.map(([heightPercent, ...panes], r) => {
        const written = panes.map((pane) =>
          typeof pane === 'string' ? { type: pane } : pane,
        )
        return {
          id: `cell-${c + 1}-${r + 1}`,
          heightPercent,
          activeTabIndex: Math.max(
            0,
            written.findIndex((pane) => pane.open),
          ),
          panes: written.map(({ type, pins }) => ({
            id: idFor(type, pins),
            type,
            ...(pins ? { overrides: pins } : {}),
          })),
        }
      }),
    })),
  }
}
