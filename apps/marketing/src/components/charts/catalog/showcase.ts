// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One thing of the catalog on the running chart. The chart is made once, and
// from then on everything on it is replaced by the next thing.
import { TIMELESS } from '../bench'
import { isSmall } from '../LiveChart'
import { COLOR, HOUSE, QUIET, baselineOf, themeOf } from '../look'
import { MIDDLE, SERIES, history } from '../market'
import { ALL_DRAWINGS } from '../play/drawings'
import { indicatorOf, instanceOf } from '../play/indicators'
import { exampleOf, sceneOf } from './drawn'
import { GROWTH, growth } from './growth'
import type {
  BuiltInIndicatorType,
  Chart,
  ChartType,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts'
import type { Look } from '../look'
import type { Tool } from './drawn'

/** What is on a card, as the page wrote it down. */
export type Shown = { color: string } & (
  | { kind: 'indicator'; type: BuiltInIndicatorType }
  | { kind: 'drawing'; type: Tool }
  | { kind: 'type'; type: ChartType }
  | { kind: 'scale'; type: PriceScaleMode }
)
export type Numbers = Readonly<Record<string, number>>

/** Everything that is not a candle is in the colour of its shelf. */
const lookFor = ({ kind, type, color }: Shown): Look => {
  if (kind === 'indicator' || kind === 'drawing')
    return { ...QUIET, inks: [color, ...HOUSE.inks] }
  if (kind === 'scale') return { ...HOUSE, line: color }
  // Two of its three lines are green and red.
  return type === 'hlcArea' ? { ...HOUSE, line: COLOR.white } : HOUSE
}

/** So many empty places next to the last candle. */
export const RIGHT = 3

/** The market the pictures were taken of. It goes on from there. */
const PAST = 900

const marketIn = (color: string) => ({
  id: SERIES,
  label: SERIES,
  bars: history(),
  color,
  pricePrecision: 0,
})

export class Showcase {
  /** The one market or the other. */
  private market: string = SERIES
  private line = HOUSE.line

  constructor(readonly chart: Chart) {}

  show(shown: Shown, numbers?: Numbers) {
    const { chart } = this
    const { kind, type, color } = shown
    const look = lookFor(shown)

    chart.setOptions({ activeTool: null, drawings: [], indicators: [] })
    this.trade(kind === 'scale' ? GROWTH : SERIES, look.line)
    const theme = themeOf(look)
    chart.setOptions({
      // 50,000% takes more room than a price does.
      theme:
        kind === 'scale'
          ? { ...theme, layout: { ...theme.layout, priceAxisWidth: 96 } }
          : theme,
      chartType: kind === 'type' ? type : kind === 'scale' ? 'line' : 'candles',
      priceScaleMode: kind === 'scale' ? type : 'normal',
      timeScale: {
        rightOffset: RIGHT,
        // A new candle would take a drawing away from under somebody's hand.
        shiftVisibleRangeOnNewBar: kind !== 'drawing',
      },
      baselineConfig: baselineOf(look, MIDDLE),
      // Up and down from the middle, and columns from the bottom.
      histogramConfig: { baseValue: type === 'histogram' ? MIDDLE : 0 },
      drawingStyleDefaults: Object.fromEntries(
        ALL_DRAWINGS.map(({ tool }) => [tool, { color, lineWidth: 2 }]),
      ),
    })

    const small = isSmall()
    if (kind === 'indicator') {
      this.turn(shown, numbers)
      // Its seven levels are further apart than the price goes in an hour.
      const wide = type === 'PivotPoints' ? 3 : 1
      this.look((small ? 56 : 118) * wide)
    } else if (kind === 'drawing') {
      chart.setOptions({
        drawings: [exampleOf(type, history().slice(0, PAST), color)],
      })
      const { from, bars } = sceneOf(type)
      const start = PAST - from
      const latest = history().length + RIGHT
      chart.executeCommand({
        type: 'setViewport',
        payload: {
          startIndex: start,
          endIndex:
            from === bars ? Math.min(latest, start + bars + 40) : start + bars,
        },
      })
    } else if (kind === 'type') {
      this.look(TIMELESS[type] ?? (small ? 48 : 110))
    } else {
      chart.fitContent()
    }
  }

  /** The numbers of an indicator, while somebody turns them. */
  turn(shown: Shown, numbers: Numbers = {}) {
    if (shown.kind !== 'indicator') return
    const { type } = shown
    this.chart.setOptions({
      indicators: [
        instanceOf({ type, params: numbers, ink: 0 }, lookFor(shown)),
      ],
    })
  }

  /** Puts the tool in somebody's hand. */
  arm(tool: Tool | null, preset?: string) {
    this.chart.executeCommand({
      type: 'setActiveTool',
      payload: { tool, meta: preset ? { preset } : undefined },
    })
  }

  private trade(market: string, line: string) {
    if (market === this.market && line === this.line) return
    this.market = market
    this.line = line
    this.chart.setSeries({
      series: [
        market === GROWTH
          ? {
              ...marketIn(line),
              id: GROWTH,
              label: GROWTH,
              bars: growth(),
            }
          : marketIn(line),
      ],
    })
  }

  private look(bars: number) {
    this.chart.executeCommand({ type: 'scrollToLatest', payload: { bars } })
  }
}

/** What to write to get it on a chart of your own. */
export function codeFor({ kind, type }: Shown, numbers?: Numbers): string {
  if (kind === 'type') return `chartType="${type}"`
  if (kind === 'scale') return `priceScaleMode="${type}"`
  if (kind === 'drawing') return `activeTool="${type}"`
  const { dials, pane } = indicatorOf(type)
  const params = dials
    .map(({ key, start }) => `${key}: ${numbers?.[key] ?? start}`)
    .join(', ')
  return [
    'indicators={[{',
    `  type: '${type}',`,
    "  seriesId: 'BTC-USD',",
    `  pane: '${pane}',`,
    params && `  params: { ${params} },`,
    '}]}',
  ]
    .filter(Boolean)
    .join('\n')
}
