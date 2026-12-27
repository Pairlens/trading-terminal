// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One story, large: its picture on one side, what it says and how it reads for
 * the assets it names on the other.
 *
 * It opens out of the row it was opened from (that row's own picture grows
 * into place) and closes back into the row of whichever story is on screen by
 * then. Arrows and the wheel turn to the next story, and nearing the end pages
 * in older ones, so a morning's news can be read without going back to the
 * list once.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Link } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  CandlestickChart,
  ExternalLink,
  Loader2,
  Search,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import type { NewsArticle } from '@pairlens/shared/instrument-types'

import {
  SENTIMENT_ICONS,
  SENTIMENT_TEXT_CLASSES,
  formatSentimentScore,
  formatTopicLabel,
  isCryptoNewsTicker,
  newsTickerBase,
  sentimentDirection,
  sentimentWord,
  useNewsFeedAnchor,
} from '@/components/news/news-shared'
import { StoryImage } from '@/components/news/story-image'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { chartLinkProps } from '@/lib/market-ref/link'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/** How many stories from the end an older page is asked for. */
const LOAD_AHEAD = 3

/** A turn takes this long, and the wheel waits for it. */
const TURN_MS = 420

/** Assets named under a story. More than this is a list, not an answer. */
const MAX_TICKERS = 4

const EASE = 'cubic-bezier(.2,.9,.15,1)'

export function NewsReaderDialog({
  articles,
  initialIndex,
  onClose,
  onEndReached,
  hasMore = false,
  isLoadingMore = false,
}: {
  articles: Array<NewsArticle>
  initialIndex: number
  onClose: () => void
  onEndReached?: () => void
  hasMore?: boolean
  isLoadingMore?: boolean
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(initialIndex)
  const [direction, setDirection] = useState<1 | -1>(1)
  const popupRef = useRef<HTMLDivElement>(null)
  const pictureRef = useRef<HTMLDivElement>(null)
  const busyUntil = useRef(0)
  const leaving = useRef(false)

  // The feed behind this reader polls. A story arriving at the head would move
  // every position down by one and swap the article out from under whoever is
  // reading it, so the reader keeps the feed it opened with and only takes
  // what paging appends.
  const anchored = useNewsFeedAnchor(articles)

  const trimmed = query.trim().toLowerCase()
  const searching = trimmed.length > 0
  const stories = useMemo(() => {
    if (!searching) return anchored
    return anchored.filter(
      (story) =>
        story.title.toLowerCase().includes(trimmed) ||
        story.summary.toLowerCase().includes(trimmed) ||
        story.source.toLowerCase().includes(trimmed) ||
        story.tickerSentiment.some((ts) =>
          ts.ticker.toLowerCase().includes(trimmed),
        ),
    )
  }, [anchored, searching, trimmed])

  const at = Math.min(index, Math.max(0, stories.length - 1))
  const story = stories.at(at)

  // Older stories arrive before the reader runs out. While a search is active
  // paging is by hand, so a rare word cannot fetch page after page.
  useEffect(() => {
    if (!hasMore || isLoadingMore || !onEndReached || searching) return
    if (stories.length - at <= LOAD_AHEAD) onEndReached()
  }, [at, stories.length, hasMore, isLoadingMore, onEndReached, searching])

  const turn = useCallback(
    (by: 1 | -1) => {
      const next = at + by
      const now = performance.now()
      if (now < busyUntil.current || next < 0 || next >= stories.length) return
      busyUntil.current = now + TURN_MS
      setDirection(by)
      setIndex(next)
    },
    [at, stories.length],
  )

  // The picture grows out of the row's own. Runs once, when the popup is in
  // the page and has a size.
  const opened = useRef(false)
  const setPopup = useCallback((node: HTMLDivElement | null) => {
    popupRef.current = node
    if (!node || opened.current) return
    opened.current = true
    if (prefersReducedMotion()) return
    const picture = pictureRef.current?.firstElementChild
    const from = story && rowPicture(story)
    if (picture instanceof HTMLElement && from) {
      growPicture(node, picture, from, false)
    } else {
      node.animate(
        [
          { transform: 'translateY(40px) scale(.96)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 320, easing: EASE },
      )
    }
    // Only ever for the story it opened on.
  }, [])

  const close = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    const popup = popupRef.current
    const picture = pictureRef.current?.lastElementChild
    const to = story && rowPicture(story)
    const row = to?.closest<HTMLElement>('[data-story]')
    const done = () => {
      onClose()
      row?.focus({ preventScroll: true })
    }
    if (!popup || prefersReducedMotion()) return done()
    popup.dataset.leaving = ''
    const run =
      picture instanceof HTMLElement && to
        ? growPicture(popup, picture, to, true)
        : popup.animate(
            [
              { transform: 'none', opacity: 1 },
              { transform: 'translateY(30px)', opacity: 0 },
            ],
            { duration: 180, fill: 'forwards' },
          )
    run.finished.then(done, done)
  }, [onClose, story])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const by = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
    }[event.key] as 1 | -1 | undefined
    if (!by) return
    // Left and right belong to the caret while somebody types.
    const typing = event.target instanceof HTMLInputElement
    if (typing && event.key.match(/Left|Right/)) return
    event.preventDefault()
    turn(by)
  }

  const onWheel = (event: React.WheelEvent) => {
    if (Math.abs(event.deltaY) <= 24) return
    // A long story scrolls first, and turns once it has nowhere left to go.
    const text = (event.target as HTMLElement).closest('[data-story-text]')
    if (text && text.scrollHeight > text.clientHeight + 1) {
      const end =
        event.deltaY > 0
          ? text.scrollTop + text.clientHeight >= text.scrollHeight - 1
          : text.scrollTop <= 0
      if (!end) return
    }
    turn(event.deltaY > 0 ? 1 : -1)
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="news-reader-scrim fixed inset-0 z-50 bg-background/82" />
        <Dialog.Popup
          ref={setPopup}
          initialFocus={popupRef}
          onKeyDown={onKeyDown}
          onWheel={onWheel}
          className="news-reader fixed top-1/2 left-1/2 z-50 grid h-[min(640px,calc(100svh-48px))] w-[min(1060px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 grid-cols-[minmax(0,44fr)_minmax(0,56fr)] overflow-hidden rounded-[26px] bg-popover text-foreground outline-hidden"
        >
          <Dialog.Title className="sr-only">
            {t('news.reader.title')}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {t('news.articleDetails')}
          </Dialog.Description>

          <div
            ref={pictureRef}
            className="news-reader-picture relative overflow-hidden bg-well"
          >
            <AnimatePresence initial={false} custom={direction}>
              {story && (
                <motion.div
                  key={story.url}
                  custom={direction}
                  variants={TURN}
                  initial="enter"
                  animate="rest"
                  exit="leave"
                  transition={{
                    duration: TURN_MS / 1000,
                    ease: [0.2, 0.9, 0.2, 1],
                  }}
                  className="absolute inset-0"
                >
                  <StoryPicture story={story} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex min-w-0 flex-col pt-5 pr-6 pb-[22px] pl-8">
            <div className="flex shrink-0 items-center gap-1.5 text-[14px] text-muted-foreground">
              {story && (
                <>
                  <span className="truncate font-semibold text-foreground">
                    {story.source}
                  </span>
                  <StoryTime at={story.timePublished} />
                </>
              )}
              <label className="ml-auto flex h-[38px] w-40 min-w-0 shrink items-center gap-2 rounded-[13px] px-3 transition-colors focus-within:bg-key hover:bg-key">
                <Search className="size-4 shrink-0" />
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setIndex(0)
                  }}
                  aria-label={t('news.reader.searchPlaceholder')}
                  placeholder={t('news.reader.searchPlaceholder')}
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-hidden placeholder:text-muted-foreground"
                />
              </label>
              <Dialog.Close
                aria-label={t('common.close')}
                className="grid size-[38px] shrink-0 cursor-pointer place-items-center rounded-[13px] text-foreground outline-hidden transition-colors hover:bg-key focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-[19px]" />
              </Dialog.Close>
            </div>

            {story ? (
              <StoryBody
                key={story.url}
                story={story}
                onLeave={onClose}
                position={
                  <span className="mr-1 ml-auto text-right text-[13px] text-muted-foreground tabular-nums">
                    {t('news.reader.position', {
                      at: at + 1,
                      total: `${stories.length}${hasMore ? '+' : ''}`,
                    })}
                    {!hasMore && at === stories.length - 1 && !searching && (
                      <span className="block text-[12px]">
                        {t('news.reader.caughtUp')}
                      </span>
                    )}
                  </span>
                }
                turnButtons={
                  <>
                    <TurnButton
                      label={t('news.reader.previousArticle')}
                      disabled={at <= 0}
                      onClick={() => turn(-1)}
                    >
                      <ArrowUp className="size-5" strokeWidth={2.25} />
                    </TurnButton>
                    {at >= stories.length - 1 && hasMore && onEndReached ? (
                      <TurnButton
                        label={t('news.reader.loadOlder')}
                        disabled={isLoadingMore}
                        onClick={onEndReached}
                      >
                        <Loader2
                          className={cn(
                            'size-5',
                            isLoadingMore && 'animate-spin',
                          )}
                        />
                      </TurnButton>
                    ) : (
                      <TurnButton
                        label={t('news.reader.nextArticle')}
                        disabled={at >= stories.length - 1}
                        onClick={() => turn(1)}
                      >
                        <ArrowDown className="size-5" strokeWidth={2.25} />
                      </TurnButton>
                    )}
                  </>
                }
              />
            ) : (
              <div className="flex flex-1 flex-col items-start justify-center gap-4">
                <p className="font-display text-[30px] leading-none font-semibold tracking-[-0.045em]">
                  {t('news.reader.noMatches')}
                </p>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setQuery('')}>
                    {t('news.reader.clearSearch')}
                  </Button>
                  {hasMore && onEndReached && (
                    <Button
                      variant="secondary"
                      onClick={() => onEndReached()}
                      disabled={isLoadingMore}
                    >
                      {isLoadingMore && <Loader2 className="animate-spin" />}
                      {t('news.reader.loadOlder')}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const TURN = {
  enter: (by: number) =>
    prefersReducedMotion() ? { y: 0 } : { y: `${by * 100}%`, zIndex: 1 },
  rest: { y: 0, zIndex: 1 },
  leave: (by: number) =>
    prefersReducedMotion()
      ? { y: 0, transition: { duration: 0 } }
      : { y: `${by * -34}%`, zIndex: 0 },
}

function StoryBody({
  story,
  position,
  turnButtons,
  onLeave,
}: {
  story: NewsArticle
  position: React.ReactNode
  turnButtons: React.ReactNode
  onLeave: () => void
}) {
  const { t } = useTranslation()
  const tone = sentimentDirection(story.overallSentimentLabel)
  const score = Math.max(-1, Math.min(1, story.overallSentimentScore))
  const place = ((score + 1) / 2) * 100
  const tickers = [...story.tickerSentiment]
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, MAX_TICKERS)
  const about = [
    ...(story.authors.length > 0
      ? [t('news.reader.by', { authors: story.authors.join(', ') })]
      : []),
    ...story.topics.map((topic) => formatTopicLabel(topic.topic)),
  ].join(', ')

  return (
    <div className="news-reader-words flex min-h-0 flex-1 flex-col">
      <h2
        className={cn(
          'mt-5 -ml-0.5 shrink-0 font-display font-semibold tracking-[-0.055em] text-balance break-words',
          story.title.length > 110
            ? 'text-[30px]'
            : story.title.length > 72
              ? 'text-[36px]'
              : 'text-[44px]',
          'leading-[0.98]',
        )}
      >
        {story.title}
      </h2>
      <div data-story-text className="mt-3.5 min-h-0 flex-1 overflow-y-auto">
        {about && <p className="text-[14px] text-muted-foreground">{about}</p>}
        {/* Some publishers send the headline again as the summary. */}
        {story.summary.trim() !== story.title.trim() && (
          <p className="mt-2.5 text-[14px] leading-relaxed text-pretty">
            {story.summary}
          </p>
        )}
      </div>

      <div className="mt-4 shrink-0">
        <div className="flex items-baseline justify-between gap-3">
          <span
            className={cn(
              'font-display text-[30px] leading-none font-semibold tracking-[-0.045em]',
              tone !== 'neutral' && SENTIMENT_TEXT_CLASSES[tone],
            )}
            title={story.overallSentimentLabel.replace(/[-_]/g, ' ')}
          >
            {sentimentWord(tone)}
          </span>
          <span className="truncate text-[12.5px] text-muted-foreground">
            {tickers.length > 0
              ? t('news.reader.readsFor', {
                  symbols: tickers
                    .slice(0, 3)
                    .map((ts) => newsTickerBase(ts.ticker))
                    .join(', '),
                })
              : t('news.reader.reads')}{' '}
            <span className="font-mono">{formatSentimentScore(score)}</span>
          </span>
        </div>
        <div aria-hidden className="relative mt-3 h-3.5 rounded-[7px] bg-key">
          <span
            className={cn(
              'news-reader-score absolute inset-y-0 rounded-[7px]',
              tone === 'bullish'
                ? 'bg-up'
                : tone === 'bearish'
                  ? 'bg-down'
                  : 'bg-raised',
            )}
            style={{
              left: `${Math.min(50, place).toFixed(1)}%`,
              width: `${Math.abs(place - 50).toFixed(1)}%`,
            }}
          />
          <span
            className="news-reader-knob absolute -top-[5px] -ml-3 size-6 rounded-full bg-foreground"
            style={{
              left: `${Math.min(97.5, Math.max(2.5, place)).toFixed(1)}%`,
            }}
          />
        </div>
        <div
          aria-hidden
          className="mt-2 flex justify-between text-[12.5px] text-muted-foreground"
        >
          <span>{sentimentWord('bearish')}</span>
          <span>{sentimentWord('neutral')}</span>
          <span>{sentimentWord('bullish')}</span>
        </div>
      </div>

      {tickers.length > 0 && (
        <div className="mt-4 flex shrink-0 flex-wrap gap-2">
          {tickers.map((ts) => (
            <TickerChip
              key={ts.ticker}
              raw={ts.ticker}
              label={ts.sentimentLabel}
              onOpen={onLeave}
            />
          ))}
        </div>
      )}

      <div className="mt-4 flex shrink-0 items-center gap-2">
        <a
          href={story.url}
          target="_blank"
          rel="noopener noreferrer"
          title={story.sourceDomain}
          className="flex h-[52px] shrink-0 items-center gap-2.5 rounded-2xl bg-solid px-5 text-[16px] font-semibold text-solid-foreground outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover active:translate-y-0.5"
        >
          {t('news.visitArticle')}
          <ExternalLink className="size-[17px]" strokeWidth={2.25} />
        </a>
        {position}
        {turnButtons}
      </div>
    </div>
  )
}

/** An asset the story names. It opens the chart when a connected venue lists it. */
function TickerChip({
  raw,
  label,
  onOpen,
}: {
  raw: string
  label: string
  onOpen: () => void
}) {
  const quotes = useBulkTickerQuotes()
  const market = usePreferredMarketResolver()('crypto')
  const base = newsTickerBase(raw)
  const tone = sentimentDirection(label)
  const Icon = SENTIMENT_ICONS[tone]
  const pair = `${base}-USDT`
  const listed = isCryptoNewsTicker(raw) && quotes.has(pair)

  const inside = (
    <>
      {listed && <CandlestickChart className="size-[17px]" />}
      <span className="font-display text-[16px] leading-none font-semibold tracking-[-0.02em]">
        {base}
      </span>
      <span
        className={cn(
          'flex items-center gap-0.5 text-[13px] leading-none font-medium',
          SENTIMENT_TEXT_CLASSES[tone],
        )}
        title={label.replace(/[-_]/g, ' ')}
      >
        <Icon className="size-[15px]" strokeWidth={2.5} />
        {sentimentWord(tone)}
      </span>
    </>
  )
  const className =
    'flex h-[42px] items-center gap-2 rounded-[13px] bg-key px-3'

  if (!listed) return <span className={className}>{inside}</span>
  return (
    <Link
      {...chartLinkProps(
        entryToMarketRef(
          { symbol: pair, assetClass: 'crypto', quote: 'USDT' },
          market,
        ),
      )}
      onClick={onOpen}
      className={cn(
        className,
        'outline-hidden transition-[background-color,translate] hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5',
      )}
    >
      {inside}
    </Link>
  )
}

function TurnButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-[52px] shrink-0 cursor-pointer place-items-center rounded-2xl bg-key outline-hidden transition-[background-color,translate] hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0.5 disabled:cursor-default disabled:opacity-35"
    >
      {children}
    </button>
  )
}

/** The picture, or, when there is none, the asset it is about, very large. */
function StoryPicture({ story }: { story: NewsArticle }) {
  const [broken, setBroken] = useState(false)
  if (story.bannerImage && !broken) {
    return (
      <StoryImage
        article={story}
        size="large"
        onGone={() => setBroken(true)}
        className="size-full object-cover"
      />
    )
  }
  const first = story.tickerSentiment.at(0)
  return (
    <div className="flex size-full items-end overflow-hidden bg-field-green pb-[18px] pl-5 text-ink">
      <span
        aria-hidden
        className="font-display text-[170px] leading-[0.74] font-bold tracking-[-0.075em] whitespace-nowrap"
      >
        {first ? newsTickerBase(first.ticker) : story.source}
      </span>
    </div>
  )
}

function StoryTime({ at }: { at: string }) {
  const { i18n } = useTranslation()
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return null
  return (
    <span className="shrink-0">
      {when.toLocaleString(i18n.language, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </span>
  )
}

/** The picture in the list the reader came from, while it is on screen. */
function rowPicture(story: NewsArticle): HTMLElement | null {
  const picture = document.querySelector<HTMLElement>(
    `[data-story="${CSS.escape(story.url)}"] [data-story-picture]`,
  )
  const box = picture?.getBoundingClientRect()
  return box && box.width > 0 && box.top < innerHeight && box.bottom > 0
    ? picture
    : null
}

/**
 * Moves the large picture between its own place and the row's, cut to the
 * row's shape at that end. The frame around it is only painted once the
 * picture is most of the way there, so nothing covers it on the way.
 */
function growPicture(
  popup: HTMLElement,
  picture: HTMLElement,
  row: HTMLElement,
  back: boolean,
): Animation {
  const large = picture.getBoundingClientRect()
  const small = row.getBoundingClientRect()
  const scale = Math.max(small.width / large.width, small.height / large.height)
  const x = small.left + small.width / 2 - large.left - large.width / 2
  const y = small.top + small.height / 2 - large.top - large.height / 2
  const cutX = (1 - small.width / large.width / scale) * 50
  const cutY = (1 - small.height / large.height / scale) * 50
  const frames = [
    {
      transform: `translate(${x}px,${y}px) scale(${scale})`,
      clipPath: `inset(${cutY}% ${cutX}% round 20px)`,
    },
    { transform: 'none', clipPath: 'inset(0% 0% round 0px)' },
  ]
  if (back) frames.reverse()
  const duration = back ? 260 : TURN_MS
  popup.dataset.growing = ''
  const run = picture.animate(frames, {
    duration,
    easing: EASE,
    fill: back ? 'forwards' : 'none',
  })
  if (!back) {
    popup.animate(
      [
        { backgroundColor: 'transparent' },
        { backgroundColor: 'transparent', offset: 0.55 },
        {},
      ],
      { duration },
    )
    void run.finished.then(
      () => delete popup.dataset.growing,
      () => delete popup.dataset.growing,
    )
  }
  return run
}
