// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Does it work on my phone?": the five tabs of the phone terminal, written
// large, next to a phone that shows the one that was picked. One recording goes
// through all five. Until it runs (no autoplay, less motion), each tab has a
// still, taken from that same recording.
import { Answer, PhoneFrame } from '@pairlens/design-system'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

interface Tab {
  name: string
  still: string
  alt: string
  /** The part of the recording a press on the tab plays, in seconds. It stops
   * up to a quarter of a second late, so it ends well before the next tab. */
  film: readonly [from: number, to: number]
}

const TABS: ReadonlyArray<Tab> = [
  {
    name: 'Watchlist',
    still: 'watchlist',
    alt: 'The watchlist, with a small chart and the price of each coin',
    film: [2.15, 2.8],
  },
  {
    name: 'Trade',
    still: 'trade',
    alt: 'A ticket to buy 500 USDT of Ethereum, with a button that slides to send it',
    film: [9.6, 13.95],
  },
  {
    name: 'Chart',
    still: 'chart',
    alt: 'Bitcoin on a full-screen chart on the phone',
    film: [0, 1.7],
  },
  {
    name: 'Assistant',
    still: 'assistant',
    alt: 'The assistant with a planned order, waiting to be confirmed',
    film: [4.5, 9.2],
  },
  {
    name: 'Discover',
    still: 'discover',
    alt: 'The Discover screen, with a tile for each kind of market, the market mood and featured coins',
    film: [14.35, 16.4],
  },
]
const [WATCHLIST, TRADE, CHART, ASSISTANT, DISCOVER] = TABS.keys()

/** The second at which the recording opens each tab, last one first. */
const OPENS: ReadonlyArray<readonly [second: number, tab: number]> = [
  [14.3, DISCOVER],
  [9.55, TRADE],
  [4.45, ASSISTANT],
  [3.15, CHART],
  [2.1, WATCHLIST],
]

/** Which tab the recording shows at a given second. */
function tabAt(second: number): number {
  return OPENS.find(([from]) => second >= from)?.[1] ?? CHART
}

export default function PhoneTour({ children }: { children?: ReactNode }) {
  const phone = useRef<HTMLDivElement>(null)
  const film = useRef<HTMLVideoElement>(null)
  const visible = useOnScreen(phone, 0.75)
  const [playing, setPlaying] = useAutoplay()
  const [tab, setTab] = useState(CHART)
  /** True once the recording has really started: until then there are stills. */
  const [rolling, setRolling] = useState(false)
  /** Set by a press on a tab: play up to here, then stop. */
  const until = useRef<number | null>(null)

  useEffect(() => {
    const video = film.current
    if (!video) return
    if (!playing || !visible) {
      if (until.current === null || !visible) video.pause()
      // The tour starts over for whoever scrolls back to it.
      if (playing && !visible) {
        if (video.currentTime > 0) video.currentTime = 0
        setTab(CHART)
      }
      return
    }
    until.current = null
    video.play().catch(() => setPlaying(false))
  }, [playing, visible, setPlaying])

  const pick = (index: number) => {
    track('phone_tab_opened', { tab: TABS[index].name })
    setTab(index)
    setPlaying(false)
    const video = film.current
    if (!video || !rolling) return
    const [from, to] = TABS[index].film
    until.current = to
    video.currentTime = from
    video.play().catch(() => {})
  }

  return (
    <>
      <Answer id="phone" question="Does it work on my phone?">
        Just open it.
      </Answer>
      <div className="home-phone">
        <div>
          <p className="home-phone-text">
            Your phone gets a terminal of its own, right in the browser: the
            chart, the order book, order entry with your limits, and the
            assistant. No app store, and nothing to install.
          </p>
          <div className="home-phone-row">
            <div
              className="home-tabs"
              role="group"
              aria-label="Tabs on the phone"
            >
              {TABS.map(({ name }, index) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={index === tab}
                  onClick={() => pick(index)}
                >
                  {name}
                </button>
              ))}
            </div>
            {children}
          </div>
          <div className="home-phone-foot">
            <PauseToggle
              playing={playing}
              onChange={setPlaying}
              thing="the phone"
              size="small"
            />
            <p>
              Tap a tab to open it. The order and the chat are examples. Sign in
              on both and your drawings, indicators and settings follow you.
            </p>
          </div>
        </div>
        <div ref={phone} className="home-phone-frame">
          <PhoneFrame>
            <div className="home-screen">
              <img
                src="/screens/phone-chart.webp"
                alt={TABS[CHART].alt}
                width={804}
                height={1748}
                loading="lazy"
                decoding="async"
              />
              <video
                ref={film}
                muted
                playsInline
                preload="none"
                aria-label="A recording of the terminal on a phone: a finger reads the chart, the watchlist opens Ethereum, the assistant plans an order, another one is sent with a slide of the finger, and Discover opens"
                className={rolling ? undefined : 'home-film-waiting'}
                onPlaying={() => setRolling(true)}
                onTimeUpdate={({ currentTarget: video }) => {
                  const stop = until.current
                  if (stop !== null) {
                    if (video.currentTime >= stop) video.pause()
                  } else if (!video.paused) setTab(tabAt(video.currentTime))
                }}
                onEnded={({ currentTarget: video }) => {
                  if (until.current !== null) return
                  video.currentTime = 0
                  video.play().catch(() => setPlaying(false))
                }}
              >
                <source
                  src="/screens/mobile.webm"
                  type='video/webm; codecs="av01.0.08M.08"'
                />
                <source src="/screens/mobile.mp4" type="video/mp4" />
              </video>
              {TABS.map(({ still, alt }, index) =>
                index === CHART || rolling ? null : (
                  <img
                    key={still}
                    className="home-sheet"
                    data-open={index === tab ? '' : undefined}
                    src={`/screens/phone-${still}.webp`}
                    alt={index === tab ? alt : ''}
                    loading="lazy"
                    decoding="async"
                  />
                ),
              )}
            </div>
          </PhoneFrame>
        </div>
      </div>
    </>
  )
}
