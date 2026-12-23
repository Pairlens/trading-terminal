// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The two years between a release and Apache 2.0, as a date you can drag. Until
// somebody takes hold of it, it leans to one side and comes back, so it looks
// like the thing to drag. That is the one movement on the page with no pause
// button: touching or pointing at it stops it, and it carries no text away.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { EXAMPLE_RELEASE } from './content'
import type { CSSProperties } from 'react'
import { useOnScreen } from '@/lib/motion'

const DAY_MS = 864e5
const { version, shipped, opens } = EXAMPLE_RELEASE
const SPAN = (opens - shipped) / DAY_MS
const NUDGE_MS = 3600

const say = (time: number) =>
  new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

const clamp = (day: number) => Math.max(0, Math.min(SPAN, day))

export default function OpenDate() {
  const slider = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(slider, 0.5)
  const [day, setDay] = useState(0)
  const [nudge, setNudge] = useState(0)
  const [held, setHeld] = useState(false)
  const [touched, setTouched] = useState(false)
  const idle = visible && !held && !touched

  // Opens on today. Not in the first render, which happens when the site is
  // built.
  useEffect(() => {
    setDay(clamp(Math.floor((Date.now() - shipped) / DAY_MS)))
  }, [])

  // Scrolled away and back, it shows itself again.
  useEffect(() => {
    if (!visible) setTouched(false)
  }, [visible])

  useEffect(() => {
    if (!idle || reducedMotion()) {
      setNudge(0)
      return
    }
    const from = performance.now()
    const way = day > SPAN * 0.8 ? -1 : 1
    let frame = 0
    const step = (now: number) => {
      const t = ((now - from) % NUDGE_MS) / NUDGE_MS
      const lean = t < 0.5 ? Math.sin((Math.PI * t) / 0.5) ** 2 : 0
      setNudge(Math.round(lean * SPAN * 0.085) * way)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [idle, day])

  const at = clamp(day + nudge)
  const open = at >= SPAN
  const left = SPAN - at
  const date = say(shipped + at * DAY_MS)

  return (
    <>
      <div
        ref={slider}
        className={cx('lic-date', idle && 'lic-date-idle')}
        style={{ '--at': at / SPAN } as CSSProperties}
        data-open={open ? '' : undefined}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <input
          type="range"
          min={0}
          max={SPAN}
          step={1}
          value={at}
          aria-label="Date"
          aria-valuetext={date}
          onChange={(event) => {
            setTouched(true)
            setNudge(0)
            setDay(Number(event.target.value))
          }}
        />
        <span className="lic-date-grip" aria-hidden="true">
          <svg
            viewBox="0 0 64 64"
            fill="none"
            stroke="currentColor"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M23 21 12 32l11 11" opacity={at > 0 ? 1 : 0.28} />
            <path d="M41 21l11 11-11 11" opacity={open ? 0.28 : 1} />
          </svg>
        </span>
      </div>
      <div className="lic-date-ends">
        <span>
          <strong>{say(shipped)}</strong>
          {version} ships
        </span>
        <span>
          <strong>{say(opens)}</strong>
          {version} becomes Apache 2.0
        </span>
      </div>
      <div className="lic-date-now">
        <p className="lic-date-left">
          {open ? 'Apache 2.0' : `${left} day${left === 1 ? '' : 's'} left`}
        </p>
        <p aria-live={idle ? 'off' : 'polite'}>
          {open
            ? `On ${say(opens)} the last rule goes. You can do anything with ${version}, a competing product included.`
            : `On ${date} you can use, change and host ${version} for free. The only thing off the table is a competing product.`}
        </p>
      </div>
    </>
  )
}
