// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  DrawingObject,
  DrawingPoint,
} from '@pairlens/fast-financial-charts/types'

/** The points of a drawing. A horizontal line is a price and has none. */
export const pointsOf = (drawing: DrawingObject): Array<DrawingPoint> => {
  if ('points' in drawing) return drawing.points as Array<DrawingPoint>
  if (!('point' in drawing)) return []
  const { point } = drawing as { point: DrawingPoint }
  return [point]
}
