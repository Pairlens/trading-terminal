// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, describe, expect, it } from 'bun:test'
import type {
  Chart,
  ChartCommand,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'
import type { ChartServiceHandle } from '@/lib/assistant-core/chart-service'
import { addDrawingsByHand } from '@/lib/assistant-core/by-hand'
import { assistantDrawing } from '@/lib/assistant-core/client-tools'
import { ASSISTANT_HUE, DRAWING_DOWN, DRAWING_UP } from '@/lib/drawing-look'
import { isByAssistant } from '@/lib/drawings/words'
import { languageReady } from '@/lib/i18n'

beforeAll(() => languageReady)

const HOUR = 3_600_000

/** Ten pixels an hour, on a plot 500 wide. */
const fakeChart = (wordsWidth = 0) => {
  const asked: Array<ChartCommand> = []
  const chart = {
    data: () => [{ ts: 0 }, { ts: HOUR }],
    timeToCoordinate: (ts: number) => (ts / HOUR) * 10,
    coordinateToTime: (x: number) => (x / 10) * HOUR,
    executeCommand: (command: ChartCommand) => {
      asked.push(command)
      const at = asked.filter(({ type }) => type === 'addDrawing').at(-1)
      if (command.type !== 'getDrawingPlace' || at?.type !== 'addDrawing')
        return { ok: true }
      const { point } = at.payload as unknown as { point: { ts: number } }
      const x = (point.ts / HOUR) * 10
      const width = Math.min(wordsWidth, 500 - x)
      return {
        ok: true,
        result: { box: { x, width }, words: { x, width: wordsWidth } },
      }
    },
  } as unknown as Chart
  const handle = { chartRef: { current: chart } } as ChartServiceHandle
  return { asked, chart, handle }
}

const drawn = (tool: string, input: Record<string, unknown>): DrawingObject => {
  const drawing = assistantDrawing(tool, input, fakeChart().chart)
  if (!drawing) throw new Error(`${tool} draws nothing`)
  return drawing
}

const from = { ts: 0, price: 100 }
const to = { ts: 5 * HOUR, price: 120 }

describe('what the assistant draws', () => {
  it('says whose it is, by its name and its colour', () => {
    const level = drawn('draw_horizontal_line', { price: 100, label: 'Low' })
    expect(isByAssistant(level)).toBe(true)
    expect(level).toMatchObject({
      type: 'hline',
      price: 100,
      label: 'Low',
      color: ASSISTANT_HUE,
      visible: true,
    })
  })

  it('has the colour that was asked for', () => {
    const line = drawn('draw_trendline', {
      start: from,
      end: to,
      color: '#fff',
    })
    expect(line.color).toBe('#fff')
  })

  it('leaves red and green to a stop and a target, with their names', () => {
    expect(drawn('draw_stop_loss', { price: 90 })).toMatchObject({
      color: DRAWING_DOWN,
      label: 'Stop loss',
    })
    expect(drawn('draw_take_profit', { price: 130 })).toMatchObject({
      color: DRAWING_UP,
      label: 'Take profit',
    })
    expect(drawn('draw_entry_price', { price: 100 })).toMatchObject({
      color: ASSISTANT_HUE,
      label: 'Entry',
    })
  })

  it('counts a Fibonacci from where the move ended', () => {
    const levels = drawn('draw_fibonacci', { start: from, end: to })
    expect(levels).toMatchObject({ zeroAt: 'end', points: [from, to] })
  })

  it('draws a circle as many bars wide as it was asked for', () => {
    expect(drawn('draw_circle', { center: from, radiusBars: 4 })).toMatchObject(
      {
        points: [from, { ts: 4 * HOUR, price: 100 }],
      },
    )
  })

  it('draws nothing for a tool that is none of these', () => {
    expect(assistantDrawing('undo', {}, fakeChart().chart)).toBeNull()
  })
})

describe('putting it on a chart', () => {
  const note = (hour: number) =>
    drawn('annotate_chart', { text: 'Sold here', ts: hour * HOUR, price: 100 })

  it('is there at once where nobody can watch', () => {
    const { asked, handle } = fakeChart()
    addDrawingsByHand(handle, [drawn('draw_vertical_line', { ts: HOUR })])
    expect(asked.map(({ type }) => type)).toEqual(['addDrawing'])
  })

  it('leaves a note where it is when all of it can be read', () => {
    const { asked, handle } = fakeChart(120)
    addDrawingsByHand(handle, [note(20)])
    expect(asked.map(({ type }) => type)).toEqual([
      'addDrawing',
      'getDrawingPlace',
    ])
  })

  it('begins a note further to the left when the price axis would cut it', () => {
    const { asked, handle } = fakeChart(120)
    addDrawingsByHand(handle, [note(45)])
    // One undo has to be enough to take it off again.
    expect(asked.map(({ type }) => type)).toEqual([
      'addDrawing',
      'getDrawingPlace',
      'undo',
      'addDrawing',
    ])
    const { payload } = asked[3] as { payload: { point: { ts: number } } }
    expect((payload.point.ts / HOUR) * 10 + 120).toBe(492)
  })

  it('does nothing without a chart', () => {
    const handle = { chartRef: { current: null } } as ChartServiceHandle
    expect(() => addDrawingsByHand(handle, [note(1)])).not.toThrow()
  })
})
