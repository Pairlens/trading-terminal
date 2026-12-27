// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The desk of /browser that plays: a chart, a page next to it, and three days on
// which the page moved the chart. It plays by itself until somebody takes over.
// What is on screen follows from one clock (clock.ts).
import { cx } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { SiteIcon } from './SiteIcon'
import { DAYS } from './days'
import { SitePage } from './pages'
import { LOADED, TYPED, frameAt, lengthOf, secondOf } from './clock'
import { ReplayChart } from './ReplayChart'
import type { CSSProperties, ReactNode } from 'react'
import { MovingPane, Pane } from '@/components/desk/Pane'
import { PauseToggle } from '@/components/PauseToggle'
import { signed } from '@/lib/market'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { useMovingTiles } from '@/lib/moving-tiles'
import { track } from '@/scripts/analytics-events'

/** How long the end of a day stays before the next one, in seconds. */
const STAY = 3.5
/** What there is before any script: the page is open and the post is about to
 * land. */
const FIRST = LOADED

const DATE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
})

/** The three buttons of a browser. They go through the three days. */
function BarButton({
  label,
  path,
  onClick,
}: {
  label: string
  path: string
  onClick: () => void
}) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      >
        <path d={path} />
      </svg>
    </button>
  )
}

export default function Replay({ children }: { children?: ReactNode }) {
  const desk = useRef<HTMLDivElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(desk, 0.4)
  const [playing, setPlaying] = useAutoplay()
  const [{ at, clock }, setNow] = useState({ at: 0, clock: FIRST })
  const day = DAYS[at]
  const length = lengthOf(day)
  const frame = frameAt(day, clock)
  const { board, order, tile, gap, status } = useMovingTiles({
    names: ['the chart', 'the page'],
    onMove: (how) => track('tiles_swapped', { how, board: 'browser' }),
  })

  // Without movement there is nothing to wait for: the whole day is there, and
  // the slider goes back through it.
  useEffect(() => {
    if (reducedMotion()) setNow({ at: 0, clock: lengthOf(DAYS[0]) })
  }, [])

  useEffect(() => {
    if (!playing || !visible) return
    let last = performance.now()
    let request = requestAnimationFrame(function step(time) {
      // A tab that comes back does not jump ahead.
      const passed = Math.min(0.1, Math.max(0, (time - last) / 1000))
      last = time
      setNow((was) => {
        const next = was.clock + passed
        return next < lengthOf(DAYS[was.at]) + STAY
          ? { ...was, clock: next }
          : { at: (was.at + 1) % DAYS.length, clock: 0 }
      })
      request = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(request)
  }, [playing, visible])

  // On a phone the three names do not fit next to each other.
  useEffect(() => {
    const row = chips.current
    const chosen = row?.children[at]
    if (!row || !(chosen instanceof HTMLElement)) return
    row.scrollTo({
      left: chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2,
      behavior: reducedMotion() ? 'instant' : 'smooth',
    })
  }, [at])

  /** Somebody picked a day. It plays from its first second. */
  const open = (next: number, how: 'chip' | 'back' | 'forward' | 'reload') => {
    const to = (next + DAYS.length) % DAYS.length
    const calm = reducedMotion()
    setNow({ at: to, clock: calm ? lengthOf(DAYS[to]) : 0 })
    if (!calm) setPlaying(true)
    track('browser_day_opened', { day: DAYS[to].id, how })
  }

  const scrub = (to: number) => {
    setPlaying(false)
    setNow({ at, clock: to })
  }

  const typed = Math.min(1, clock / TYPED)
  const address = day.address.slice(0, Math.ceil(typed * day.address.length))
  const loaded = clock >= LOADED
  const talk = Math.round((clock / length) * 10) / 10
  const time = TIME.format(frame.time)
  const { says } = day.moments[frame.moment]
  const marks = day.moments
    .flatMap(({ at: when, mark }) =>
      mark ? [{ ...mark, when, share: secondOf(day, when) / length }] : [],
    )
    .map((mark, i, all) => ({
      ...mark,
      // Close to the next one, its words go on the other side of its line.
      before: i + 1 < all.length && all[i + 1].share - mark.share < 0.25,
    }))

  const chart = (
    <Pane
      className="browser-plot"
      title={day.pair}
      note={`${day.every}, ${DATE.format(frame.time)}, ${time} UTC`}
    >
      <div className="browser-count">
        <p className={frame.change < 0 ? 'browser-fell' : undefined}>
          {signed(frame.change, Math.abs(frame.change) < 100 ? 1 : 0)}
          <small>{day.since}</small>
        </p>
        <p key={`${day.id} ${frame.moment}`} className="browser-says">
          {says}
        </p>
      </div>
      <ReplayChart
        frame={frame}
        label={`${day.coin} on ${DATE.format(frame.time)}. ${says}`}
      />
    </Pane>
  )

  const page = (
    <Pane className="browser-web" title="Web">
      <div className="browser-bar">
        <BarButton
          label="Back a day"
          path="M12.5 3.5 6 10l6.5 6.5"
          onClick={() => open(at - 1, 'back')}
        />
        <BarButton
          label="Forward a day"
          path="M7.5 3.5 14 10l-6.5 6.5"
          onClick={() => open(at + 1, 'forward')}
        />
        <BarButton
          label="Play this day again"
          path="M16 10a6 6 0 1 1-2-4.5M14.4 1.6v4.2h-4.2"
          onClick={() => open(at, 'reload')}
        />
        <p className="browser-address">
          <span>{address}</span>
          {typed < 1 && <span className="pds-caret" />}
        </p>
        <span
          className="browser-loading"
          data-on={typed === 1 && !loaded ? '' : undefined}
        />
      </div>
      <div className="browser-window">
        {loaded && (
          <SitePage
            key={day.id}
            site={day.id}
            moment={frame.moment}
            talk={talk}
          />
        )}
      </div>
    </Pane>
  )

  return (
    <div className="browser-replay">
      <div className="browser-replay-head">
        <h3>Three real days, replayed.</h3>
        <div
          ref={chips}
          className="pds-chips"
          role="group"
          aria-label="Days to replay"
        >
          {DAYS.map(({ id, site, coin }, index) => (
            <button
              key={id}
              type="button"
              className="pds-chip browser-day"
              aria-pressed={index === at}
              onClick={() => open(index, 'chip')}
            >
              <SiteIcon site={id} />
              {site} and {coin}
            </button>
          ))}
        </div>
      </div>
      <div ref={desk}>
        <div className="browser-desk moving" {...board}>
          {order.map((which) => (
            <MovingPane.Provider key={which} value={tile(which)}>
              {which === 0 ? chart : page}
            </MovingPane.Provider>
          ))}
          <div className="moving-gap" style={gap} />
        </div>
      </div>
      <p className="pds-hidden" role="status">
        {status}
      </p>
      <div
        className="browser-time"
        style={{ '--gone': Math.min(1, clock / length) } as CSSProperties}
      >
        <PauseToggle
          playing={playing}
          thing="the replay"
          onChange={setPlaying}
        />
        <div className="browser-track">
          <input
            type="range"
            min={0}
            max={length}
            step={0.02}
            value={Math.min(length, clock)}
            aria-label="Time of the day"
            aria-valuetext={`${time} UTC, ${signed(frame.change)}. ${says}`}
            onChange={(event) => scrub(Number(event.target.value))}
            onPointerUp={() =>
              track('browser_day_opened', { day: day.id, how: 'slider' })
            }
          />
          {marks.map(({ name, when, share, before }) => (
            <button
              key={name}
              type="button"
              className={cx('browser-jump', before && 'browser-jump-before')}
              style={{ '--at': share } as CSSProperties}
              onClick={() => {
                // A moment later, so the candle it is about is there.
                scrub(Math.min(length, share * length + 1 / day.speed))
                track('browser_day_opened', { day: day.id, how: 'mark' })
              }}
            >
              <span>{TIME.format(new Date(when))}</span> {name}
            </button>
          ))}
        </div>
      </div>
      {children}
    </div>
  )
}
