// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Discover: a tile per kind of market, two numbers about today, the featured
 * pairs, the open events and the news.
 *
 * None of it is a pane: the discovery panes want a `@container/pane` ancestor
 * and draw at desk widths. What is shared is the layer under them, the
 * featured pool of the Markets pane included, symbol for symbol, so the phone
 * is a second layout over the same data and not a second data path.
 *
 * The events can vanish: that section gates itself on an active plugin serving
 * `market-data:events` and draws nothing, heading included, without one.
 */
import { memo, useCallback, useMemo } from 'react'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { BlockHead, IconButton } from '../primitives/phone-kit'
import { MARKET_ROW_HEIGHT, MarketRow } from '../primitives/market-row'
import { PRESS } from '../primitives/press'
import { openFrom } from '../lib/open-from'
import { ClassTiles } from './class-tiles'
import { FearGreedCard, PnlCard } from './figure-cards'
import { useMobileNewsFeed } from './use-mobile-news-feed'
import { orderFeatured } from './featured-order'
import { PredictionMarketsSection } from './prediction-markets-section'
import type { MouseEvent } from 'react'
import type { NewsArticle } from '@pairlens/shared/instrument-types'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { SentimentDirection } from '@/components/news/news-shared'
import { fitTitle } from '@/lib/fit-title'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { instrumentToPairEntry } from '@/components/pair-picker/pair-picker-data'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { quoteForPair } from '@/components/discovery/pair-quote'
import {
  formatRelativeTime,
  sentimentDirection,
  sentimentWord,
  useUnavailableBody,
} from '@/components/news/news-shared'

/** Five rows here; the rest lives behind "All pairs". */
const FEATURED_COUNT = 5
/** Enough to scroll through twice without drawing a 50-row feed. */
const NEWS_ROW_COUNT = 12

export default memo(function MobileDiscoverPanel() {
  const { t } = useTranslation()
  const { pushOverlay } = useMobileActions()

  const topCoins = useTopCoinsSnapshot()
  const quotes = useBulkTickerQuotes()
  const resolveMarket = usePreferredMarketResolver()
  const news = useMobileNewsFeed()

  // The unfiltered catalog page: the same request the Markets pane makes, so
  // "All pairs" after this is a cache read.
  const { items } = useMarketInstruments()

  // The Markets pane's featured pool, in its own order, except that anything
  // this build can actually price comes first (see `orderFeatured`).
  const featured = useMemo(
    () =>
      orderFeatured(
        items.map(instrumentToPairEntry).filter((pair) => pair.featured),
        (pair) => quoteForPair(pair, quotes, topCoins) !== undefined,
        FEATURED_COUNT,
      ),
    [items, quotes, topCoins],
  )

  const openAllMarkets = useCallback(
    () => pushOverlay({ kind: 'markets' }),
    [pushOverlay],
  )
  const openArticle = useCallback(
    (index: number) => pushOverlay({ kind: 'news', index }),
    [pushOverlay],
  )
  const title = t('mobile.panels.discoverTitle')

  return (
    <div className="px-4 pt-5 pb-5">
      <header className="mb-4 flex items-center gap-3">
        <h1
          className="-ml-[3px] min-w-0 flex-1 font-display leading-none font-bold tracking-[-0.055em]"
          data-move="title"
          style={{
            fontSize: fitTitle(title, {
              size: 56,
              width: Math.min(window.innerWidth, 480) - 90,
              height: 56,
              leading: 1,
            }),
          }}
        >
          {title}
        </h1>
        <IconButton
          className="bg-card"
          icon={Search}
          label={t('mobile.panels.searchAnyPair')}
          onClick={(event) => {
            openFrom(event.currentTarget)
            pushOverlay({ kind: 'pairPicker' })
          }}
        />
      </header>

      <ClassTiles />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <PnlCard />
        <FearGreedCard />
      </div>

      <section className="pt-6">
        <BlockHead
          more={t('mobile.panels.allMarkets')}
          onMore={openAllMarkets}
          title={t('mobile.discover.featured')}
        />
        <div
          className="mt-1.5"
          style={{
            minHeight: featured.length === 0 ? MARKET_ROW_HEIGHT * 3 : 0,
          }}
        >
          {featured.map((pair) => (
            <FeaturedRow
              key={pair.symbol}
              market={resolveMarket(pair.assetClass)}
              pair={pair}
              quote={quoteForPair(pair, quotes, topCoins)}
            />
          ))}
        </div>
      </section>

      <PredictionMarketsSection />

      <section className="pt-6">
        <BlockHead title={t('news.title')} />
        {news.articles.length > 0 ? (
          <div className="mt-1.5 divide-y divide-(--pane-rule)">
            {news.articles.slice(0, NEWS_ROW_COUNT).map((article, index) => (
              <NewsRow
                article={article}
                index={index}
                key={article.url}
                onOpen={openArticle}
              />
            ))}
          </div>
        ) : news.isPending ? (
          <div aria-hidden className="mt-3 flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <div className="h-[72px] rounded-board bg-card" key={i} />
            ))}
          </div>
        ) : (
          <NewsNote error={news.error} />
        )}
      </section>
    </div>
  )
})

/** Opening one leaves Discover: the point of the tap is the chart. */
const FeaturedRow = memo(function FeaturedRow({
  pair,
  market,
  quote,
}: {
  pair: PairEntry
  market: string
  quote: ReturnType<typeof quoteForPair>
}) {
  const { focusedPair, focusedVenue } = useMobileFocus()
  const { setFocusedPair, setFocusedVenue, dismissPanel } = useMobileActions()
  const { cls } = entryToInstrumentRef(pair)

  const handlePress = useCallback(() => {
    if (market !== focusedVenue) setFocusedVenue(market)
    // The class travels with the pair: `setFocusedPair` keeps the previous
    // class when none is given, so a spot pick made while a prediction was on
    // the chart minted /prediction/okx/ETH-USDT.
    setFocusedPair(pair.symbol, cls)
    dismissPanel()
  }, [
    market,
    focusedVenue,
    setFocusedVenue,
    setFocusedPair,
    pair,
    cls,
    dismissPanel,
  ])

  return (
    <MarketRow
      cls={cls}
      coin={
        <PairAvatar
          assetClass={pair.assetClass}
          base={pair.base}
          className="size-[38px]"
          market={market}
          size="md"
        />
      }
      market={market}
      on={pair.symbol === focusedPair && market === focusedVenue}
      onPress={handlePress}
      pair={pair.symbol}
      quote={quote}
      title={pair.symbol}
      where={pair.name}
    />
  )
})

/** Under the page's own heading a line is enough, whichever it is. */
function NewsNote({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const reason = useUnavailableBody(error)
  return (
    <p
      className="mt-2 text-[15px] leading-normal text-pretty text-quiet"
      role="status"
    >
      {reason ?? t('news.noneFound')}
    </p>
  )
}

const MOOD_BAR: Record<SentimentDirection, string> = {
  bullish: 'bg-up-fill',
  bearish: 'bg-down-fill',
  neutral: 'bg-field-gold',
}

const NewsRow = memo(function NewsRow({
  article,
  index,
  onOpen,
}: {
  article: NewsArticle
  index: number
  onOpen: (index: number) => void
}) {
  const mood = sentimentDirection(article.overallSentimentLabel)
  const open = (event: MouseEvent<HTMLElement>) => {
    openFrom(event.currentTarget)
    onOpen(index)
  }
  return (
    <button
      className="pl-press-row flex w-full items-stretch gap-3.5 py-[13px] text-left"
      onClick={open}
      type="button"
      {...PRESS}
    >
      <span
        aria-hidden
        className={cn('w-[9px] shrink-0 rounded-[5px]', MOOD_BAR[mood])}
      />
      <span className="min-w-0">
        <span className="block font-display text-lg leading-[1.12] font-semibold tracking-[-0.035em] text-pretty">
          {article.title}
        </span>
        <span className="mt-[5px] block text-[13px] text-quiet">
          {article.source}, {formatRelativeTime(article.timePublished)}
          <span className="sr-only">, {sentimentWord(mood)}</span>
        </span>
      </span>
    </button>
  )
})
