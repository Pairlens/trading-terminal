// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Runs one tool of /charts/ai-tools at a time, the way an agent does: through
// the library's own adapter. Every run starts on the same clean chart, and a new
// one stops the one before it.
import { isSmall } from '../LiveChart'
import { themeOf } from '../look'
import { SERIES, history } from '../market'
import type {
  Chart,
  ChartEvent,
  SeriesPrimitive,
} from '@pairlens/fast-financial-charts'
import type { createChartMcpAdapter } from '@pairlens/fast-financial-charts/mcp'
import type { Look } from '../look'
import type { Agent, AiTool, Answer } from './tools'

/** A line of the conversation next to the chart. */
export type Note =
  | { kind: 'call'; tool: string; params?: object; own: boolean }
  | { kind: 'answer'; value: unknown }
  | { kind: 'heard'; event: string }
  | { kind: 'trouble'; text: string }

export interface Place {
  x?: number
  y?: number
}

/** The candles that are in the pictures on the other pages. */
const PAST = 900

/** The last half hour in another colour. */
const TINTED: Pick<SeriesPrimitive, 'paneRenderer'> = {
  paneRenderer: ({ ctx, width, height, coords }) => {
    const from = coords.indexToX(PAST - 30)
    ctx.fillStyle = 'rgba(146, 155, 245, 0.28)'
    ctx.fillRect(from, 0, width - from, height)
  },
}

/** So many candles are in view before a tool changes that. */
export const barsInView = () => (isSmall() ? 44 : 84)

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class Stopped extends Error {}

export class Bench {
  /** Which run it is. An older one finds out at its next step. */
  private turn = 0
  /** What it still waits to hear. */
  private asked = new Set<string>()
  /** What the chart writes down for it. */
  private noted: Array<string> = []
  private touched = false

  constructor(
    private readonly chart: Chart,
    private readonly tools: ReturnType<typeof createChartMcpAdapter>,
    private readonly look: Look,
    private readonly says: {
      note: (note: Note) => void
      point: (place: Place | null) => void
      clear: () => void
    },
  ) {}

  /** Everything on the chart, back to how it was. */
  clean() {
    const { chart } = this
    // The next run reads its own events, and none of the last one.
    if (this.noted.length > 0)
      void this.tools.execute('unsubscribeEvents', { events: this.noted })
    this.noted = []
    this.asked.clear()
    this.says.point(null)
    for (const { id } of chart.listPrimitives()) chart.removePrimitive(id)
    for (const { id } of chart.listCustomSeries()) chart.removeCustomSeries(id)
    chart.setOptions({
      indicators: [],
      drawings: [],
      chartType: 'candles',
      priceScaleMode: 'normal',
      compareMode: 'price',
      theme: themeOf(this.look),
    })
    for (const id of ['strength', 'volume']) chart.removePane(id)
    chart.setSeries({
      series: [
        {
          id: SERIES,
          label: SERIES,
          bars: history().slice(0, PAST),
          color: this.look.line,
          pricePrecision: 0,
        },
      ],
    })
    chart.executeCommand({
      type: 'scrollToLatest',
      payload: { bars: barsInView() },
    })
  }

  async run({ run }: AiTool) {
    const turn = ++this.turn
    const going = () => {
      if (turn !== this.turn) throw new Stopped()
    }
    const call = async (tool: string, params?: object, own = true) => {
      going()
      this.says.note({ kind: 'call', tool, params, own })
      // An agent writes down which layer it wants, and the page paints it.
      const paints = tool === 'addPrimitive' ? TINTED : undefined
      const answer = (await this.tools.execute(tool, {
        ...params,
        ...paints,
      })) as Answer
      const { events } = (params ?? {}) as { events?: Array<string> }
      if (tool === 'subscribeEvents' && events) {
        this.asked = new Set(events)
        this.noted = events
      }
      if (own) {
        // It is asked first and answers after that, also where it takes no time.
        await wait(260)
        going()
        this.says.note({ kind: 'answer', value: answer })
      }
      return answer
    }
    const agent: Agent = {
      bars: history().slice(0, PAST),
      call: (tool, params) => call(tool, params),
      before: (tool, params) => call(tool, params, false),
      look: async (ms = 900) => {
        await wait(ms)
        going()
      },
      point: (place) => this.says.point(place),
    }
    this.says.clear()
    this.clean()
    try {
      // The clean chart is seen for a moment, or nobody knows what changed.
      if (this.touched) await agent.look(420)
      this.touched = true
      await run(agent)
    } catch (reason) {
      if (reason instanceof Stopped) return
      this.says.note({ kind: 'trouble', text: String(reason) })
    }
  }

  /** Every change on the chart comes through here. An agent hears what it asked
   * to hear, and each thing once in a run. */
  hear({ type }: ChartEvent) {
    if (!this.asked.delete(type)) return
    this.says.note({ kind: 'heard', event: type })
  }

  stop() {
    this.turn += 1
  }
}
