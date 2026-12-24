// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The section of /charts about what a chart can look like. All of it wears the
// look, edge to edge: 36 ready ones on a rail, and every part of them to change.
import {
  Answer,
  ArrowUpIcon,
  Button,
  RoundButton,
} from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { LiveChart } from '../LiveChart'
import { HOUSE } from '../look'
import { makeBars, setRunning, useRunning } from '../market'
import { flood } from '../play/wash'
import { Backdrop } from './Backdrop'
import { Bench } from './Bench'
import { Picture } from './Picture'
import { Rack } from './Rack'
import { copyOf } from './copy'
import {
  COSTUMES,
  isStock,
  legible,
  linesOf,
  madeUp,
  nameOf,
  quietOf,
  themeOf,
  turned,
} from './costumes'
import { lettersOf } from './letters'
import { Tailor, UNSEEN } from './tailor'
import type { CSSProperties, MouseEvent } from 'react'
import type { Costume } from './costumes'
import type { Point } from './Rack'
import { PauseToggle } from '@/components/PauseToggle'
import { track } from '@/scripts/analytics-events'
import './fonts.css'

/** One that nobody takes for the look of the page. */
const FIRST = COSTUMES.findIndex(({ name }) => name === 'A comic book')
const STILL = makeBars(64)

/** A candle has room for what a brush draws, on a phone too. */
const barsIn = (width: number) =>
  Math.max(16, Math.min(44, Math.round((width - 72) / (width < 600 ? 19 : 31))))

const middleOf = ({ currentTarget }: MouseEvent): Point => {
  const { left, top, width, height } = currentTarget.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

const dressOf = (wears: Costume) => {
  const { family, size = 1, title, single } = lettersOf(wears.letters)
  return {
    '--card': wears.ground,
    '--background': wears.ground,
    '--foreground': legible(wears.ink, wears.ground),
    '--quiet': quietOf(wears),
    '--lines': linesOf(wears),
    '--letters': family,
    '--size': size,
    '--title': title[0],
    '--track': `${title[1]}em`,
    '--weight': single ? 400 : 700,
  } as CSSProperties
}

/** Says what somebody ended up with, not everything on the way there. */
function useReport() {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return (value: string) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(
      () => track('chart_skin_changed', { control: 'wardrobe', value }),
      900,
    )
  }
}

export default function Wardrobe() {
  const box = useRef<HTMLElement>(null)
  const tailor = useRef<Tailor | null>(null)
  const [at, setAt] = useState(FIRST)
  /** What somebody made of it. */
  const [own, setOwn] = useState<Costume | null>(null)
  const [hue, setHue] = useState(0)
  const [seen, setSeen] = useState(false)
  const [copied, setCopied] = useState(false)
  const running = useRunning()
  const report = useReport()

  const ready = COSTUMES[at]
  const changed = own !== null || hue !== 0
  const wears = turned(own ?? ready, hue)
  const latest = useRef(wears)
  latest.current = wears

  /** `from` is where it pours out of, and `open` makes the candles jump up. */
  const wear = (
    next: { at?: number; own?: Costume | null; hue?: number },
    how: { from?: Point; open?: boolean } = {},
  ) => {
    const made = {
      at: next.at ?? at,
      own: next.own === undefined ? own : next.own,
      hue: next.hue ?? hue,
    }
    const look = turned(made.own ?? COSTUMES[made.at], made.hue)
    if (how.from && box.current && tailor.current)
      flood(
        box.current,
        tailor.current.engine,
        how.from,
        legible(look.ink, look.ground),
      )
    tailor.current?.show(look, how.open)
    setAt(made.at)
    setOwn(made.own)
    setHue(made.hue)
  }
  const pick = (next: number, from?: Point) => {
    if (next === at && !changed) return
    wear({ at: next, own: null, hue: 0 }, { from })
    report(COSTUMES[next].name)
  }
  const step = (by: number) => (event: MouseEvent) =>
    pick((at + by + COSTUMES.length) % COSTUMES.length, middleOf(event))

  // Nothing moves while nobody can see it, and the first time somebody can, the
  // candles open.
  const opened = useRef(false)
  useEffect(() => {
    if (!box.current) return
    const observer = new IntersectionObserver(([{ isIntersecting }]) =>
      setSeen(isIntersecting),
    )
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])
  const chart = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!chart.current) return
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting || !tailor.current || opened.current) return
        opened.current = true
        tailor.current.show(latest.current, true)
      },
      { threshold: 0.4 },
    )
    observer.observe(chart.current)
    return () => observer.disconnect()
  }, [])
  const moves = seen && running
  useEffect(() => tailor.current?.live(moves), [moves])

  const name = changed ? nameOf(wears) : ready.name
  return (
    // The README of the library links to this name.
    <div
      id="style"
      className="wardrobe-stage"
      style={{ background: wears.ground }}
    >
      <section
        ref={box}
        className={cx('wardrobe', ground('panel'), 'pds-band')}
        aria-labelledby="look"
        style={dressOf(wears)}
        data-still={moves ? undefined : ''}
      >
        <Backdrop wears={wears} />
        <Answer id="look" question="Will it match my app?">
          It has no look.
        </Answer>
        <p className="wardrobe-lead">
          The library draws the chart and leaves the rest to you: the colors,
          the letters, what is behind it, even the candles. Drag along the rail,
          then change anything you like.
        </p>
        <Rack at={at} worn={!changed} onWear={pick} />

        <div className="wardrobe-name">
          <p
            aria-live="polite"
            style={{ '--long': name.length } as CSSProperties}
          >
            <strong>{name}</strong>
            <span>
              {changed
                ? `Yours. It started as ${ready.name.replace(/^(A|An|The) /, (word) => word.toLowerCase())}`
                : `${at + 1} of ${COSTUMES.length}`}
            </span>
          </p>
          <div>
            <RoundButton
              label="The look before"
              className="wardrobe-back"
              onClick={step(-1)}
            >
              <ArrowUpIcon />
            </RoundButton>
            <RoundButton
              label="The next look"
              className="wardrobe-on"
              onClick={step(1)}
            >
              <ArrowUpIcon />
            </RoundButton>
            <PauseToggle
              playing={running}
              onChange={setRunning}
              thing="the market"
            />
          </div>
        </div>

        <div
          ref={chart}
          className="wardrobe-chart charts-plot"
          data-own={isStock(wears) ? undefined : ''}
        >
          <LiveChart
            label={`A made-up market, as ${name}`}
            look={HOUSE}
            options={{
              theme: themeOf(ready),
              chartType: 'baseline',
              baselineConfig: UNSEEN,
              onSizeChange: ({ width }) =>
                tailor.current?.engine.executeCommand({
                  type: 'scrollToLatest',
                  payload: { bars: barsIn(width) },
                }),
            }}
            onReady={(engine) => {
              const made = new Tailor(engine, latest.current)
              tailor.current = made
              engine.executeCommand({
                type: 'scrollToLatest',
                payload: { bars: barsIn(chart.current?.clientWidth ?? 0) },
              })
              return () => {
                made.dispose()
                tailor.current = null
              }
            }}
          >
            <Picture wears={wears} bars={STILL} />
          </LiveChart>
          <span>BTC-USD, a made-up market</span>
        </div>

        <div className="wardrobe-make">
          <h3>Make it yours</h3>
          <div className="pds-row">
            <Button
              onClick={(event) => {
                wear({ own: madeUp(), hue: 0 }, { from: middleOf(event) })
                report('made up')
              }}
            >
              Make something up
            </Button>
            <Button
              variant="second"
              onClick={async () => {
                await navigator.clipboard.writeText(await copyOf(wears))
                setCopied(true)
                setTimeout(() => setCopied(false), 1800)
                track('chart_skin_changed', {
                  control: 'code',
                  value: changed ? 'own look' : ready.name,
                })
              }}
            >
              {copied ? 'Copied' : 'Copy the code'}
            </Button>
            <Button
              variant="second"
              className="wardrobe-again"
              inert={!changed}
              data-gone={changed ? undefined : ''}
              onClick={(event) => pick(at, middleOf(event))}
            >
              Start over
            </Button>
          </div>
        </div>
        <Bench
          wears={wears}
          hue={hue}
          onHue={(next) => {
            wear({ hue: next })
            report('hue')
          }}
          onChange={(change, what, open) => {
            // A colour somebody picks is the one they get, however far all of
            // them are turned.
            const paints =
              'ground' in change ||
              'ink' in change ||
              'up' in change ||
              'down' in change ||
              'lines' in change
            wear(
              {
                own: paints
                  ? turned({ ...wears, ...change }, -hue)
                  : { ...(own ?? ready), ...change },
              },
              { open },
            )
            report(what)
          }}
        />
      </section>
    </div>
  )
}
