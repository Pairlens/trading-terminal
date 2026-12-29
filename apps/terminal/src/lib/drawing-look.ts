// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The colours a line drawn on a chart can take, and the ones it starts in.
 *
 * The chart engine ships its own defaults (an amber, a green and a red of its
 * own), so every place that makes a drawing or a second series asks here
 * instead: the desktop tools, the phone's crosshair, the right-click menu, the
 * price alerts and the assistant.
 */
import { INDICATOR_HUES } from './indicators/indicator-hues'
import type {
  DrawingStyleDefaults,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'

/** Up and down, as hex: the engine paints WebGL and cannot read a CSS token. */
export const DRAWING_UP = '#40c786'
export const DRAWING_DOWN = '#e94f55'
const NEUTRAL = '#a09b95'

/** What a new line is drawn in until its owner picks something else. */
export const DRAWING_HUE = '#ddb049'

/** What the assistant draws in: its own colour, here as everywhere. */
export const ASSISTANT_HUE = '#929bf5'
/** The same for words and thin lines on a light chart. */
export const ASSISTANT_HUE_LIGHT = '#575ac2'

/** Words, plans and measuring. On a light chart the engine turns it to ink. */
export const DRAWING_CREAM = '#f6f3ee'

/**
 * The swatches beside a drawing. The eight an indicator can take, then up and
 * down for a level that means one of them, then the one with no colour.
 */
export const DRAWING_HUES = [
  ...INDICATOR_HUES,
  DRAWING_UP,
  DRAWING_DOWN,
  DRAWING_CREAM,
] as const

/** The chart's own line while other pairs are compared with it. */
export const MAIN_SERIES_HUE = INDICATOR_HUES[0]

/**
 * Pairs compared with the main one, in the order they are added. The grey is
 * left out because the grid is grey.
 */
const COMPARE_HUES = INDICATOR_HUES.filter(
  (hue) => hue !== MAIN_SERIES_HUE && hue !== NEUTRAL,
)

/** The colour of the next compared pair. */
export function nextCompareHue(taken: ReadonlyArray<string>): string {
  return (
    COMPARE_HUES.find((hue) => !taken.includes(hue)) ??
    COMPARE_HUES[taken.length % COMPARE_HUES.length]
  )
}

/**
 * Compared pairs as they were saved, in today's colours. Nobody picks these by
 * hand, so one that is not in the list was handed out by an older version.
 */
export function withCompareHues<T extends { color: string }>(
  saved: ReadonlyArray<T>,
): Array<T> {
  const taken: Array<string> = saved
    .map((entry) => entry.color)
    .filter((color) => (COMPARE_HUES as ReadonlyArray<string>).includes(color))
  return saved.map((entry) => {
    if (taken.includes(entry.color)) return entry
    const color = nextCompareHue(taken)
    taken.push(color)
    return { ...entry, color }
  })
}

const CHANNEL_HUE = '#ef852e'
const LEVEL_HUE = '#53cae1'
const PATTERN_HUE = '#d58be6'

/**
 * The tools that do not start in `DRAWING_HUE`: a colour for each family, so a
 * chart full of drawings still says what is what. Green and red stay with money
 * and the assistant's violet with the assistant.
 */
const TOOL_HUES: Partial<Record<DrawingToolType, string>> = {
  channel: CHANNEL_HUE,
  pitchfork: CHANNEL_HUE,
  fibonacci: LEVEL_HUE,
  'fib-extension': LEVEL_HUE,
  'fib-channel': LEVEL_HUE,
  'fib-time-zone': LEVEL_HUE,
  'fib-wedge': LEVEL_HUE,
  'gann-fan': LEVEL_HUE,
  'gann-box': LEVEL_HUE,
  'abcd-pattern': PATTERN_HUE,
  'xabcd-pattern': PATTERN_HUE,
  'head-shoulders': PATTERN_HUE,
  'triangle-pattern': PATTERN_HUE,
  'elliott-wave': PATTERN_HUE,
  'anchored-vwap': PATTERN_HUE,
  text: DRAWING_CREAM,
  callout: DRAWING_CREAM,
  arrow: DRAWING_CREAM,
  'long-position': DRAWING_CREAM,
  'short-position': DRAWING_CREAM,
  forecast: DRAWING_CREAM,
  measure: DRAWING_CREAM,
  'date-range': DRAWING_CREAM,
  'price-date-range': DRAWING_CREAM,
}

/** The colour a tool draws in before anybody has restyled it. */
export function drawingHue(tool: DrawingToolType): string {
  return TOOL_HUES[tool] ?? DRAWING_HUE
}

const DRAWING_TOOLS: ReadonlyArray<DrawingToolType> = [
  'line',
  'arrow',
  'ray',
  'xline',
  'rectangle',
  'circle',
  'ellipse',
  'path',
  'hline',
  'hray',
  'vline',
  'crossline',
  'fibonacci',
  'text',
  'measure',
  'info-line',
  'trend-angle',
  'long-position',
  'short-position',
  'date-range',
  'callout',
  'channel',
  'pitchfork',
  'fib-extension',
  'fib-channel',
  'polyline',
  'triangle-pattern',
  'abcd-pattern',
  'xabcd-pattern',
  'head-shoulders',
  'anchored-vwap',
  'forecast',
  'brush',
  'highlighter',
  'arc',
  'rotated-rectangle',
  'gann-fan',
  'gann-box',
  'fib-time-zone',
  'fib-wedge',
  'elliott-wave',
  'price-date-range',
]

/**
 * What the engine is told to draw each tool in: ours, under whatever the
 * person last picked for that tool.
 */
export function drawingStyles(
  picked: DrawingStyleDefaults,
): DrawingStyleDefaults {
  const styles: DrawingStyleDefaults = { ...picked }
  for (const tool of DRAWING_TOOLS) {
    styles[tool] = { color: drawingHue(tool), ...picked[tool] }
  }
  return styles
}
