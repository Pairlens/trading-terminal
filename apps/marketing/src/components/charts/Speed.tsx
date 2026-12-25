// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Is it fast?" Nobody knows how much a million ticks a second is, so the answer is
// a whole day on the stock market. The day on the NYSE runs by itself once the
// chart is really on the screen, the others with a press. It is no film: every
// trade goes into the chart, on the device that reads the page (./replay).
import { Bubble, PlayIcon } from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx, type } from '@pairlens/design-system/classes'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DAYS, MONTHS, SOURCES, clock, inSeconds, roughly } from './days'
import { LiveChart } from './LiveChart'
import { HOUSE } from './look'
import { barsIn, finished, opening, replay, setTable, timeAt } from './replay'
import { StillChart } from './StillChart'
import type { ChartEngine } from '@pairlens/fast-financial-charts'
import type { ChartOptions } from './LiveChart'
import type { Day } from './days'
import type { Reading } from './replay'
import { track } from '@/scripts/analytics-events'

const NYSE = DAYS.findIndex(({ id }) => id === 'nyse')
/** Time to stop scrolling before the day starts. */
const PATIENCE = 350
/** How much of the chart has to be on the screen. */
const SEEN = 0.55

const count = (value: number) => value.toLocaleString('en-US')

/** Above the screen, or behind the bar at the top. */
function hidden(element: HTMLElement) {
  const bar = getComputedStyle(element).getPropertyValue('--bar-back')
  return element.getBoundingClientRect().top < (parseFloat(bar) || 0)
}

/** `ours` shows what a server of ours needed: before the page runs anything, for readers with
 * less motion, and where there is no WebGL2 (`flat`). */
type Phase = 'ours' | 'flat' | 'ready' | 'running' | 'done'

const NOTES: Record<Phase, (rate: number) => string> = {
  ours: () =>
    'A cloud server with no graphics card needs this long. Press a day to time your own device.',
  flat: () =>
    'A cloud server with no graphics card needs this long. Your own device cannot be timed, because WebGL2 is off in this browser.',
  ready: () => 'Your device is about to do it.',
  running: () => 'Your device is doing it right now.',
  done: (rate) =>
    `Your device just did it. That is ${roughly(rate)} a second, and the chart kept drawing all along.`,
}

const OPTIONS: ChartOptions = {
  timeframe: '5m',
  timeScale: { rightOffset: 200, shiftVisibleRangeOnNewBar: false },
  defaultViewport: {
    type: 'indices',
    startIndex: 0,
    endIndex: barsIn(DAYS[NYSE]) - 1,
  },
  interaction: {
    wheelZoom: false,
    dragPan: false,
    keyboardShortcuts: false,
  },
}

/** Says that there is no chart to run a day on. */
function Flat({ onFlat }: { onFlat: () => void }) {
  useEffect(onFlat, [onFlat])
  return <StillChart />
}

export default function Speed() {
  const [chosen, setChosen] = useState(NYSE)
  const [phase, setPhase] = useState<Phase>('ours')
  const [now, setNow] = useState<Reading>({ trades: 0, ms: 0 })
  /** What this device needed for each day. */
  const [mine, setMine] = useState<Partial<Record<Day['id'], number>>>({})

  const time = useRef<HTMLSpanElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const engine = useRef<ChartEngine | null>(null)
  const stop = useRef<(() => void) | undefined>(undefined)
  const day = DAYS[chosen]
  const latest = useRef(day)
  latest.current = day
  /** The next day starts by itself: the first one, and one that was left alone. */
  const alone = useRef(true)
  const visible = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const run = useCallback((next: Day) => {
    if (!engine.current) return
    clearTimeout(timer.current)
    alone.current = false
    stop.current?.()
    setNow({ trades: 0, ms: 0 })
    setPhase('running')
    stop.current = replay(engine.current, next, setNow, (reading) => {
      stop.current = undefined
      setNow(reading)
      setMine((before) => ({ ...before, [next.id]: reading.ms }))
      setPhase('done')
    })
  }, [])

  /** Starts the day that is waiting, if there is one and somebody looks. */
  const start = useCallback(() => {
    clearTimeout(timer.current)
    if (!alone.current || !visible.current || document.hidden) return
    timer.current = setTimeout(() => run(latest.current), PATIENCE)
  }, [run])

  /** Before the first trade. The day starts when somebody looks at the chart. */
  const wait = useCallback(() => {
    if (!engine.current) return
    stop.current?.()
    stop.current = undefined
    alone.current = true
    setTable(engine.current, latest.current, opening(latest.current))
    setPhase('ready')
  }, [])

  const leave = useCallback(() => {
    clearTimeout(timer.current)
    if (stop.current) wait()
  }, [wait])

  useEffect(() => {
    if (!stage.current) return
    if (reducedMotion()) alone.current = false
    else setPhase('ready')
    const observer = new IntersectionObserver(
      ([{ intersectionRatio }]) => {
        visible.current = intersectionRatio >= SEEN
        if (visible.current) start()
        else leave()
      },
      { threshold: SEEN },
    )
    observer.observe(stage.current)
    const turn = () => (document.hidden ? leave() : start())
    document.addEventListener('visibilitychange', turn)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', turn)
      clearTimeout(timer.current)
      stop.current?.()
    }
  }, [start, leave])

  const ready = useCallback(
    (chart: ChartEngine) => {
      engine.current = chart
      const first = latest.current
      const bars = reducedMotion() ? finished(first) : opening(first)
      setTable(chart, first, bars)
      start()
      return () => {
        stop.current?.()
        stop.current = undefined
        engine.current = null
      }
    },
    [start],
  )

  const flat = useCallback(() => {
    alone.current = false
    setPhase('flat')
  }, [])

  const press = (index: number) => {
    const next = DAYS[index]
    track('chart_skin_changed', { control: 'speed', value: next.id })
    setChosen(index)
    // On a phone the days are far below the time. Nobody should miss it.
    if (engine.current && hidden(time.current!)) {
      latest.current = next
      wait()
      time.current!.scrollIntoView({
        behavior: reducedMotion() ? 'auto' : 'smooth',
      })
      timer.current = setTimeout(start, PATIENCE)
    } else run(next)
  }

  const going = phase === 'ready' || phase === 'running'
  const trades = going ? (phase === 'ready' ? 0 : now.trades) : day.trades
  const ms =
    phase === 'ready'
      ? 0
      : phase === 'running'
        ? now.ms
        : (mine[day.id] ?? day.ours)
  const minutes = day.closes - day.opens

  return (
    <>
      <h2 id="fast" className={type.heading}>
        <Bubble>Is it fast?</Bubble>
        <span className={cx(type.answer, 'charts-speed')}>
          <span>
            A whole day <span>{day.on} in</span>
          </span>{' '}
          <span ref={time} className="charts-speed-time" data-phase={phase}>
            {inSeconds(ms)} seconds
          </span>
        </span>
      </h2>

      <div ref={stage} className="charts-day">
        <div className="charts-day-head">
          <p>
            <strong>
              {clock(day.opens + timeAt(trades / day.trades) * minutes)}
            </strong>{' '}
            in {day.city}
          </p>
          <p>
            <strong>{count(trades)}</strong> trades
          </p>
        </div>
        <div className="charts-day-plot">
          <LiveChart
            label={`A chart with candles of five minutes: a whole trading day ${day.long}`}
            look={HOUSE}
            options={OPTIONS}
            live={false}
            onReady={ready}
          >
            <Flat onFlat={flat} />
          </LiveChart>
        </div>
      </div>

      <ul className="charts-days">
        {DAYS.map(({ id, name, trades: all }, index) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={index === chosen}
              onClick={() => press(index)}
            >
              <span>{name}</span>
              <PlayIcon />
              <span>{roughly(all)}</span>
              <span>
                {mine[id] !== undefined && `${inSeconds(mine[id])} s`}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="charts-speed-foot">
        <p aria-live="polite">
          All {count(day.trades)} trades of an average day {day.long} go into a
          real chart. {NOTES[phase]((day.trades / ms) * 1000)}
        </p>
        <p>
          The numbers of trades are real: the average day from {MONTHS},
          published by{' '}
          <a href={SOURCES.us} target="_blank" rel="noreferrer">
            Cboe Exchange, Inc.
          </a>{' '}
          for the US and by the{' '}
          <a href={SOURCES.london} target="_blank" rel="noreferrer">
            London Stock Exchange
          </a>
          . NYSE and Nasdaq are the trades made on those two exchanges. All US
          stocks adds every other exchange and what is traded off them. The
          prices are made up. The chart takes the trades in with{' '}
          <code>applyTicks</code>, its method for busy feeds.
        </p>
      </div>
    </>
  )
}
