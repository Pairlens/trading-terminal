// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a finger on the chart leaves on it, whether it reads a bar or places a
 * point: two hairlines, the price in the price scale and the time on the time
 * axis.
 *
 * Both layers paint from a body portal, because the chart isolates its own
 * stacking, so both have to know where the chart is on the screen.
 */
import { useEffect, useState } from 'react'

import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'
import { labelLeft } from './chart-inspect'
import type { RefObject } from 'react'

export type FrameRect = {
  top: number
  left: number
  width: number
  height: number
}

/** While the chart walks to its place, longer than the walk takes. */
const FOLLOWED_MS = 520

/** Where the chart is on the screen. It follows it while it is still moving. */
export function useFrameRect(
  frameRef: RefObject<HTMLDivElement | null>,
  /** Another number sends it on its way again. */
  lift = 0,
): FrameRect | null {
  const [rect, setRect] = useState<FrameRect | null>(null)
  useEffect(() => {
    const el = frameRef.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      setRect((prev) =>
        prev &&
        prev.top === box.top &&
        prev.left === box.left &&
        prev.width === box.width &&
        prev.height === box.height
          ? prev
          : {
              top: box.top,
              left: box.left,
              width: box.width,
              height: box.height,
            },
      )
    }
    const until = performance.now() + FOLLOWED_MS
    let frame = 0
    const follow = () => {
      measure()
      if (performance.now() < until) frame = requestAnimationFrame(follow)
    }
    follow()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [frameRef, lift])
  return rect
}

const TAG =
  'absolute flex items-center justify-center rounded-[6px] bg-solid font-mono text-[11px] font-medium whitespace-nowrap text-solid-foreground tabular-nums'
const TAG_HEIGHT = 22
/** Fixed, so it can be kept on the screen before it is painted. */
const TIME_TAG_WIDTH = 104

export function FingerMarks({
  x,
  y,
  plotWidth,
  plotHeight,
  priceAxisWidth,
  price,
  time,
}: {
  x: number
  y: number
  plotWidth: number
  plotHeight: number
  priceAxisWidth: number
  price: string | null
  time: string | null
}) {
  return (
    <>
      <span
        aria-hidden
        className="absolute left-0 h-px bg-foreground/55"
        style={{ width: plotWidth, top: y }}
      />
      <span
        aria-hidden
        className="absolute top-0 w-px bg-foreground/55"
        style={{ height: plotHeight, left: x }}
      />
      {price !== null ? (
        <span
          aria-hidden
          className={TAG}
          style={{
            left: plotWidth,
            width: priceAxisWidth,
            height: TAG_HEIGHT,
            top: y - TAG_HEIGHT / 2,
          }}
        >
          {price}
        </span>
      ) : null}
      {time !== null ? (
        <span
          aria-hidden
          className={TAG}
          style={{
            left: labelLeft(x, TIME_TAG_WIDTH, plotWidth),
            width: TIME_TAG_WIDTH,
            height: TAG_HEIGHT,
            top: plotHeight + (CHART_TIME_AXIS_HEIGHT - TAG_HEIGHT) / 2,
          }}
        >
          {time}
        </span>
      ) : null}
    </>
  )
}
