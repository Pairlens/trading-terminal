// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the desktop app adds, acted out instead of claimed: seven little scenes
 * drawn on a 700 by 460 stage that is scaled to the room it gets.
 *
 * Every one of them is something this repository really does, so a change there
 * has to be a change here. The sleep scene is the example: `awake.rs` holds off
 * IDLE sleep and nothing else, so the computer in it keeps its lid open.
 */
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowBigUp, Layers, Play } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { CSSProperties, ReactNode } from 'react'

import './desktop-scenes.css'

export type SceneId =
  'web' | 'venues' | 'bots' | 'alerts' | 'sleep' | 'windows' | 'keychain'

export type SceneVenue = {
  id: string
  name: string
  icon?: string
  /** It refuses browsers, so only the app reaches it. */
  appOnly: boolean
}

/** The scenes in order: the colour each is set in and how long it holds. */
export const SCENES: ReadonlyArray<{ id: SceneId; fill: string; ms: number }> =
  [
    { id: 'web', fill: 'var(--field-orange)', ms: 7000 },
    { id: 'venues', fill: 'var(--field-iris)', ms: 4400 },
    { id: 'bots', fill: 'var(--field-gold)', ms: 5600 },
    { id: 'alerts', fill: 'var(--field-magenta)', ms: 5000 },
    { id: 'sleep', fill: 'var(--field-orange)', ms: 7200 },
    { id: 'windows', fill: 'var(--field-cyan)', ms: 5000 },
    { id: 'keychain', fill: 'var(--cream)', ms: 5000 },
  ]

const vars = (values: Record<string, string | number>) =>
  values as CSSProperties

/** The same numbers every time: a scene is a drawing, not a price. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

const STAGE_WIDTH = 700

/** Scales the drawing to its column. */
export function SceneStage({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = outer.current
    if (!box) return
    const fit = () => {
      if (!inner.current || !box.clientWidth) return
      inner.current.style.scale = String(box.clientWidth / STAGE_WIDTH)
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(box)
    return () => watch.disconnect()
  }, [])
  return (
    <div aria-hidden className="da-stage" ref={outer}>
      <div className="da-drawing" ref={inner}>
        {children}
      </div>
    </div>
  )
}

export function Scene({
  id,
  venues,
}: {
  id: SceneId
  venues: ReadonlyArray<SceneVenue>
}) {
  switch (id) {
    case 'web':
      return <Web />
    case 'venues':
      return <Venues venues={venues} />
    case 'bots':
      return <Bots />
    case 'alerts':
      return <Alerts />
    case 'sleep':
      return <Night />
    case 'windows':
      return <Windows />
    case 'keychain':
      return <Keychain venues={venues} />
  }
}

function Mark({ venue, size }: { venue: SceneVenue; size: number }) {
  return venue.icon ? (
    <img alt="" height={size} src={venue.icon} width={size} />
  ) : (
    <span className="da-mark-blank" style={{ width: size, height: size }}>
      <Layers strokeWidth={2} />
    </span>
  )
}

const SITES = ['x', 'reddit', 'youtube']
/** The coin they talk about, and how much is said before and after it. */
const POSTS = [
  [64, 92],
  [128, 40],
  [30, 150],
]

/** Three websites, one after the other, and a chart that never stops. */
function Web() {
  return (
    <div className="da-scene da-web">
      <span className="da-web-chart">
        <b>DOGE-USDT</b>
        <Candles seed={12} />
      </span>
      <span className="da-web-on" />
      {SITES.map((site) => (
        <span className="da-web-tab" key={site}>
          <img alt="" src={`/sites/${site}.webp`} />
        </span>
      ))}
      <div className="da-web-page da-web-x">
        {POSTS.map(([before, after]) => (
          <p key={before}>
            <i />
            <u />
            <span>
              <u style={{ width: before }} />
              <b>$DOGE</b>
              <u style={{ width: after }} />
            </span>
          </p>
        ))}
      </div>
      <div className="da-web-page da-web-reddit">
        {[412, 96, 31].map((votes) => (
          <p key={votes}>
            <span>
              <ArrowBigUp fill="currentColor" strokeWidth={0} />
              {votes}
            </span>
            <u />
            <u />
          </p>
        ))}
      </div>
      <div className="da-web-page da-web-video">
        <span>
          <Candles seed={5} />
          <Play fill="currentColor" strokeWidth={0} />
          <s />
        </span>
        <u />
        <u />
      </div>
    </div>
  )
}

/** The ones a browser reaches are in place, the others drop into their holes. */
function Venues({ venues }: { venues: ReadonlyArray<SceneVenue> }) {
  const late = venues.filter((v) => v.appOnly).length
  const first = venues.length - late
  const counts = Array.from({ length: late + 1 }, (_, i) => first + i)
  // The number takes two places. Six across, and as many rows as that takes.
  const rows = Math.max(4, Math.ceil((venues.length + 2) / 6))
  const cell = Math.floor((428 - (rows - 1) * 8) / rows)
  let drop = 0
  return (
    <div className="da-scene da-wall" style={vars({ '--cell': `${cell}px` })}>
      <span className="da-count">
        <span
          className="da-reel"
          style={vars({ '--steps': late, '--turn': `${late * 0.17}s` })}
        >
          {counts.map((count) => (
            <i key={count}>{count}</i>
          ))}
        </span>
      </span>
      {venues.map((venue) => (
        <span className="da-hole" key={venue.id}>
          <span
            className={cn('da-venue', venue.appOnly && 'da-late')}
            style={vars({ '--k': venue.appOnly ? drop++ : 0 })}
          >
            <Mark size={rows > 4 ? 32 : 42} venue={venue} />
            <em>{venue.name}</em>
          </span>
        </span>
      ))}
    </div>
  )
}

const WIDE = 634
const POINTS = (() => {
  const random = seeded(9)
  const points: Array<[number, number]> = []
  let y = 74
  for (let i = 0; i < 45; i += 1) {
    y += random() * 26 - 13 + (62 - y) * 0.07 - (i > 14 ? 1.15 : 0)
    y = Math.max(16, Math.min(100, y))
    points.push([Math.round(i * 144) / 10, Math.round(y * 10) / 10])
  }
  return points
})()
/** Where the browser stops the tab. */
const CUT = 15
const line = (points: ReadonlyArray<[number, number]>) =>
  `M${points.map((point) => point.join(' ')).join('L')}`

function BotFace({ className }: { className: string }) {
  return (
    <span className={cn('da-bot', className)}>
      <i />
      <i />
    </span>
  )
}

function Trades({ at }: { at: ReadonlyArray<number> }) {
  return at.map((i) => (
    <i
      className="da-hit"
      key={i}
      style={vars({
        left: `${POINTS[i][0]}px`,
        top: `${POINTS[i][1]}px`,
        '--k': i / 44,
      })}
    />
  ))
}

/** The same bot twice: in a tab nobody looks at, and in the app. */
function Bots() {
  const { t } = useTranslation()
  const [x, y] = POINTS[CUT]
  return (
    <div className="da-scene da-bots">
      <div className="da-lane da-tab">
        <header>
          <BotFace className="da-doze" />
          <b>{t('desktopCta.scenes.tab')}</b>
          <span>{t('desktopCta.scenes.suspended')}</span>
        </header>
        <div className="da-plot">
          <svg fill="none" height="116" viewBox="0 0 634 116" width={WIDE}>
            <path
              className="da-line"
              d={line(POINTS.slice(0, CUT + 1))}
              pathLength="100"
            />
            <path className="da-flat" d={`M${x} ${y}H${WIDE}`} />
          </svg>
          <Trades at={[6, 13]} />
        </div>
      </div>
      <div className="da-lane da-app">
        <header>
          <BotFace className="da-up" />
          <b>{t('desktopCta.scenes.app')}</b>
          <span>{t('desktopCta.scenes.trading')}</span>
        </header>
        <div className="da-plot">
          <svg fill="none" height="116" viewBox="0 0 634 116" width={WIDE}>
            <path className="da-line" d={line(POINTS)} pathLength="100" />
          </svg>
          <Trades at={[6, 13, 21, 29, 38]} />
        </div>
      </div>
    </div>
  )
}

const LINES = [62, 94, 88, 97, 71, 0, 92, 85, 96, 40]

/** Notifications, over whatever else is on the screen. */
function Alerts() {
  const { t, i18n } = useTranslation()
  const now = new Date()
  const notes = [
    [t('desktopCta.scenes.alertPrice'), t('desktopCta.scenes.alertPriceBy')],
    [t('desktopCta.scenes.alertSignal'), t('desktopCta.scenes.alertSignalBy')],
    [t('desktopCta.scenes.alertFill'), t('desktopCta.scenes.alertFillBy')],
  ]
  return (
    <div className="da-scene">
      <div className="da-menubar">
        <i />
        <u />
        <u />
        <u />
        <time>
          {now.toLocaleTimeString(i18n.language, {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </time>
      </div>
      <div className="da-page">
        <h5 />
        {LINES.map((width, i) => (
          <i key={i} style={{ width: `${width}%` }} />
        ))}
      </div>
      {notes.map(([title, by], i) => (
        <div className="da-note" key={title} style={vars({ '--k': i })}>
          <img alt="" src="/logo192.png" />
          <span>
            <b>{title}</b>
            <em>{by}</em>
          </span>
          <time>{t('desktopCta.scenes.now')}</time>
        </div>
      ))}
    </div>
  )
}

const HOURS = [23, 1, 3, 5, 7]

/** The night passes outside. Inside, someone is still up. */
function Night() {
  const { i18n } = useTranslation()
  return (
    <div className="da-scene da-night">
      <span className="da-sun" />
      <span className="da-clock">
        <span>
          {HOURS.map((hour) => (
            <i key={hour}>
              {new Date(2026, 0, 1, hour).toLocaleTimeString(i18n.language, {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </i>
          ))}
        </span>
      </span>
      <div className="da-laptop">
        <div className="da-lid">
          <span className="da-screen">
            <svg fill="none" height="150" viewBox="0 0 348 150" width="348">
              <path
                className="da-line"
                d="M0 124l30-18 26 10 34-34 28 12 32-30 30 16 34-26 28 14 36-32 28 10 42-26"
                pathLength="100"
              />
            </svg>
            <span className="da-eyes">
              <i />
              <i />
            </span>
          </span>
        </div>
        <div className="da-base" />
      </div>
    </div>
  )
}

function Candles({ seed }: { seed: number }) {
  const random = seeded(seed)
  const bars: Array<ReactNode> = []
  let y = 118
  for (let i = 0; i < 30; i += 1) {
    const close = Math.max(
      23,
      Math.min(167, y + (random() * 0.245 - 0.13) * 190),
    )
    const top = Math.min(y, close)
    const bottom = Math.max(y, close)
    const x = ((i + 0.5) * 320) / 30
    const fill = close < y ? 'var(--up-fill)' : 'var(--down-fill)'
    bars.push(
      <g fill={fill} key={i} stroke={fill}>
        <path
          d={`M${x} ${top - 4 - random() * 9}V${bottom + 4 + random() * 9}`}
          strokeWidth="1.5"
        />
        <rect
          height={Math.max(2, bottom - top)}
          rx="1"
          stroke="none"
          width="6.5"
          x={x - 3.25}
          y={top}
        />
      </g>,
    )
    y = close
  }
  return (
    <svg
      className="da-candles"
      preserveAspectRatio="none"
      viewBox="0 0 320 190"
    >
      {bars}
    </svg>
  )
}

const DEPTH = [38, 62, 45, 80, 55, 94, 88, 51, 70, 42, 64, 30]

/** A chart walks over to the second monitor and makes itself at home. */
function Windows() {
  return (
    <div className="da-scene">
      <div className="da-monitor da-left">
        <div className="da-glass">
          <span className="da-window da-stay">
            <b>BTC-USDT</b>
            <Candles seed={5} />
          </span>
          <span className="da-window da-depth">
            {DEPTH.map((width, i) => (
              <i
                key={i}
                style={{
                  width: `${width}%`,
                  background: i < 6 ? 'var(--down-fill)' : 'var(--up-fill)',
                }}
              />
            ))}
          </span>
        </div>
      </div>
      <div className="da-monitor da-right">
        <div className="da-glass" />
      </div>
      <span className="da-window da-moving">
        <b>ETH-USDT</b>
        <Candles seed={12} />
        <svg className="da-cursor" height="34" viewBox="0 0 24 24" width="34">
          <path
            d="M4 2l16 11-7 1.4L9.4 21z"
            fill="var(--cream)"
            stroke="var(--ink)"
            strokeLinejoin="round"
            strokeWidth="1.6"
          />
        </svg>
      </span>
    </div>
  )
}

const RING = 196
const KEYS = [
  { x: -166, color: 'var(--field-iris)', angle: 5, order: 3 },
  { x: -84, color: 'var(--field-gold)', angle: -3, order: 1 },
  { x: 0, color: 'var(--field-orange)', angle: 2, order: 0 },
  { x: 84, color: 'var(--field-cyan)', angle: -4, order: 2 },
  { x: 166, color: 'var(--field-magenta)', angle: 6, order: 4 },
]

/** The keys hang on the computer's own ring. */
function Keychain({ venues }: { venues: ReadonlyArray<SceneVenue> }) {
  const { t } = useTranslation()
  const marks = venues.filter((venue) => venue.icon).slice(0, KEYS.length)
  return (
    <div className="da-scene">
      <span className="da-ring" />
      {KEYS.map(({ x, color, angle, order }, i) => (
        <span
          className="da-key"
          key={x}
          style={vars({
            left: `${350 + x - 35}px`,
            top: `${Math.round(8 + Math.sqrt(RING * RING - x * x) - 13)}px`,
            color,
            '--a': `${angle}deg`,
            '--k': order,
            '--s': i % 2 ? -1 : 1,
          })}
        >
          <svg fill="currentColor" height="196" viewBox="0 0 70 196" width="70">
            <path
              d="M35 0a13 13 0 0 1 9 22.400A36 36 0 0 1 48 90V182l-13 14-13-14V90A36 36 0 0 1 26 22.400 13 13 0 0 1 35 0zm0 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14z"
              fillRule="evenodd"
            />
            <path d="M48 118h15v14H48zM48 146h21v15H48z" />
          </svg>
          {marks[i] ? <Mark size={42} venue={marks[i]} /> : null}
        </span>
      ))}
      <span className="da-servers">
        <b>{t('desktopCta.scenes.servers')}</b>
        <em>{t('desktopCta.scenes.noKeys')}</em>
      </span>
    </div>
  )
}
