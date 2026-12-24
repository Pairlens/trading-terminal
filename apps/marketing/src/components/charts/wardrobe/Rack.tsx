// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The ready looks on a rail, one narrow slice each. Drag along it and the page
// puts on whatever the hand is over. Press one and it pours out of there.
import { cx } from '@pairlens/design-system/classes'
import { memo, useEffect, useRef } from 'react'
import { FEW, Picture, TWO } from './Picture'
import { COSTUMES } from './costumes'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import type { Ready } from './costumes'

export interface Point {
  x: number
  y: number
}

const LAST = COSTUMES.length - 1
/** Less than this is a press. */
const MOVED = 5

const Slice = memo(function One({
  wears,
  at,
  chosen,
}: {
  wears: Ready
  at: number
  chosen: boolean
}) {
  return (
    <span
      className={cx('wardrobe-slice', chosen && 'wardrobe-slice-chosen')}
      data-at={at}
      style={
        {
          '--at': at,
          background: wears.ground,
        } as CSSProperties
      }
    >
      <Picture wears={wears} bars={TWO} />
      <Picture wears={wears} bars={FEW} />
    </span>
  )
})

export function Rack({
  at,
  worn,
  onWear,
}: {
  at: number
  /** It is still as it came. */
  worn: boolean
  /** With a place on the screen when it was pressed, without one while a hand
   * goes along. */
  onWear: (at: number, from?: Point) => void
}) {
  const rail = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; at: number; moved: boolean } | null>(null)

  // Once, when it comes into view, a wave goes through it.
  useEffect(() => {
    const element = rail.current
    if (!element) return
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return
        element.dataset.seen = ''
        observer.disconnect()
      },
      { threshold: 1 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const move = ({ clientX }: PointerEvent) => {
    const held = drag.current
    if (!held || !rail.current) return
    const { left, width } = rail.current.getBoundingClientRect()
    held.moved ||= Math.abs(clientX - held.x) > MOVED
    if (!held.moved) return
    // The hand started on one slice and can still reach both ends.
    const x = Math.max(0, Math.min(width, clientX - left))
    const start = held.x - left
    const next =
      x < start
        ? held.at * (x / Math.max(1, start))
        : held.at +
          (LAST - held.at) * ((x - start) / Math.max(1, width - start))
    onWear(Math.round(next))
  }
  const key = (event: KeyboardEvent) => {
    const to = {
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      PageUp: at + 6,
      PageDown: at - 6,
      Home: 0,
      End: LAST,
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    onWear(Math.max(0, Math.min(LAST, to)))
  }
  return (
    <div className="wardrobe-rack">
      <div
        ref={rail}
        className="wardrobe-rail"
        role="slider"
        tabIndex={0}
        aria-label="Ready looks, from one you could trade in to absolute madness"
        aria-valuemin={1}
        aria-valuemax={COSTUMES.length}
        aria-valuenow={at + 1}
        aria-valuetext={COSTUMES[at].name}
        onKeyDown={key}
        onPointerDown={(event) => {
          if (event.button) return
          const slice = (event.target as Element).closest<HTMLElement>(
            '[data-at]',
          )
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = {
            x: event.clientX,
            at: Number(slice?.dataset.at ?? at),
            moved: false,
          }
        }}
        onPointerMove={move}
        onPointerUp={({ clientX: x, clientY: y }) => {
          if (drag.current && !drag.current.moved)
            onWear(drag.current.at, { x, y })
          drag.current = null
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        {COSTUMES.map((wears, i) => (
          <Slice
            key={wears.name}
            wears={wears}
            at={i}
            chosen={worn && i === at}
          />
        ))}
      </div>
      <p aria-hidden="true">
        <span>You could trade in it</span>
        <span>Absolute madness</span>
      </p>
    </div>
  )
}
