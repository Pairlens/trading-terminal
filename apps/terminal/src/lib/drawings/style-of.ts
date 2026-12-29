// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What can be changed about a drawing, by the kind it is. */
import { DEFAULT_LEVELS } from './levels'
import type {
  DrawingObject,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'

/** The one thing on its bar that only this kind of drawing has. */
export type OwnSetting = 'reach' | 'levels' | 'words' | 'name' | 'ticket'

const OWN: Partial<Record<DrawingToolType, OwnSetting>> = {
  line: 'reach',
  ray: 'reach',
  xline: 'reach',
  fibonacci: 'levels',
  text: 'words',
  callout: 'words',
  hline: 'name',
  hray: 'name',
  vline: 'name',
  rectangle: 'name',
  'long-position': 'ticket',
  'short-position': 'ticket',
}

export const ownSettingOf = (type: DrawingToolType): OwnSetting | null =>
  OWN[type] ?? null

/** Green and red are what a plan is about, so it has no colour to pick. */
export const hasColor = (type: DrawingToolType): boolean =>
  type !== 'long-position' && type !== 'short-position'

/** Words have no line to speak of. */
export const hasLine = (type: DrawingToolType): boolean =>
  hasColor(type) && type !== 'text' && type !== 'callout'

/** How far a line goes on past its two points. */
export type Reach = 'none' | 'right' | 'both'

const REACH_TYPES: Record<Reach, 'line' | 'ray' | 'xline'> = {
  none: 'line',
  right: 'ray',
  both: 'xline',
}

export const reachOf = (drawing: DrawingObject): Reach | null => {
  if (drawing.type === 'ray') return 'right'
  if (drawing.type === 'xline') return 'both'
  if (drawing.type !== 'line') return null
  const extend = drawing.extend ?? 'none'
  return extend === 'left' ? null : extend
}

/** A line, a ray and an extended line are the same two points. */
export const reachPatch = (reach: Reach): Partial<DrawingObject> => ({
  type: REACH_TYPES[reach],
  extend: undefined,
})

export const levelsOf = (drawing: DrawingObject): ReadonlyArray<number> =>
  drawing.type === 'fibonacci'
    ? (drawing.levels ?? DEFAULT_LEVELS)
    : DEFAULT_LEVELS

/** Whether the levels go on to the edge, as one that does not say does. */
export const reachesTheEdge = ({
  extend = 'right',
}: Extract<DrawingObject, { type: 'fibonacci' }>): boolean =>
  extend === 'right' || extend === 'both'

/** One level more or less. Two of them have to stay, or nothing is left. */
export const toggleLevel = (
  levels: ReadonlyArray<number>,
  level: number,
): Array<number> => {
  const next = levels.includes(level)
    ? levels.filter((one) => one !== level)
    : [...levels, level].sort((a, b) => a - b)
  return next.length < 2 ? [...levels] : next
}

/** The price of a level, counted from where this drawing has its zero. */
export const priceOfLevel = (
  drawing: Extract<DrawingObject, { type: 'fibonacci' }>,
  level: number,
): number => {
  const [start, end] = drawing.points
  const [zero, one] = drawing.zeroAt === 'end' ? [end, start] : [start, end]
  return zero.price + (one.price - zero.price) * level
}
