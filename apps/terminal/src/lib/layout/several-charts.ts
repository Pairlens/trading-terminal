// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * More than one chart on a board.
 *
 * A page has one stream of its own, and one chart that follows the page can
 * use it: the engine, the drawings and the timeframe in it belong to one
 * chart. A chart with a timeframe of its own gets a stream of its own, so
 * that is what the second one starts with. It also opens on the interval of
 * the chart beside it, which is what somebody who compares two coins wants.
 */
import type {
  PaneInstance,
  TerminalLayout,
  WorkspaceVariableDefinition,
} from './types'
import { useLookingAtStore } from '@/stores/looking-at-store'

type Place = { pairKey: string; market: string }

export const CHART = 'chart'
export const PAIR_SLOT = 'active-pair'
export const TIMEFRAME_SLOT = 'active-timeframe'

/** The interval of the chart somebody used last. */
export const timeframeInUse = (): string =>
  useLookingAtStore.getState().charts.at(-1)?.chart.timeframe ?? '15m'

/** Every chart on a board, in reading order. */
export function chartsOf(layout: TerminalLayout): Array<PaneInstance> {
  return layout.columns
    .flatMap((column) => column.cells)
    .flatMap((cell) => cell.panes)
    .filter((pane) => pane.type === CHART)
}

export function hasOwnTimeframe(pane: PaneInstance): boolean {
  return Boolean(
    pane.overrides?.[TIMEFRAME_SLOT] ?? pane.bindings?.[TIMEFRAME_SLOT],
  )
}

/** Charts that are of whatever this variable, or the page, is of. */
export function chartsFollowing(
  layout: TerminalLayout,
  variable: string | undefined,
): Array<PaneInstance> {
  return chartsOf(layout).filter(
    (pane) =>
      !pane.overrides?.[PAIR_SLOT] && pane.bindings?.[PAIR_SLOT] === variable,
  )
}

/** Whether the page's own stream already belongs to a chart. */
export function pageStreamTaken(
  layout: TerminalLayout,
  exceptId?: string,
): boolean {
  return chartsFollowing(layout, undefined).some(
    (pane) => pane.id !== exceptId && !hasOwnTimeframe(pane),
  )
}

/** What a new chart starts with, next to the ones already there. */
export function secondChartStart(
  layout: TerminalLayout,
  timeframe: string,
  overrides?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (chartsOf(layout).length === 0 || overrides?.[TIMEFRAME_SLOT]) {
    return overrides
  }
  return { ...overrides, [TIMEFRAME_SLOT]: timeframe }
}

/** The variable a workspace's panels follow, when it has one. */
export const boardVariableOf = (
  variables: ReadonlyArray<WorkspaceVariableDefinition> | undefined,
): string | undefined => variables?.find((one) => one.type === 'pair')?.name

const pairOf = (pane: PaneInstance) =>
  pane.overrides?.[PAIR_SLOT] as Place | undefined

/** The first pair a panel of this board was told to show. */
export function firstPairOn(layout: TerminalLayout): Place | null {
  for (const column of layout.columns) {
    for (const pane of column.cells.flatMap((cell) => cell.panes)) {
      const pair = pairOf(pane)
      if (pair) return pair
    }
  }
  return null
}

/**
 * A board written in one go, where every panel says what it is of, on the
 * board it is for. What is of the board's own pair follows it, so that
 * changing the pair moves the chart, the book and the ticket together.
 */
export function followBoardPair(
  layout: TerminalLayout,
  boardPair: Place | null,
  /** On a page: the timeframe of every chart but the one on its own stream. */
  pageTimeframe?: string,
): TerminalLayout {
  let streamTaken = false
  const settle = (pane: PaneInstance): PaneInstance => {
    const pair = pairOf(pane)
    const { [PAIR_SLOT]: _, ...rest } = pane.overrides ?? {}
    const follows =
      !pair ||
      (pair.pairKey === boardPair?.pairKey && pair.market === boardPair.market)
    const overrides = follows ? rest : { ...rest, [PAIR_SLOT]: pair }
    if (pageTimeframe && pane.type === CHART && !overrides[TIMEFRAME_SLOT]) {
      if (follows && !streamTaken) streamTaken = true
      else overrides[TIMEFRAME_SLOT] = pageTimeframe
    }
    return {
      id: pane.id,
      type: pane.type,
      ...(pane.bindings ? { bindings: pane.bindings } : {}),
      ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
    }
  }
  return {
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      cells: column.cells.map((cell) => ({
        ...cell,
        panes: cell.panes.map(settle),
      })),
    })),
  }
}
