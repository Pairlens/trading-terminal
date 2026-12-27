// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The wire, scoped to what the reader owns.
 *
 * This is the column that explains the movers table beside it, so it is built
 * for scanning: which asset, how the story reads for it and how that asset
 * moved today, all before the headline. A headline is worth stopping on when
 * the asset it names has already moved, and that pairing is the one thing a
 * generic feed cannot tell you.
 *
 * Section-aware, exactly like the movers table: on the equities board the
 * chips are Earnings/Macro/All and the % join comes from the broker's bulk
 * snapshot; everywhere else they are Your assets/Macro/All and the join comes
 * from the top-coins snapshot the board already holds. Both variants share one
 * feed component, because the difference between them is three parameters and
 * a lookup, not a second pane.
 *
 * Each board asks for its own wire. The provider's default feed is US equities
 * almost end to end, so the crypto board anchors its request to two crypto
 * symbols and the equities board takes the feed as it comes; the chips inside
 * a board then narrow that one page client-side, so switching them costs no
 * request. The percentages ride maps the board already fetched for the
 * scanner. The feed refreshes itself every two minutes while the window is
 * focused, so stories arrive on their own.
 */
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import type { NewsArticle } from '@pairlens/shared/instrument-types'

import type { NewsTickerRef } from '@/components/news/news-shared'
import type { NewsScope } from '@/components/news/news-wire'
import { NewsReaderDialog } from '@/components/news/news-reader'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  ArticleRow,
  ArticleRowSkeleton,
  NewsFeedEnd,
  NewsFeedStatus,
  NewsRefreshError,
  countWatchedMentions,
  flattenNewsPages,
  formatRelativeTime,
  isCryptoNewsTicker,
  isEquityNewsTicker,
  newsFeedView,
  newsRowTag,
  newsTickerBase,
  useNewsFeedAutofill,
  useNewsFeedResume,
} from '@/components/news/news-shared'
import {
  NEWS_SCOPE_KEY,
  newsWireParams,
  useNewsWire,
} from '@/components/news/news-wire'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { useBoardClass } from '@/lib/discovery-section-context'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { useWatchlistsStore } from '@/stores/watchlists-store'

type ScopeChip = { id: NewsScope; label: string }

export function NewsPane() {
  return useBoardClass() === 'stocks' ? <EquityNews /> : <CryptoNews />
}

// ── Crypto (the spot board) ─────────────────────────────────────────

function CryptoNews() {
  const { t } = useTranslation()
  const [scope, setScope] = usePersistedState<NewsScope>(
    NEWS_SCOPE_KEY.crypto,
    'assets',
  )
  const allSymbolsSet = useWatchlistsStore((s) => s.allSymbolsSet)
  const coins = useTopCoinsSnapshot()

  // Watchlist entries are display ids ('BTC-USDT'); the feed indexes by base.
  const watched = useMemo(() => baseSymbols(allSymbolsSet), [allSymbolsSet])

  // Only symbols the provider namespaced as crypto get a crypto percentage.
  // Tickers collide across asset classes (CFG is Citizens Financial Group on
  // the wire and Centrifuge in the snapshot), and a bank's earnings headline
  // wearing a token's move is worse than a headline with no move at all.
  const changeFor = useCallback(
    (ticker: NewsTickerRef) =>
      isCryptoNewsTicker(ticker.raw)
        ? (coins.get(ticker.base)?.percentChange24h ?? null)
        : null,
    [coins],
  )

  const chips = useMemo<Array<ScopeChip>>(
    () => [
      { id: 'assets', label: t('news.scope.assets') },
      { id: 'macro', label: t('news.scope.macro') },
      { id: 'all', label: t('news.scope.all') },
    ],
    [t],
  )

  const watchedSet = useMemo(() => new Set(watched), [watched])

  // `all` needs no client-side scope: the request itself is a crypto request
  // (see NEWS_TICKERS_CRYPTO), so the page that comes back is already the
  // crypto wire. `assets` narrows that page to what the reader stars, and it
  // checks the NAMESPACE as well as the base because tickers collide across
  // asset classes: matching bare `ADA` is how a bank's earnings headline used
  // to land on a board about Cardano. Macro is deliberately unheld: a CPI
  // print is not about any one token, and scoping it to a watchlist is how you
  // get an empty tab.
  const scopeTo = useMemo(() => {
    if (scope !== 'assets') return null
    return (raw: string) =>
      isCryptoNewsTicker(raw) && watchedSet.has(newsTickerBase(raw))
  }, [scope, watchedSet])

  return (
    <NewsFeed
      chips={chips}
      scope={scope}
      onScopeChange={setScope}
      scopeTo={scopeTo}
      board="crypto"
      // "Your assets" with an empty watchlist would silently widen to the whole
      // wire, which looks like the filter is broken. Say so instead.
      scopedEmptyBody={
        scope === 'assets' && watched.length === 0
          ? t('news.noWatchedAssets')
          : null
      }
      // Two different silences: the watchlist scope found nothing, or crypto
      // itself is quiet on a wire that is mostly listed companies.
      filteredEmptyBody={t(
        scope === 'all' ? 'news.noCryptoNews' : 'news.noAssetNews',
      )}
      changeFor={changeFor}
      watched={watched}
    />
  )
}

// ── Equities (the stocks board) ─────────────────────────────────────

function EquityNews() {
  const { t } = useTranslation()
  const [scope, setScope] = usePersistedState<NewsScope>(
    NEWS_SCOPE_KEY.stocks,
    'assets',
  )
  const allSymbolsSet = useWatchlistsStore((s) => s.allSymbolsSet)
  const quotes = useBulkTickerQuotes()

  // The tradeable stock universe, read through the plugin system rather than
  // imported from the catalog module: this is the same discovery query the
  // scanner on this board already runs, so it costs nothing here, and a
  // deployment that ships a different equities catalog gets its own universe
  // instead of the one that happened to be compiled in.
  const { items } = useMarketInstruments({ assetClass: 'stocks' })
  const universe = useMemo(
    () => new Set(items.map((instrument) => instrument.symbol.toUpperCase())),
    [items],
  )

  const watched = useMemo(() => baseSymbols(allSymbolsSet), [allSymbolsSet])

  // The mirror of the crypto board's rule: a bare symbol is how the provider
  // spells a listed company, and a namespaced one (CRYPTO:, FOREX:) is not
  // something the broker's snapshot can price.
  const changeFor = useCallback(
    (ticker: NewsTickerRef) =>
      isEquityNewsTicker(ticker.raw)
        ? (quotes.get(ticker.base)?.change24h ?? null)
        : null,
    [quotes],
  )

  const chips = useMemo<Array<ScopeChip>>(
    () => [
      { id: 'assets', label: t('news.scope.earnings') },
      { id: 'macro', label: t('news.scope.macro') },
      { id: 'all', label: t('news.scope.all') },
    ],
    [t],
  )

  const scopeTo = useMemo(() => {
    if (scope === 'macro') return null
    return (raw: string) =>
      isEquityNewsTicker(raw) && universe.has(newsTickerBase(raw))
  }, [scope, universe])

  return (
    <NewsFeed
      chips={chips}
      scope={scope}
      onScopeChange={setScope}
      // Every scope but Macro is about listed companies, so it is held to the
      // stock universe. Macro is deliberately unheld: a CPI print is not
      // "about" any one ticker, and scoping it to fifty of them is how you get
      // a macro tab that returns nothing.
      scopeTo={scopeTo}
      board="stocks"
      filteredEmptyBody={t('news.noStockNews')}
      changeFor={changeFor}
      watched={watched}
    />
  )
}

// ── The feed both variants render ───────────────────────────────────

function NewsFeed({
  chips,
  scope,
  onScopeChange,
  scopeTo,
  board,
  scopedEmptyBody = null,
  filteredEmptyBody = null,
  changeFor,
  watched,
}: {
  chips: Array<ScopeChip>
  scope: NewsScope
  onScopeChange: (scope: NewsScope) => void
  /**
   * Which feed symbols this scope is about, applied CLIENT-side. Null means the
   * whole wire. It takes the RAW symbol rather than a set of bases because a
   * board has to hold the wire to its own asset class, and only the namespace
   * says which class a symbol belongs to: `CRYPTO:CFG` and `CFG` are Centrifuge
   * and Citizens Financial Group, and a set of bases cannot tell them apart.
   */
  scopeTo: ((rawTicker: string) => boolean) | null
  /**
   * Whose wire to ask for, which is a different lever from `scopeTo`: this one
   * decides which wire arrives, that one narrows the wire once it is here.
   */
  board: 'crypto' | 'stocks'
  /** Why this scope has nothing to ask for, when that is the reason it is empty. */
  scopedEmptyBody?: string | null
  /** Why the filter, rather than the wire, is the reason there are no rows. */
  filteredEmptyBody?: string | null
  changeFor: (ticker: NewsTickerRef) => number | null | undefined
  watched: Array<string>
}) {
  const { t } = useTranslation()
  const [readerIndex, setReaderIndex] = useState<number | null>(null)

  const watchedSet = useMemo(() => new Set(watched), [watched])

  const {
    data,
    isPending,
    fetchStatus,
    isFetching,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useNewsWire(newsWireParams(board, scope))

  // A cancelled fetch reverts to pending+idle with nothing scheduled; kick it
  // so the loading skeletons below always resolve into an answer.
  useNewsFeedResume({ isPending, fetchStatus, refetch })

  const pages = data?.pages
  const feed = useMemo(() => flattenNewsPages(pages ?? []), [pages])
  const articles = useMemo(
    () =>
      scopeTo === null
        ? feed
        : feed.filter((article) =>
            article.tickerSentiment.some((entry) => scopeTo(entry.ticker)),
          ),
    [feed, scopeTo],
  )
  const fetchedAt = pages?.[0]?.fetchedAt ?? null
  const view = newsFeedView({ isPending, error, articleCount: articles.length })

  // The scope above filters client-side, so one page of the wire can leave
  // four rows in a column with room for twenty. Fill it from the wire rather
  // than from whatever the reader happens to open.
  useNewsFeedAutofill({
    hasNextPage,
    isFetching,
    pageCount: pages?.length ?? 0,
    rowCount: articles.length,
    fetchNextPage,
  })

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Not a "Live" dot. The feed polls every two minutes, and a green pulse
          over a number that is ninety seconds old is a lie a trader will
          eventually act on. The timestamp says what it means, and it rides the
          pane's own header row rather than costing the wire a strip of its
          own. The failure marker stays down here beside the refresh, because
          the header slot is not drawn at all on a tabbed pane. */}
      {fetchedAt && (
        <PaneHeaderMetric>
          {t('common.updated', { time: formatRelativeTime(fetchedAt) })}
        </PaneHeaderMetric>
      )}

      <div className="flex shrink-0 items-center gap-0.5 pt-1 pb-1">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={scope === chip.id}
            onClick={() => onScopeChange(chip.id)}
            className={cn(PICK, scope === chip.id && PICK_ON)}
          >
            {chip.label}
          </button>
        ))}
        <span className="flex-1" />
        <NewsRefreshError error={error} />
        <Button
          variant="ghost"
          size="icon"
          className="-mr-1 size-7 shrink-0"
          aria-label={t('news.refresh')}
          onClick={() => refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={cn('size-3.5', isFetching && 'animate-spin')} />
        </Button>
      </div>

      {view === 'loading' ? (
        // Covers every pending shape, not just an active fetch: a retry that
        // paused while the tab was hidden is still loading, not an empty feed.
        <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start gap-x-6 overflow-hidden @lg/pane:grid-cols-2 @4xl/pane:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <ArticleRowSkeleton key={i} big={i === 0} />
          ))}
        </div>
      ) : view !== 'articles' ? (
        // Three different "nothing here", and they are not the same problem:
        // the scope has nothing to ask for, the scope filtered the wire down
        // to nothing, or the wire itself is quiet.
        <NewsFeedStatus
          error={error}
          emptyBody={
            scopedEmptyBody ??
            (feed.length > 0 ? filteredEmptyBody : null) ??
            t('news.adjustScope')
          }
        />
      ) : (
        <div className="-mx-2 grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start gap-x-6 overflow-y-auto px-2 @lg/pane:grid-cols-2 @4xl/pane:grid-cols-3">
          {articles.map((article: NewsArticle, i: number) => (
            <ArticleRow
              key={article.url}
              article={article}
              big={i === 0}
              tag={newsRowTag(article, changeFor)}
              mentions={countWatchedMentions(article, watchedSet)}
              onClick={() => setReaderIndex(i)}
            />
          ))}
          <NewsFeedEnd
            className="col-span-full"
            hasMore={hasNextPage}
            isLoadingMore={isFetchingNextPage}
            onLoadMore={() => void fetchNextPage()}
          />
        </div>
      )}

      {readerIndex !== null && (
        <NewsReaderDialog
          articles={articles}
          initialIndex={readerIndex}
          onClose={() => setReaderIndex(null)}
          onEndReached={fetchNextPage}
          hasMore={hasNextPage}
          isLoadingMore={isFetchingNextPage}
        />
      )}
    </div>
  )
}

/** 'BTC-USDT' → 'BTC'; a bare equity ticker passes through unchanged. */
function baseSymbols(symbols: ReadonlySet<string>): Array<string> {
  const out = new Set<string>()
  for (const symbol of symbols) {
    const base = symbol.split('-')[0]?.toUpperCase()
    if (base) out.add(base)
  }
  return [...out]
}
