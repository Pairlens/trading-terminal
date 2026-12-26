// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// All 42 drawing tools of the library, in the groups of the terminal. A test
// compares this list with the library's own.
import type { BuiltInDrawingToolType } from '@pairlens/fast-financial-charts'

export interface Drawing {
  /** The id of the tool, and the shape for the one tool that has several. */
  tool: Exclude<BuiltInDrawingToolType, 'select'>
  shape?: string
  name: string
  hint: string
}

const CLICK = 'Click where you want it.'
const DRAG = 'Drag across the chart.'
const HAND = 'Draw anywhere on the chart.'
const THREE = 'Click three points.'
const FREE = 'Click as many points as you like, then double-click.'

const of = (
  tool: Drawing['tool'],
  name: string,
  hint = DRAG,
  shape?: string,
): Drawing => ({ tool, name, hint, shape })

export const DRAWINGS: ReadonlyArray<{
  name: string
  tools: ReadonlyArray<Drawing>
}> = [
  {
    name: 'Lines',
    tools: [
      of('line', 'Trend line', 'Drag between two points.'),
      of('ray', 'Ray'),
      of('xline', 'Endless line'),
      of('info-line', 'Info line'),
      of('trend-angle', 'Angle'),
      of('hline', 'Level', 'Click a price to mark it.'),
      of('hray', 'Level from here', CLICK),
      of('vline', 'Moment', CLICK),
      of('crossline', 'Cross', CLICK),
    ],
  },
  {
    name: 'Fibonacci and Gann',
    tools: [
      of(
        'fibonacci',
        'Fibonacci',
        'Drag from the low of the swing to the high.',
      ),
      of('fib-extension', 'Fib extension', THREE),
      of('fib-channel', 'Fib channel', THREE),
      of('fib-time-zone', 'Fib time zones'),
      of('fib-wedge', 'Fib wedge', THREE),
      of('gann-fan', 'Gann fan'),
      of('gann-box', 'Gann box'),
    ],
  },
  {
    name: 'Trades and measures',
    tools: [
      of('long-position', 'Long', 'Drag from the entry to the target.'),
      of('short-position', 'Short', 'Drag from the entry to the target.'),
      of('forecast', 'Forecast', 'Drag from now to where you think it goes.'),
      of('anchored-vwap', 'VWAP from here', CLICK),
      of('measure', 'Measure', 'Drag to read the move in percent and bars.'),
      of('date-range', 'Time range'),
      of('price-date-range', 'Price and time'),
    ],
  },
  {
    name: 'Shapes',
    tools: [
      of('rectangle', 'Zone', 'Drag a box over the range.'),
      of('rotated-rectangle', 'Tilted zone', THREE),
      of('circle', 'Circle'),
      of('ellipse', 'Ellipse'),
      of('arc', 'Arc', THREE),
      of('path', 'Star', DRAG, 'star'),
      of('path', 'Heart', DRAG, 'heart'),
      of('path', 'Hexagon', DRAG, 'hexagon'),
    ],
  },
  {
    name: 'By hand',
    tools: [
      of('brush', 'Freehand', HAND),
      of('highlighter', 'Highlighter', HAND),
      of('arrow', 'Arrow', 'Drag to point at something.'),
      of('text', 'Text', CLICK),
      of('callout', 'Callout', 'Drag from the thing to where the words go.'),
    ],
  },
  {
    name: 'Channels and patterns',
    tools: [
      of('channel', 'Channel', THREE),
      of('pitchfork', 'Pitchfork', THREE),
      of('polyline', 'Polyline', FREE),
      of('triangle-pattern', 'Triangle', THREE),
      of('abcd-pattern', 'ABCD', 'Click four points.'),
      of('xabcd-pattern', 'XABCD', 'Click five points.'),
      of('head-shoulders', 'Head and shoulders', 'Click seven points.'),
      of('elliott-wave', 'Elliott wave', FREE),
    ],
  },
]

export const ALL_DRAWINGS = DRAWINGS.flatMap(({ tools }) => tools)
/** One of the tools has three shapes here, and is still one tool. */
export const TOOL_COUNT = new Set(ALL_DRAWINGS.map(({ tool }) => tool)).size
