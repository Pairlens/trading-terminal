// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The news reader: a story per screen, each on a ground of its own.
 *
 * It fills everything above the tab bar and grows out of the headline that was
 * pressed, like every other screen. The colours only tell one story from the
 * next, so none of them is green or red: whether a story reads well or badly
 * is said at its foot, in words and on a scale.
 *
 * Three things the shape has to keep paying for:
 *
 *   - **Paging is the gesture.** `snap-y snap-mandatory` with every slide
 *     exactly one screen tall, and nothing inside a slide scrolls on its own:
 *     an inner scroller would swallow the swipe and turn a mandatory page into
 *     an optional one. A long summary is clipped under a fade instead.
 *   - **The initial alignment.** Opening on story 9 must not fly through
 *     stories 1-8. The feed element is reached through a callback ref with a
 *     `ResizeObserver` fallback because it can be measured at zero height on
 *     the frame it mounts: see `setFeedRef`.
 *   - **A story with no picture is a design, not a gap.** The headline takes
 *     the room, also when the publisher's picture turns out to be gone.
 *
 * The feed itself is `useMobileNewsFeed`, the same query entry the Discover
 * list read, so `overlay.index` still points at the story the user tapped and
 * paging here extends the list behind it.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, ArrowUpRight, Loader2, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useMobileNewsFeed } from '../panels/use-mobile-news-feed'
import { useOverlayMotion } from '../primitives/full-screen-overlay'
import { BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import {
  feedPosition,
  filterNewsArticles,
  shouldLoadOlder,
  slideIndexFromScroll,
} from '../lib/news-reader-feed'
import type { MobileOverlay } from '../mobile-focus-context'
import type { NewsArticle } from '@pairlens/shared/instrument-types'
import {
  formatRelativeTime,
  formatSentimentScore,
  formatTopicLabel,
  newsTickerBase,
  sentimentDirection,
  sentimentWord,
  topNewsTicker,
  useNewsFeedAnchor,
} from '@/components/news/news-shared'
import { StoryImage } from '@/components/news/story-image'
import { fitTitle } from '@/lib/fit-title'

/** One after the other. Green and red are money, so they are not here. */
const GROUNDS = [
  'bg-field-cyan',
  'bg-field-gold',
  'bg-field-iris',
  'bg-field-orange',
]
/** How many of the symbols a story names get their own reading. */
const MAX_TICKERS = 4

type NewsReaderSheetProps = {
  overlay: Extract<MobileOverlay, { kind: 'news' }>
  onClose: () => void
}

export default memo(function NewsReaderSheet({
  overlay,
  onClose,
}: NewsReaderSheetProps) {
  const { t } = useTranslation()
  const { articles, hasMore, isPending, isLoadingMore, loadMore } =
    useMobileNewsFeed()

  const feedRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(overlay.index)
  // Pictures are links to publishers, and some are gone by the time we ask.
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set())
  const onBroken = useCallback(
    (url: string) => setBroken((known) => new Set(known).add(url)),
    [],
  )

  // The feed polls, so stories land at its head while this is open, and every
  // one of them would shift `overlay.index` by a slide. The reader holds the
  // feed it opened with and takes only what paging appends. See
  // `anchorNewsFeed`.
  const anchored = useNewsFeedAnchor(articles)

  const trimmed = query.trim()
  const searching = trimmed.length > 0
  const visible = useMemo(
    () => filterNewsArticles(anchored, trimmed),
    [anchored, trimmed],
  )

  // Keyboard paging only — a swipe is the browser's own scroll and never
  // comes through here. Someone who asked for less movement gets the jump cut
  // rather than a slower version of the same travel.
  const scrollToIndex = useCallback((index: number) => {
    const el = feedRef.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    el.scrollTo({
      top: Math.max(0, index) * el.clientHeight,
      behavior: reduced.matches ? 'auto' : 'smooth',
    })
  }, [])

  // Open ON the tapped story rather than flying to it. base-ui taught this
  // lesson in the dialog version and it survives the port: the element may
  // exist before it has a height, so alignment hangs off the callback ref and
  // falls back to a ResizeObserver for the frame where `clientHeight` is 0.
  const alignedRef = useRef(false)
  const initialIndex = overlay.index
  const setFeedRef = useCallback(
    (el: HTMLDivElement | null) => {
      feedRef.current = el
      if (!el || alignedRef.current) return
      if (initialIndex <= 0) {
        alignedRef.current = true
        return
      }
      if (el.clientHeight > 0) {
        el.scrollTop = initialIndex * el.clientHeight
        alignedRef.current = true
        return
      }
      const observer = new ResizeObserver(() => {
        if (el.clientHeight === 0) return
        el.scrollTop = initialIndex * el.clientHeight
        alignedRef.current = true
        observer.disconnect()
      })
      observer.observe(el)
    },
    [initialIndex],
  )

  const handleScroll = useCallback(() => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const el = feedRef.current
      if (!el || el.clientHeight === 0) return
      const index = slideIndexFromScroll(el.scrollTop, el.clientHeight)
      setActiveIndex((prev) => (prev === index ? prev : index))
    })
  }, [])
  useEffect(() => () => cancelAnimationFrame(rafRef.current), [])

  // A new search restarts the feed at its first match.
  const prevQueryRef = useRef(trimmed)
  useEffect(() => {
    if (prevQueryRef.current === trimmed) return
    prevQueryRef.current = trimmed
    feedRef.current?.scrollTo({ top: 0 })
    setActiveIndex(0)
  }, [trimmed])

  // Older news arrives before the reader runs out of stories to show.
  useEffect(() => {
    if (
      !shouldLoadOlder({
        activeIndex,
        loaded: visible.length,
        hasMore,
        isLoadingMore,
        searching,
      })
    )
      return
    loadMore()
  }, [activeIndex, visible.length, hasMore, isLoadingMore, searching, loadMore])

  // Arrow-key paging, for the narrow desktop window that also lands on this
  // shell. It listens on the window because the feed is a scroller, not a
  // focused control — and it stands down inside the search field, where an
  // arrow key means the caret.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      if ((event.target as HTMLElement | null)?.tagName === 'INPUT') return
      event.preventDefault()
      const el = feedRef.current
      if (!el || el.clientHeight === 0) return
      scrollToIndex(
        slideIndexFromScroll(el.scrollTop, el.clientHeight) +
          (event.key === 'ArrowDown' ? 1 : -1),
      )
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [scrollToIndex])

  const closeSearch = useCallback(() => {
    setQuery('')
    setSearchOpen(false)
  }, [])

  const rootRef = useRef<HTMLDivElement>(null)
  const requestDismiss = useOverlayMotion(rootRef, onClose)

  // Escape closes. The phone has the X; this is the narrow desktop window that
  // also lands on this shell, where the key is the reflex.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestDismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [requestDismiss])

  const next = useCallback(
    () => scrollToIndex(activeIndex + 1),
    [activeIndex, scrollToIndex],
  )

  const story = visible.at(activeIndex)
  // Over a picture the controls need a ground of their own; over a colour a
  // shade of it is enough; past the last story they are the page's.
  const chip = !story
    ? 'bg-well text-foreground'
    : story.bannerImage && !broken.has(story.url)
      ? 'bg-ink text-cream'
      : 'bg-ink/12 text-ink'

  return (
    <div
      aria-label={t('news.reader.title')}
      className="pl-overlay fixed inset-x-0 top-0 z-[60] overflow-hidden bg-background"
      ref={rootRef}
      role="dialog"
      style={{ bottom: 'var(--pl-tabbar-total)' }}
    >
      <div
        className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain"
        data-news-feed
        onScroll={handleScroll}
        ref={setFeedRef}
      >
        {visible.map((article, index) => (
          <ReaderStory
            article={article}
            current={index === activeIndex}
            eager={Math.abs(index - activeIndex) <= 2}
            ground={GROUNDS[index % GROUNDS.length]}
            key={article.url}
            onBroken={onBroken}
            onNext={next}
            picture={article.bannerImage !== null && !broken.has(article.url)}
          />
        ))}

        {visible.length === 0 && searching ? (
          <StatusSlide
            action={t('news.reader.clearSearch')}
            onAction={closeSearch}
            title={t('news.reader.noMatches')}
          />
        ) : visible.length === 0 && isPending ? (
          <StatusSlide busy title={t('common.loading')} />
        ) : hasMore ? (
          searching ? (
            // Titleless on purpose: the feed is neither exhausted nor loading,
            // it is simply out of MATCHES in what has been fetched, and the
            // one honest thing to say about that is the button.
            <StatusSlide
              action={t('news.reader.loadOlder')}
              busy={isLoadingMore}
              onAction={loadMore}
            />
          ) : (
            <StatusSlide busy title={t('news.reader.loadingMore')} />
          )
        ) : (
          <StatusSlide title={t('news.reader.caughtUp')} />
        )}
      </div>

      {/* The controls float over the story, so the picture runs underneath. */}
      <header
        className="absolute inset-x-0 top-0 flex items-center gap-2 px-3"
        style={{ paddingTop: 'max(var(--pl-safe-top), 12px)' }}
      >
        {searchOpen ? (
          <div
            className={cn(
              'flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] pl-3.5',
              story ? 'bg-ink text-cream' : 'bg-well text-foreground',
            )}
          >
            <Search className="size-5 shrink-0" />
            <input
              autoFocus
              aria-label={t('mobile.news.searchLabel')}
              autoComplete="off"
              autoCorrect="off"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-current placeholder:opacity-60"
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('news.reader.searchPlaceholder')}
              spellCheck={false}
              value={query}
            />
            <button
              aria-label={t('news.reader.clearSearch')}
              className="pl-press-soft grid size-11 shrink-0 place-items-center"
              onClick={closeSearch}
              type="button"
              {...PRESS}
            >
              <X className="size-[18px]" />
            </button>
          </div>
        ) : (
          <>
            <span
              className={cn(
                'mr-auto flex h-11 min-w-0 items-center rounded-[14px] px-[15px] text-[15px] font-semibold tabular-nums transition-colors duration-250',
                chip,
                visible.length === 0 && 'invisible',
              )}
              data-news-counter
            >
              <span className="truncate">
                {t(
                  'mobile.news.positionLabel',
                  feedPosition(activeIndex, visible.length, hasMore),
                )}
              </span>
            </span>
            <HeaderKey
              chip={chip}
              icon={Search}
              label={t('mobile.news.searchLabel')}
              onClick={() => setSearchOpen(true)}
            />
          </>
        )}
        <HeaderKey
          chip={searchOpen && story ? 'bg-ink text-cream' : chip}
          icon={X}
          label={t('mobile.news.close')}
          onClick={requestDismiss}
        />
      </header>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0"
        data-overlay-wash
      />
    </div>
  )
})

function HeaderKey({
  chip,
  icon: Icon,
  label,
  onClick,
}: {
  chip: string
  icon: typeof X
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-label={label}
      className={cn(
        'pl-press-soft grid size-11 shrink-0 place-items-center rounded-[14px] transition-colors duration-250',
        chip,
      )}
      onClick={onClick}
      type="button"
      {...PRESS}
    >
      <Icon className="size-5" />
    </button>
  )
}

/**
 * One story, one screen.
 *
 * The foot (how it reads, the way out) lands in the same place every time, so
 * only the summary gives way: a long one is clipped under a fade. The source
 * is one tap away and it has the rest of the words.
 */
const ReaderStory = memo(function ReaderStory({
  article,
  picture,
  ground,
  eager,
  current,
  onBroken,
  onNext,
}: {
  article: NewsArticle
  picture: boolean
  ground: string
  eager: boolean
  /** On screen now: its reading slides out from the middle. */
  current: boolean
  onBroken: (url: string) => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const lead = topNewsTicker(article)
  const tone = sentimentDirection(article.overallSentimentLabel)
  const score = Math.max(-1, Math.min(1, article.overallSentimentScore))
  const tickers = [...article.tickerSentiment]
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, MAX_TICKERS)
  const about = [
    ...(article.authors.length > 0
      ? [t('news.reader.by', { authors: article.authors.join(', ') })]
      : []),
    ...article.topics.map(({ topic }) => formatTopicLabel(topic)),
  ].join(', ')
  // Some publishers send the headline again as the summary.
  const summary =
    article.summary.trim() === article.title.trim() ? '' : article.summary
  // The address only when it says more than the name.
  const where = [
    article.source,
    ...(article.sourceDomain && article.sourceDomain !== article.source
      ? [article.sourceDomain]
      : []),
    formatRelativeTime(article.timePublished),
  ].join(', ')
  const size = fitTitle(article.title, {
    size: picture ? 43 : 66,
    width: window.innerWidth - 40,
    height:
      window.innerHeight *
      (picture ? (summary ? 0.15 : 0.2) : summary ? 0.27 : 0.42),
    leading: 0.94,
  })

  return (
    <article
      className={cn(
        'pl-story relative flex h-full snap-start snap-always flex-col overflow-hidden text-ink',
        ground,
      )}
      data-current={current || undefined}
    >
      {picture ? (
        <div className="pl-story-picture relative shrink-0 overflow-hidden">
          <div className="pl-story-drift absolute inset-x-0 -inset-y-6">
            <StoryImage
              article={article}
              className="pl-story-zoom size-full object-cover"
              loading={eager ? undefined : 'lazy'}
              onGone={() => onBroken(article.url)}
              size="large"
            />
          </div>
        </div>
      ) : (
        <div
          aria-hidden
          className="shrink-0"
          style={{ height: 'calc(max(var(--pl-safe-top), 12px) + 62px)' }}
        />
      )}

      <div
        className={cn(
          'relative flex min-h-0 flex-1 flex-col px-5 pb-4',
          ground,
          picture && '-mt-8 rounded-t-[32px] pt-5',
        )}
      >
        <p className="flex shrink-0 items-center gap-2.5 text-[14.5px] font-medium">
          {lead ? (
            <span className="shrink-0 rounded-[9px] bg-ink px-2.5 py-1.5 font-display text-[15px] leading-none font-semibold tracking-[-0.02em] text-cream">
              {lead.base}
            </span>
          ) : null}
          <span className="min-w-0 truncate">{where}</span>
        </p>
        <h2
          className="mt-4 -ml-0.5 shrink-0 font-display font-bold tracking-[-0.06em] text-balance break-words"
          style={{ fontSize: size, lineHeight: 0.94 }}
        >
          {article.title}
        </h2>
        <div className="mt-3.5 min-h-0 flex-1 overflow-hidden">
          {summary ? (
            <p className="h-full overflow-hidden pb-5 text-[15.5px] leading-[1.45] text-pretty [mask-image:linear-gradient(to_bottom,#000_calc(100%-28px),transparent)]">
              {summary}
            </p>
          ) : null}
        </div>
        {about ? (
          <p className="pl-story-about mt-2 shrink-0 text-[13px] leading-snug">
            {about}
          </p>
        ) : null}
        {tickers.length > 0 ? (
          <ul
            aria-label={t('news.tickerSentiment')}
            className="mt-2.5 flex h-8 shrink-0 flex-wrap gap-1.5 overflow-hidden"
          >
            {tickers.map((entry) => (
              <li
                className="flex h-8 items-center gap-1.5 rounded-[10px] bg-ink/12 px-2.5 text-[13px]"
                key={entry.ticker}
              >
                <b className="font-semibold">{newsTickerBase(entry.ticker)}</b>
                {sentimentWord(sentimentDirection(entry.sentimentLabel))}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-3.5 shrink-0">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-display text-[24px] leading-none font-semibold tracking-[-0.04em]">
              {sentimentWord(tone)}
            </span>
            <span className="font-mono text-sm tabular-nums">
              {formatSentimentScore(article.overallSentimentScore)}
            </span>
          </p>
          <div className="relative mt-3 h-3 rounded-[6px] bg-ink/16">
            <i
              aria-hidden
              className="pl-story-knob absolute -top-1 -ml-2.5 size-5 rounded-full bg-ink"
              style={{ left: `${((score + 1) / 2) * 100}%` }}
            />
          </div>
          <p
            aria-hidden
            className="mt-2 flex justify-between text-[13.5px] font-semibold"
          >
            <span>{t('news.sentiment.bearish')}</span>
            <span>{t('news.sentiment.bullish')}</span>
          </p>
        </div>

        <div className="mt-3 flex shrink-0 items-center gap-3">
          <a
            className="pl-press inline-flex h-12 shrink-0 items-center gap-2 rounded-[14px] bg-ink pr-3.5 pl-4 text-[16px] font-semibold text-cream"
            href={article.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            {t('news.visitArticle')}
            <ArrowUpRight className="size-5" />
          </a>
          <button
            className="pl-press-text ml-auto flex h-12 min-w-0 items-center gap-2 text-left text-[13.5px] leading-[1.15] font-semibold text-balance"
            onClick={onNext}
            type="button"
            {...PRESS}
          >
            <ArrowUp className="size-[18px] shrink-0" strokeWidth={2.25} />
            {t('mobile.news.swipeHint')}
          </button>
        </div>
      </div>
    </article>
  )
})

/**
 * The slide past the last story: loading, caught up, or nothing matched. It is
 * a snap target like any other, so the feed still comes to rest on it instead
 * of leaving the last story half off screen.
 */
function StatusSlide({
  title,
  action,
  busy = false,
  onAction,
}: {
  title?: string
  action?: string
  busy?: boolean
  onAction?: () => void
}) {
  return (
    <div className="flex h-full snap-start snap-always flex-col justify-center gap-6 px-5">
      {title ? (
        <p
          className="font-display leading-[0.95] font-bold tracking-[-0.055em] text-balance"
          style={{
            fontSize: fitTitle(title, {
              size: 58,
              width: window.innerWidth - 40,
              height: 240,
              leading: 0.95,
            }),
          }}
        >
          {title}
        </p>
      ) : null}
      {busy ? (
        <Loader2 className="size-7 animate-spin text-quiet" />
      ) : action && onAction ? (
        <BigButton onClick={onAction} tone="solid">
          {action}
        </BigButton>
      ) : null}
    </div>
  )
}
