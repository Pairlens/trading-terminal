// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Does it work on my phone?": the five tabs of the phone terminal, written
// large, next to a phone that shows the one that was picked. One recording
// covers the chart, the watchlist and Discover. The order and the chat are
// stills, laid over it.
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
  /** Where the recording shows it, in seconds. Left out, the still does. */
  film?: readonly [from: number, to: number]
}

const TABS: ReadonlyArray<Tab> = [
  {
    name: 'Watchlist',
    still: 'watchlist',
    alt: 'The watchlist, with a small chart and the price of each coin',
    film: [1.45, 3],
  },
  {
    name: 'Trade',
    still: 'trade',
    alt: 'An order ticket to buy Bitcoin, with the order book above it',
  },
  {
    name: 'Chart',
    still: 'chart',
    alt: 'Bitcoin on a full-screen chart on the phone',
    film: [3.6, 5],
  },
  {
    name: 'Assistant',
    still: 'assistant',
    alt: 'The assistant with a planned order, waiting to be confirmed',
  },
  {
    name: 'Discover',
    still: 'discover',
    alt: 'The Discover screen, with a tile for each kind of market, the market mood and featured coins',
    film: [5.25, 60],
  },
]
const [WATCHLIST, TRADE, CHART, ASSISTANT, DISCOVER] = TABS.keys()

/** Which tab the recording shows at a given second. */
function tabAt(second: number): number {
  if (second < 1.35) return CHART
  if (second < 3.1) return WATCHLIST
  return second < 5.1 ? CHART : DISCOVER
}

/** After the recording, the two tabs it does not have. */
const STILL_MS: Record<number, number> = { [TRADE]: 2400, [ASSISTANT]: 2600 }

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
    const still = STILL_MS[tab]
    if (!still) {
      video.play().catch(() => setPlaying(false))
      return
    }
    const timer = setTimeout(() => {
      if (tab === TRADE) return setTab(ASSISTANT)
      video.currentTime = 0
      setTab(CHART)
    }, still)
    return () => clearTimeout(timer)
  }, [playing, visible, tab, setPlaying])

  const pick = (index: number) => {
    track('phone_tab_opened', { tab: TABS[index].name })
    setTab(index)
    setPlaying(false)
    const video = film.current
    const span = TABS[index].film
    if (!video || !rolling || !span) return
    until.current = span[1]
    video.currentTime = span[0]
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
                aria-label="A recording of the terminal on a phone, moving between the chart, the watchlist and Discover"
                className={rolling ? undefined : 'home-film-waiting'}
                onPlaying={() => setRolling(true)}
                onTimeUpdate={({ currentTarget: video }) => {
                  const stop = until.current
                  if (stop !== null) {
                    if (video.currentTime >= stop) video.pause()
                  } else if (!video.paused) setTab(tabAt(video.currentTime))
                }}
                onEnded={() => {
                  if (until.current === null) setTab(TRADE)
                }}
              >
                <source
                  src="/screens/mobile.webm"
                  type='video/webm; codecs="av01.0.08M.08"'
                />
                <source src="/screens/mobile.mp4" type="video/mp4" />
              </video>
              {TABS.map(({ still, alt, film: filmed }, index) =>
                index === CHART || (rolling && filmed) ? null : (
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
