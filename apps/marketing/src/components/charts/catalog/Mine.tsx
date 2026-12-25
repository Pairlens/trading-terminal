// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Something the library does not have, running in the library: the chart next to
// the code in "What if mine is not there?".
import { LiveChart } from '../LiveChart'
import { StillChart } from '../StillChart'
import { COLOR, HOUSE, QUIET } from '../look'
import { SERIES, history } from '../market'
import { OWN, bigTrades, bubbles, flag, middleOf } from './yours'
import type { ChartEngine } from '@pairlens/fast-financial-charts'
import type { ChartOptions } from '../LiveChart'
import type { OwnKind } from './yours'

const OPTIONS: Record<OwnKind, () => ChartOptions> = {
  indicators: () => ({}),
  drawings: () => {
    const bars = history()
    const low = bars.slice(-60, -20).reduce((a, b) => (b.low < a.low ? b : a))
    return {
      plugins: { drawings: [flag] },
      activeTool: flag.type,
      interaction: {
        wheelZoom: false,
        keyboardShortcuts: false,
        drawingToolMode: 'sticky',
      },
      drawings: [
        flag.createDefault({
          id: 'first',
          seriesId: SERIES,
          point: { ts: low.ts, price: low.low },
        }),
      ],
    }
  },
  types: () => ({
    plugins: { customSeries: [bubbles] },
    customSeries: [bigTrades(history(), 6, 26)],
  }),
}

/** The indicator needs a piece of the library that is downloaded later. */
async function addMiddle(engine: ChartEngine) {
  const { createCustomIndicatorPresenter } =
    await import('@pairlens/fast-financial-charts/indicators')
  engine.registerIndicatorDefinition({
    type: 'custom:middle',
    pane: 'overlay',
    supportsIncremental: false,
    compute: ({ bars }) => middleOf(bars),
    presenter: createCustomIndicatorPresenter({
      series: [{ key: 'middle', style: 'line', color: COLOR.gold, width: 3 }],
    }),
  })
  engine.setIndicators([
    { type: 'custom:middle', seriesId: SERIES, pane: 'overlay' },
  ])
}

export default function Mine({ kind }: { kind: OwnKind }) {
  const { label } = OWN[kind]
  const look = kind === 'types' ? QUIET : HOUSE
  return (
    <LiveChart
      label={label}
      look={look}
      options={typeof window === 'undefined' ? undefined : OPTIONS[kind]()}
      onReady={(engine) => {
        if (kind === 'indicators') void addMiddle(engine)
      }}
    >
      <StillChart />
    </LiveChart>
  )
}
