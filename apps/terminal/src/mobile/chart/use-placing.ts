// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Setting the points of a drawing with a finger.
 *
 * The finger moves a cross, and the chart is told where it stands. The chart
 * does the rest, as it does for a mouse: it knows how many points a tool takes,
 * lets the magnet hold on to a price, and draws what it is going to be.
 */
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { centreOfPlot, clampToPlot, reticleForTouch } from './drawing-placement'
import type { RefObject } from 'react'
import type {
  Chart,
  ChartCommand,
  DrawingPlacing,
} from '@pairlens/fast-financial-charts/types'
import type { PlacementFrame, ReticlePoint } from './drawing-placement'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'

export type Placing = {
  /** What the chart says about the next point. */
  next: DrawingPlacing | null
  /** Where it would go, on the chart: the magnet may have taken it along. */
  cross: ReticlePoint | null
  /** The cross has not moved since the last point was set. */
  isStill: boolean
  /** Nobody has touched it since the tool was taken. */
  isFresh: boolean
  moveTo: (touch: ReticlePoint) => void
  set: () => void
  takeBack: () => void
  finish: () => void
}

export function usePlacing({
  chartRef,
  events,
  toolKey,
  frame,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  /** Null while there is no tool in hand that is placed by points. */
  toolKey: string | null
  frame: PlacementFrame | null
}): Placing {
  const [cross, setCross] = useState<ReticlePoint | null>(null)
  const [next, setNext] = useState<DrawingPlacing | null>(null)
  const [isStill, setIsStill] = useState(false)
  // Another tool begins in the middle, with nothing placed.
  const [heldKey, setHeldKey] = useState(toolKey)
  if (heldKey !== toolKey) {
    setHeldKey(toolKey)
    setCross(null)
    setNext(null)
    setIsStill(false)
  }

  // Clamped again for every render, so a chart that became smaller does not
  // leave it in the price scale.
  const at =
    toolKey === null || !frame
      ? null
      : cross
        ? clampToPlot(cross, frame)
        : centreOfPlot(frame)
  const x = at?.x ?? null
  const y = at?.y ?? null

  const ask = useCallback(
    (command: ChartCommand): DrawingPlacing | null => {
      const answer = chartRef.current?.executeCommand(command)
      return (answer?.result as DrawingPlacing | null | undefined) ?? null
    },
    [chartRef],
  )
  const aim = useCallback(() => {
    if (x === null || y === null) return
    setNext(ask({ type: 'aimDrawing', payload: { x, y } }))
  }, [ask, x, y])

  useLayoutEffect(aim, [aim, toolKey])
  useEffect(
    () =>
      // The cross stands still while the candles move under it.
      events.subscribe(({ type }) => {
        if (type === 'visibleTimeRangeChange' || type === 'sizeChange') aim()
      }),
    [aim, events],
  )
  const isOn = toolKey !== null
  useEffect(() => {
    if (!isOn) return
    return () => {
      ask({ type: 'aimDrawing', payload: null })
    }
  }, [ask, isOn])

  const chart = chartRef.current
  const placeX = next && chart?.timeToCoordinate(next.ts)
  const placeY = next && chart?.priceToCoordinate(next.price)

  return {
    next,
    cross: at && { x: placeX ?? at.x, y: placeY ?? at.y },
    isStill,
    isFresh: cross === null,
    moveTo: (touch) => {
      if (!frame) return
      setIsStill(false)
      setCross(reticleForTouch(touch, frame))
    },
    set: () => {
      if (!at) return
      const after = ask({ type: 'placeDrawingPoint', payload: at })
      setNext(after)
      const isDone = !after || after.placed === 0
      setIsStill(!isDone)
      // The next one, for a tool that stays, begins in the middle again.
      setCross(isDone ? null : at)
    },
    takeBack: () => {
      ask({ type: 'takeBackDrawingPoint' })
      setIsStill(false)
      aim()
    },
    finish: () => {
      ask({ type: 'finishDrawing' })
      setIsStill(false)
      setCross(null)
      aim()
    },
  }
}
