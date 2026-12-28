// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What it has in front of it from the web: the searches it is running, and
 * every page they came back with as a sheet you can read along with.
 *
 * A page that it opens lies on top for as long as it reads it. In between the
 * sheets go by one after the other, the ones nobody has seen first. They are
 * words and nothing else: no picture and no address of a page is asked for
 * before somebody presses it.
 */
import { Check, Pause, Play, Search } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PointerEvent } from 'react'
import type { LiveErrand, LivePage, ResearchLive } from '@/lib/research/live'
import { dateText } from '@/lib/format-time'
import {
  Letter,
  PageLink,
  hostOf,
  useWidth,
  vars,
} from '@/components/research-page/kit'
import { useLateness } from '@/components/research-page/work/fresh'
import { wordsOf } from '@/components/research-page/work/typed'

const SHEET = 292
/** Where there is room for it, so that it can be read from further away. */
const LARGE_SHEET = 372
const LARGE_FROM = 1_200
const GAP = 12
/** Long enough to read a sheet. Then the mouse is only lying there. */
const HELD_MS = 15_000
const MOST_SEARCHES = 5
/** Sheets that come at once are dealt one after the other, up to here. */
const MOST_DEALT = 9

/** How long a sheet lies there. Quicker when many wait behind it. */
function stayOf({ excerpt }: LivePage, waiting: number): number {
  const read = 1_700 + excerpt.length * 9
  return waiting > 6 ? Math.min(read, 2_100) : Math.min(read, 5_200)
}

/** The sheet that is being read, by its place. */
function useOnTop(pages: ReadonlyArray<LivePage>, still: boolean): number {
  const [at, setAt] = useState(0)
  const seen = useRef(new Set<string>())
  const open = pages.reduce(
    (last, { state }, i) => (state === 'reading' ? i : last),
    -1,
  )
  useEffect(() => {
    if (open !== -1) {
      seen.current.add(pages[open].url)
      setAt(open)
      return
    }
    const page = pages.at(at)
    if (still || !page || pages.length < 2) return
    const waiting = pages.filter(({ url }) => !seen.current.has(url)).length
    const timer = setTimeout(
      () => {
        seen.current.add(page.url)
        const fresh = pages.findIndex(({ url }) => !seen.current.has(url))
        setAt(fresh === -1 ? (at + 1) % pages.length : fresh)
      },
      stayOf(page, waiting),
    )
    return () => clearTimeout(timer)
  }, [at, open, pages, still])
  return Math.min(at, pages.length - 1)
}

function Sheet({
  page: { url, title, publishDate, excerpt, state },
  late,
  on,
  noted,
}: {
  page: LivePage
  late: number
  on: boolean
  noted: boolean
}) {
  const { t, i18n } = useTranslation()
  const [delay] = useState(Math.min(late, MOST_DEALT))
  const at = publishDate ? Date.parse(publishDate) : NaN
  const words = on ? wordsOf(excerpt) : []
  return (
    <li
      className="rs-sheet"
      data-on={on || undefined}
      data-state={state}
      style={vars({ '--late': `${delay * 85}ms` })}
    >
      <PageLink to={url} tabIndex={-1}>
        <small>
          <Letter of={url} />
          <span>{hostOf(url)}</span>
          {noted ? (
            <i className="rs-sheet-noted">
              <Check size={12} strokeWidth={3} aria-hidden />
            </i>
          ) : state === 'reading' ? (
            <em>{t('researchPage.work.now')}</em>
          ) : Number.isNaN(at) ? null : (
            <time>{dateText(at, i18n.language)}</time>
          )}
        </small>
        <b data-alone={excerpt ? undefined : ''}>{title}</b>
        {excerpt ? (
          <p>
            {on
              ? words.map((word, i) => (
                  <span
                    key={i}
                    style={vars({
                      '--late': `${Math.round(300 + (i / words.length) * 2_600)}ms`,
                    })}
                  >
                    {word}
                  </span>
                ))
              : excerpt}
          </p>
        ) : null}
      </PageLink>
    </li>
  )
}

/** The sheet stays while the mouse is moving over it. */
function useHeld(): [boolean, (event: PointerEvent) => void, () => void] {
  const [held, setHeld] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const letGo = () => {
    clearTimeout(timer.current)
    setHeld(false)
  }
  const hold = ({ pointerType, movementX, movementY }: PointerEvent) => {
    if (pointerType !== 'mouse' || (movementX === 0 && movementY === 0)) return
    clearTimeout(timer.current)
    timer.current = setTimeout(letGo, HELD_MS)
    setHeld(true)
  }
  return [held, hold, letGo]
}

type LiveSearch = Extract<LiveErrand, { kind: 'search' }>

function SearchPill({
  search: { words, done },
  late,
  order,
}: {
  search: LiveSearch
  late: number
  /** Another one: the pills change places. Nothing else moves them. */
  order: string
}) {
  const [delay] = useState(late)
  const still = useReducedMotion()
  return (
    // The one before it moves aside.
    <motion.li
      layout={still ? false : 'position'}
      layoutDependency={order}
      transition={{ type: 'spring', duration: 0.45, bounce: 0.12 }}
    >
      <div
        data-done={done || undefined}
        style={vars({ '--late': `${delay * 260}ms` })}
      >
        <Search size={15} strokeWidth={2.4} aria-hidden />
        <span>{words}</span>
      </div>
    </motion.li>
  )
}

export function ReadingDesk({ live }: { live: ResearchLive }) {
  const { t } = useTranslation()
  const { pages, notes } = live
  const [held, hold, letGo] = useHeld()
  const [paused, setPaused] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const width = useWidth(strip)
  const at = useOnTop(pages, held || paused)
  const searches = live.errands.filter(
    (one): one is LiveSearch => one.kind === 'search',
  )
  const lateSheet = useLateness(pages.length)
  const latePill = useLateness(searches.length)
  // Nobody searches the web for it: there is no AI or plugin that can.
  if (pages.length === 0 && searches.length === 0) return null

  const sheet = width >= LARGE_FROM ? LARGE_SHEET : SHEET
  const fit = Math.max(1, Math.floor((width + GAP) / (sheet + GAP)))
  // The one after it is in sight, so that it is clear where it goes.
  const first = Math.max(
    0,
    Math.min(at - Math.max(0, fit - 2), pages.length - fit),
  )
  const sources = new Set(notes.map(({ from }) => from))
  const order = `${searches.length} ${pages.length > 0}`
  const pills = searches
    .map((search, i) => (
      <SearchPill key={i} search={search} late={latePill(i)} order={order} />
    ))
    .slice(-MOST_SEARCHES)
  return (
    <section
      className="rs-field rs-desk"
      data-empty={pages.length === 0 ? '' : undefined}
      data-large={width >= LARGE_FROM ? '' : undefined}
      onPointerMove={hold}
      onPointerLeave={letGo}
    >
      <div className="rs-desk-top">
        <ul>
          {/* One line of them once there are pages, the newest first. */}
          {pages.length > 0 ? pills.reverse() : pills}
        </ul>
        {pages.length > 1 ? (
          <button
            type="button"
            aria-label={t(
              paused ? 'researchPage.work.play' : 'researchPage.work.pause',
            )}
            onClick={() => setPaused(!paused)}
          >
            {paused ? (
              <Play size={15} strokeWidth={2.4} aria-hidden />
            ) : (
              <Pause size={15} strokeWidth={2.4} aria-hidden />
            )}
          </button>
        ) : null}
      </div>
      <div ref={strip} className="rs-strip" aria-hidden>
        <ul
          style={vars({
            '--sheet': `${sheet}px`,
            '--gap': `${GAP}px`,
            '--first': first,
          })}
        >
          {pages.map((page, i) => (
            <Sheet
              key={page.url}
              page={page}
              late={lateSheet(i)}
              on={i === at}
              noted={sources.has(page.url)}
            />
          ))}
        </ul>
      </div>
    </section>
  )
}
