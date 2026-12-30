// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Three ways to break the line under an order book, and what the library does
// about each. It goes through them by itself until somebody presses one.
import { cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { Ladder } from './Ladder'
import { Strip } from './Strip'
import { useRepair } from './useRepair'
import type { Break } from './useRepair'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const BREAKS: ReadonlyArray<{ how: Break; name: string; text: string }> = [
  {
    how: 'cut',
    name: 'Cut the connection',
    text: 'The Wi-Fi drops, or the exchange restarts.',
  },
  {
    how: 'lose',
    name: 'Lose one message',
    text: 'The book still looks right, and it is wrong.',
  },
  {
    how: 'sleep',
    name: 'Shut the laptop',
    text: 'An hour later the line is dead and no error says so.',
  },
]
/** Time to read what happened before the next one. */
const NEXT_MS = 6500
const FIRST_MS = 1800

export default function Repairs() {
  const box = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.3)
  const [playing, setPlaying] = useAutoplay()
  /** Somebody pressed one, so it stops doing it by itself. */
  const [taken, setTaken] = useState(false)
  const running = visible && (playing || taken)
  const { shown, passed, breakIt } = useRepair(running)
  const { bids, asks, how, isBroken, isAsleep, log, took } = shown

  const next = useRef(0)
  useEffect(() => {
    if (!running || taken) return
    let timer: ReturnType<typeof setTimeout>
    const go = () => {
      if (breakIt(BREAKS[next.current % BREAKS.length].how)) next.current += 1
      timer = setTimeout(go, NEXT_MS)
    }
    timer = setTimeout(go, FIRST_MS)
    return () => clearTimeout(timer)
  }, [running, taken, breakIt])

  const press = (chosen: Break) => {
    track('connector_line_broken', { how: chosen })
    setTaken(true)
    setPlaying(true)
    // Where nothing moved yet, the line has to stand before it can break.
    const attempt = (left: number) => {
      if (!breakIt(chosen) && left > 0) setTimeout(attempt, 200, left - 1)
    }
    attempt(running ? 0 : 15)
  }

  return (
    <div ref={box} className="conn-repairs">
      <div className="conn-breaks" role="group" aria-label="Break the line">
        {BREAKS.map(({ how: each, name, text }) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === how}
            onClick={() => press(each)}
          >
            <b>{name}</b>
            <span>{text}</span>
          </button>
        ))}
      </div>
      <div
        className={cx(
          'dark conn-bench',
          ground('panel'),
          isBroken && 'conn-broken',
          isAsleep && 'conn-asleep',
        )}
      >
        <div className="conn-lid">
          <Strip passed={passed} running={running} isBroken={isBroken} />
          <Ladder bids={bids} asks={asks} rows={6} />
        </div>
        <div className="conn-story">
          <p className="conn-took">
            {isAsleep
              ? 'An hour passes'
              : isBroken
                ? 'Repairing'
                : took === null
                  ? 'Live'
                  : `Repaired in ${took.toFixed(2)} s`}
          </p>
          {how === null && log.length === 0 && (
            <p className="conn-idle">
              Nothing to repair. Break it in one of the three ways above.
            </p>
          )}
          <ol aria-live="polite">
            {log.map(({ at, text }) => (
              <li key={`${at}${text}`}>
                <span>{at.toFixed(2)} s</span> {text}
              </li>
            ))}
          </ol>
          <PauseToggle
            playing={running || (playing && !visible)}
            onChange={(on) => {
              setPlaying(on)
              setTaken(false)
            }}
            thing="the order book"
            size="small"
          />
        </div>
      </div>
    </div>
  )
}
