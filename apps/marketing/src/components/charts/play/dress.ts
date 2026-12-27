// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Puts what somebody picked on the running chart. The chart is made once and
// changed from then on, so nothing on it is lost on the way.
import { TIMELESS, drawnIn, drawnWith } from '../bench'
import { isSmall } from '../LiveChart'
import { baselineOf, themeOf } from '../look'
import { MIDDLE, SERIES, history } from '../market'
import { instanceOf } from './indicators'
import { isOurs } from './sets'
import type {
  Chart,
  ChartThemeInput,
  DrawingObject,
} from '@pairlens/fast-financial-charts'
import type { Look } from '../look'
import type { Recipe } from './recipe'

/** How many candles there are to see before anybody zooms. */
const START = () => (isSmall() ? 48 : 110)

const PRICES = 66

/** The page writes the names of the indicators itself, where they can be
 * pressed. */
export const dressedIn = (look: Look): ChartThemeInput => {
  const theme = themeOf(look)
  return { ...theme, layout: { ...theme.layout, indicatorTitles: false } }
}

export class Dresser {
  /** The drawings, while a type that leaves time out is on the chart. */
  private kept: Array<DrawingObject> | null = null
  private plot = 0
  /** How many candles somebody saw before a type with its own number of them. */
  private span: number

  constructor(
    readonly chart: Chart,
    private wears: Recipe,
    /** What the chart stands in. */
    private readonly host: HTMLElement,
  ) {
    this.plot = host.clientWidth - PRICES
    this.span = START()
    this.measure()
  }

  /** More room shows more of the past. The candles keep their size. */
  resized(width: number) {
    const plot = width - PRICES
    const { startIndex, endIndex } = this.chart.getSnapshot().viewport
    const span = ((endIndex - startIndex + 1) * plot) / this.plot
    if (this.plot > 0 && plot > 0 && plot !== this.plot)
      this.chart.executeCommand({
        type: 'setViewport',
        payload: { startIndex: endIndex - span + 1, endIndex },
      })
    this.plot = plot
    this.measure()
  }

  /** Says how much of the bottom belongs to the indicators with a place of
   * their own, so their names stand next to them. */
  private measure() {
    const { indicatorHeight } = this.chart.getPaneLayout()
    this.host.style.setProperty('--under', `${indicatorHeight}px`)
  }

  show(next: Recipe) {
    const { chart, wears } = this
    this.wears = next
    const { look, type, worn } = next
    const bars = TIMELESS[type]

    if (look !== wears.look) {
      chart.setOptions({
        theme: dressedIn(look),
        baselineConfig: baselineOf(look, MIDDLE),
        drawingStyleDefaults: drawnIn(look),
        ...(look.line !== wears.look.line && {
          series: [
            {
              id: SERIES,
              label: SERIES,
              bars: history(),
              color: look.line,
              pricePrecision: 0,
            },
          ],
        }),
      })
      const again = (drawing: DrawingObject) => ({
        ...drawing,
        color: drawnWith(drawing.type, look),
      })
      if (this.kept) this.kept = this.kept.map(again)
      else
        chart.setOptions({ drawings: chart.getSnapshot().drawings.map(again) })
    }

    // Renko, line break, kagi and point and figure have no time axis, so the
    // drawings and the indicators step aside for them and come back after.
    const dressed = bars ? [] : worn.map((one) => instanceOf(one, look))
    if (type !== wears.type) {
      const { startIndex, endIndex } = chart.getSnapshot().viewport
      if (bars && !this.kept) {
        this.kept = chart.getSnapshot().drawings
        this.span = endIndex - startIndex + 1
        chart.setOptions({ drawings: [] })
      }
      chart.setOptions({ activeTool: null, chartType: type })
      if (!bars && this.kept) {
        chart.setOptions({ drawings: this.kept })
        this.kept = null
        this.look(this.span)
      } else if (bars) this.look(bars)
    }
    chart.setOptions({ indicators: dressed })
  }

  /** Takes away what the page had drawn, never what somebody drew. */
  draw(ours: ReadonlyArray<DrawingObject>) {
    const { look } = this.wears
    const now = this.kept ?? this.chart.getSnapshot().drawings
    const next = [
      ...now.filter((one) => !isOurs(one)),
      ...ours.map((one) => ({ ...one, color: drawnWith(one.type, look) })),
    ]
    if (this.kept) this.kept = next
    else this.chart.setOptions({ drawings: next })
  }

  private look(bars: number) {
    this.chart.executeCommand({ type: 'scrollToLatest', payload: { bars } })
  }
}
