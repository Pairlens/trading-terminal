// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every drawing tool there is, in the eight families of the toolbar. The
 * computer and the phone read the same list, so a tool is added here and
 * nowhere else.
 */
import type { DrawingToolType } from '@pairlens/fast-financial-charts/types'
import { drawingToolKey } from '@/lib/chart-drawing-tools'

export type DrawingTool = {
  /** `hline`, or `path:star`: a preset is a tool of its own to whoever draws. */
  key: string
  tool: DrawingToolType
  /** What the engine has to know besides the tool. */
  meta?: Record<string, unknown>
  labelKey: string
  /** Under its picture, where there is room for one or two words. */
  shortKey?: string
  /** A click for each. `OPEN_ENDED` and `BY_HAND` are the two other ways. */
  points: number
}

/** As many points as somebody wants, until Enter. */
export const OPEN_ENDED = 0
/** Pressed and drawn, without points. */
export const BY_HAND = -1

export type DrawingFamilyId =
  | 'lines'
  | 'channels'
  | 'levels'
  | 'patterns'
  | 'shapes'
  | 'notes'
  | 'plan'
  | 'measure'

export type DrawingFamily = {
  id: DrawingFamilyId
  labelKey: string
  tools: ReadonlyArray<DrawingTool>
}

const tool = (
  type: DrawingToolType,
  points: number,
  label: string,
  { short, preset }: { short?: string; preset?: string } = {},
): DrawingTool => {
  const meta = preset ? { preset } : undefined
  return {
    key: drawingToolKey(type, meta),
    tool: type,
    points,
    ...(meta && { meta }),
    labelKey: `chart.drawing.${label}`,
    ...(short && { shortKey: `chart.drawing.short.${short}` }),
  }
}

const family = (
  id: DrawingFamilyId,
  tools: ReadonlyArray<DrawingTool>,
): DrawingFamily => ({ id, labelKey: `chart.drawing.families.${id}`, tools })

export const DRAWING_FAMILIES: ReadonlyArray<DrawingFamily> = [
  family('lines', [
    tool('line', 2, 'trendLine'),
    tool('ray', 2, 'ray'),
    tool('xline', 2, 'extendedLine'),
    tool('info-line', 2, 'infoLine'),
    tool('trend-angle', 2, 'trendAngle'),
    tool('hline', 1, 'horizontalLine'),
    tool('hray', 1, 'horizontalRay'),
    tool('vline', 1, 'verticalLine'),
    tool('crossline', 1, 'crossLine'),
  ]),
  family('channels', [
    tool('channel', 3, 'channel'),
    tool('pitchfork', 3, 'pitchfork'),
    tool('fib-channel', 3, 'fibChannel', { short: 'fibChannel' }),
  ]),
  family('levels', [
    tool('fibonacci', 2, 'fibonacci', { short: 'fibonacci' }),
    tool('fib-extension', 3, 'fibExtension', { short: 'fibExtension' }),
    tool('fib-time-zone', 2, 'fibTimeZone', { short: 'fibTimeZone' }),
    tool('fib-wedge', 3, 'fibWedge', { short: 'fibWedge' }),
    tool('gann-fan', 2, 'gannFan'),
    tool('gann-box', 2, 'gannBox'),
  ]),
  family('patterns', [
    tool('abcd-pattern', 4, 'abcdPattern', { short: 'abcdPattern' }),
    tool('xabcd-pattern', 5, 'xabcdPattern', { short: 'xabcdPattern' }),
    tool('head-shoulders', 7, 'headShoulders', { short: 'headShoulders' }),
    tool('triangle-pattern', 3, 'trianglePattern', {
      short: 'trianglePattern',
    }),
    tool('elliott-wave', OPEN_ENDED, 'elliottWave'),
  ]),
  family('shapes', [
    tool('rectangle', 2, 'rectangle'),
    tool('rotated-rectangle', 3, 'rotatedRectangle', {
      short: 'rotatedRectangle',
    }),
    tool('circle', 2, 'circle'),
    tool('ellipse', 2, 'ellipse'),
    tool('path', 2, 'triangle', { preset: 'triangle' }),
    tool('path', 2, 'diamond', { preset: 'diamond' }),
    tool('path', 2, 'star', { preset: 'star' }),
    tool('path', 2, 'hexagon', { preset: 'hexagon' }),
    tool('arc', 3, 'arc'),
    tool('polyline', OPEN_ENDED, 'polyline'),
  ]),
  family('notes', [
    tool('text', 1, 'text'),
    tool('callout', 2, 'callout'),
    tool('arrow', 2, 'arrow'),
    tool('brush', BY_HAND, 'brush'),
    tool('highlighter', BY_HAND, 'highlighter'),
  ]),
  family('plan', [
    tool('long-position', 2, 'longPosition', { short: 'longPosition' }),
    tool('short-position', 2, 'shortPosition', { short: 'shortPosition' }),
    tool('forecast', 2, 'forecast'),
    tool('anchored-vwap', 1, 'anchoredVwap', { short: 'anchoredVwap' }),
  ]),
  family('measure', [
    tool('measure', 2, 'measure'),
    tool('date-range', 2, 'dateRange'),
    tool('price-date-range', 2, 'priceDateRange', { short: 'priceDateRange' }),
  ]),
]

const FAMILY_OF = new Map<string, DrawingFamily>(
  DRAWING_FAMILIES.flatMap((one) =>
    one.tools.map(({ key }) => [key, one] as const),
  ),
)

const TOOL_OF = new Map<string, DrawingTool>(
  DRAWING_FAMILIES.flatMap(({ tools }) =>
    tools.map((one) => [one.key, one] as const),
  ),
)

/**
 * The tool behind a stored key, or nothing for one that this version does not
 * have: a list of favorites from a newer version can still be read.
 */
export const findDrawingTool = (key: string): DrawingTool | undefined =>
  TOOL_OF.get(key)

export const familyOfTool = (key: string): DrawingFamily | undefined =>
  FAMILY_OF.get(key)

/** The tool a drawing was made with. A `path` says which one in its preset. */
export const toolOfDrawing = (drawing: {
  type: DrawingToolType
  preset?: string
}): DrawingTool | undefined =>
  TOOL_OF.get(
    drawing.type === 'path'
      ? drawingToolKey('path', { preset: drawing.preset ?? 'triangle' })
      : drawing.type,
  )
