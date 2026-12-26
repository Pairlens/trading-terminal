// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The things a report is about, side by side: a chart each. */
import type { AskInstrument } from './ask'
import type { LayoutCell, TerminalLayout } from '@/lib/layout/types'
import { layoutId } from '@/lib/layout/utils'

/** More charts than this and none of them can be read. */
export const MOST_CHARTS = 12

/** An event is no chart, and one venue may hold a thing under two names. */
export const chartable = (members: ReadonlyArray<AskInstrument>) =>
  members.filter(({ ref }) => ref.cls !== 'prediction').slice(0, MOST_CHARTS)

export function boardOf(members: ReadonlyArray<AskInstrument>): TerminalLayout {
  const shown = chartable(members)
  const across = Math.ceil(Math.sqrt(shown.length))
  // Down each column first, so that every column is as full as the next.
  const columns = Array.from({ length: across }, (_, column) =>
    shown.filter((_member, i) => i % across === column),
  )
  return {
    version: 1,
    columns: columns.map((charts) => ({
      id: layoutId(),
      widthPercent: 100 / across,
      cells: charts.map(({ ref }): LayoutCell => ({
        id: layoutId(),
        activeTabIndex: 0,
        heightPercent: 100 / charts.length,
        panes: [
          {
            id: layoutId(),
            type: 'chart',
            overrides: {
              'active-pair': { pairKey: ref.id, market: ref.market },
            },
          },
        ],
      })),
    })),
  }
}
