// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /charts/drawing-tools: every drawing tool of the library, with what it is for
// and something drawn with it on the made-up market of these pages.
import { getPresetNames } from '@pairlens/fast-financial-charts/drawings'
import { DRAWINGS } from '../play/drawings'
import { sceneOf } from './drawn'
import { slugOf } from './shelves'
import type { Drawing } from '../play/drawings'
import type { Tool } from './drawn'
import type { Scene } from './scenes'
import type { Item, Shelf } from './shelves'

const WORDS: Record<Tool, readonly [string, string]> = {
  line: [
    'Trend line',
    'A line between two points. It can go on to the left, to the right or both ways.',
  ],
  ray: ['Ray', 'Starts at a point, goes through another and never stops.'],
  xline: [
    'Extended line',
    'Goes through two points, and on for ever on both sides.',
  ],
  'info-line': [
    'Info line',
    'A line that says how far it goes, in price, in percent and in candles.',
  ],
  'trend-angle': [
    'Trend angle',
    'A line that says how steep it is, in degrees.',
  ],
  hline: ['Horizontal line', 'One price across the whole chart, with a label.'],
  hray: ['Horizontal ray', 'One price, from a moment on.'],
  vline: ['Vertical line', 'One moment, from top to bottom.'],
  crossline: ['Cross line', 'One price and one moment, and where they meet.'],

  fibonacci: [
    'Fibonacci retracement',
    'Seven levels between a low and a high, for how much of a move is given back.',
  ],
  'fib-extension': [
    'Fibonacci extension',
    'Three points: a move, and where it started again. The levels say how far it may go.',
  ],
  'fib-channel': [
    'Fibonacci channel',
    'The same levels as slanted lines, side by side with a trend.',
  ],
  'fib-time-zone': [
    'Fibonacci time zones',
    'Vertical lines that get further apart: 1, 2, 3, 5, 8, 13 and on.',
  ],
  'fib-wedge': [
    'Fibonacci wedge',
    'Arcs between two lines from one point, at the Fibonacci levels.',
  ],
  'gann-fan': [
    'Gann fan',
    'Lines out of one point, at the angles that W. D. Gann used.',
  ],
  'gann-box': [
    'Gann box',
    'A box over a move, divided at the same levels in price and in time.',
  ],

  'long-position': [
    'Long position',
    'The entry, the target above and the stop below, with what you can win for what you can lose.',
  ],
  'short-position': [
    'Short position',
    'The entry, the target below and the stop above, with what you can win for what you can lose.',
  ],
  forecast: [
    'Forecast',
    'Where you think it goes, as a box ahead of an arrow.',
  ],
  'anchored-vwap': [
    'Anchored VWAP',
    'The average price paid, by volume, counted from the candle you pick.',
  ],
  measure: ['Measure', 'How far and how long: price, percent and candles.'],
  'date-range': [
    'Date range',
    'How many candles there are between two moments.',
  ],
  'price-date-range': [
    'Price and date range',
    'Both at once: the move in percent, the candles and the hours it took.',
  ],

  rectangle: ['Rectangle', 'A box over a range, with its height as a label.'],
  'rotated-rectangle': ['Rotated rectangle', 'A box that follows a trend.'],
  circle: ['Circle', 'From the middle out, around whatever matters.'],
  ellipse: ['Ellipse', 'A circle for something wider than it is high.'],
  arc: ['Arc', 'A curve through three points, for a rounded top or bottom.'],
  path: [
    'Ready-made shapes',
    'Ten of them, from a star to a heart. Or any shape of your own, as an SVG path.',
  ],

  brush: ['Brush', 'Draw with your finger or the mouse, like on paper.'],
  highlighter: [
    'Highlighter',
    'A wide, see-through line, to go over what matters.',
  ],
  arrow: ['Arrow', 'Look here.'],
  text: [
    'Text',
    'Any words, at a price and a moment. They move with the chart.',
  ],
  callout: ['Callout', 'Words in a box, with a line to what they are about.'],

  channel: [
    'Parallel channel',
    'Two lines side by side, and one through the middle.',
  ],
  pitchfork: [
    'Pitchfork',
    'Three points, and three parallel lines that go on from them.',
  ],
  polyline: ['Polyline', 'Straight pieces through as many points as you like.'],
  'triangle-pattern': ['Triangle pattern', 'Three corners with their letters.'],
  'abcd-pattern': [
    'ABCD pattern',
    'Four points, and how long each leg is next to the last one, in percent.',
  ],
  'xabcd-pattern': [
    'XABCD pattern',
    'Five points and their two triangles, for butterflies, bats and gartleys.',
  ],
  'head-shoulders': [
    'Head and shoulders',
    'Seven points: a shoulder, a head, a shoulder, and the neckline under them.',
  ],
  'elliott-wave': [
    'Elliott wave',
    'Five waves one way and three back, with their numbers and letters.',
  ],
}

const ASKED: Record<string, Pick<Shelf, 'question' | 'answer' | 'on'>> = {
  Lines: {
    question: 'Where are support and resistance?',
    answer: 'lines.',
    on: 'cyan',
  },
  'Fibonacci and Gann': {
    question: 'How far did the price pull back?',
    answer: 'Fibonacci and Gann tools.',
    on: 'magenta',
  },
  'Trades and measures': {
    question: 'How do I plan a trade?',
    answer: 'trade planning tools.',
    on: 'orange',
  },
  Shapes: {
    question: 'Can I mark a price zone?',
    answer: 'shapes.',
    on: 'gold',
  },
  'By hand': {
    question: 'Can I sketch on the chart?',
    answer: 'freehand tools.',
    on: 'iris',
  },
  'Channels and patterns': {
    question: "Isn't that a head and shoulders?",
    answer: 'channels and patterns.',
    on: 'cyan',
  },
}

/** The names of the ready-made shapes, in the library's own order. */
export const SHAPES = getPresetNames()

export interface DrawingItem extends Item<Tool> {
  hint: string
  scene: Scene
}

/** The first of a shelf gets the most room. */
const FIRST: ReadonlyArray<Tool> = [
  'fibonacci',
  'long-position',
  'path',
  'brush',
  'head-shoulders',
]

export const DRAWING_TOOLS: ReadonlyArray<Shelf<DrawingItem>> = DRAWINGS.map(
  ({ name, tools }) => {
    // One tool has a button for every shape in the demo, and a card here.
    const once = tools.filter(
      ({ tool }, at) => tools.findIndex((one) => one.tool === tool) === at,
    )
    const rank = ({ tool }: Drawing) => (FIRST.includes(tool) ? 0 : 1)
    const { question, answer, on } = ASKED[name]
    return {
      name,
      question,
      answer: `${once.length} ${answer}`,
      on,
      items: [...once]
        .sort((a, b) => rank(a) - rank(b))
        .map(({ tool, hint }) => {
          const [whole, says] = WORDS[tool]
          return {
            slug: slugOf(whole),
            name: whole,
            says,
            type: tool,
            hint,
            scene: sceneOf(tool),
          }
        }),
    }
  },
)
