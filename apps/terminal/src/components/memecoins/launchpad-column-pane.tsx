// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The four columns of the memecoin board: New, Graduating, Graduated,
 * Legendary.
 *
 * One implementation, four configurations, because the columns differ in what
 * they RANK by and what the third number means, not in what a row is. Keeping
 * them as one component is what guarantees a token reads identically as it
 * moves left to right across the board over an hour, which is the whole
 * literacy the layout is teaching.
 *
 * ## What each column shows in its variable slot
 *
 * - **New**: age, because on a fresh mint nothing else has happened yet.
 * - **Graduating**: curve progress, the only number that matters there, which
 *   is also how far the row has filled up.
 * - **Graduated**: time since migration, so the freshest are readable at a
 *   glance without reading the sort order.
 * - **Legendary**: 24h change, since these are established coins and their
 *   move is the news.
 *
 * ## Legendary rows are resolved, not guessed
 *
 * That column ranks COINS rather than contracts, so a row arrives as a coin id
 * and a market cap. The provider resolves it to a real contract through
 * CoinGecko's own mapping and picks the chain the token trades deepest on (see
 * `legendary-links.ts`), which is why these rows carry an EVM chain as often
 * as a Solana one.
 *
 * A row the provider could not resolve keeps `chain: 'coingecko'` and renders
 * without a link. That is the honest outcome, not a gap: DOGE has no contract
 * on any chain, and a coin whose every candidate measures zero liquidity is
 * one we would be guessing about.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Crown,
  GraduationCap,
  ListFilter,
  Rocket,
  Sparkles,
  Zap,
} from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import type { RefObject, UIEvent } from 'react'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import type {
  LaunchpadBoardPrefs,
  LaunchpadSort,
  LaunchpadSortKey,
  LaunchpadStagePrefs,
} from '@/lib/memecoins/board-prefs'
import { PICK_ICON } from '@/components/chrome/picks'
import {
  PaneTitleSlot,
  usePaneGrab,
  usePaneTabbed,
} from '@/components/layout/pane-header-slot'
import { CoinHover } from '@/components/memecoins/coin-preview/coin-hover'
import { LaunchpadFilterDialog } from '@/components/memecoins/launchpad-filter-dialog'
import { LaunchpadRow } from '@/components/memecoins/launchpad-row'
import { LegendaryTop } from '@/components/memecoins/legendary-top'
import { formatAge } from '@/components/memecoins/memecoin-pane-primitives'
import {
  GHOST_FADE_START,
  LaunchpadGhostRows,
  LegendaryTopGhost,
  MemecoinPacedNote,
  useGhostRowCount,
} from '@/components/memecoins/memecoin-skeletons'
import { QuickBuyAmountDialog } from '@/components/memecoins/quick-buy'
import { PaneEmpty, PaneErrorBanner } from '@/components/panes/pane-primitives'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useTrendBars } from '@/hooks/use-coin-trend'
import { useHeldRows } from '@/hooks/use-held-rows'
import { useLaunchpadColumn } from '@/hooks/use-launchpad'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useQuickBuy } from '@/hooks/use-quick-buy'
import { useSlowLoad } from '@/hooks/use-slow-load'
import { useTick } from '@/hooks/use-tick'
import { turnoverMultiples } from '@/lib/launchpad-turnover'
import {
  MEMECOIN_BOARD_PREFS_KEY,
  activeFilterCount,
  arrangeTokens,
  nextSort,
  quickBuySolOf,
} from '@/lib/memecoins/board-prefs'
import { coinKey } from '@/lib/memecoins/coin-key'
import { VENUE_BY_CHAIN } from '@/lib/memecoins/venue-by-chain'
import { registerDisplayToken } from '@/stores/token-directory-store'

/**
 * Below this many pixels of pane the figures go under the name instead of
 * beside it. Measured rather than a container query, because the rows and
 * their ghosts have to agree on the shape.
 */
const STACK_BELOW_PX = 270

/** How many of the largest coins stand on blocks of their own. */
const BLOCKS = 3

/** Stable identity for the three columns that never measure turnover. */
const EMPTY_TURNOVER: ReadonlyMap<string, number> = new Map()

/**
 * Stable identity for the default preferences.
 *
 * A fresh object literal here would be a new default on every render, and
 * `usePersistedState` would hand back a new object each time, re-running every
 * memo downstream of it once a second on the ticking columns.
 */
const EMPTY_PREFS: LaunchpadBoardPrefs = {}

/** The sort keys in the order the menu offers them. */
const SORT_KEYS: ReadonlyArray<LaunchpadSortKey> = [
  'token',
  'metric',
  'mcap',
  'flow',
]

type ColumnConfig = {
  icon: typeof Sparkles
  titleKey: string
  /** What this stage is, and the order it arrives in. */
  subtitleKey: string
  emptyTitleKey: string
  emptyBodyKey: string
  /** The name of the fact that differs per stage. */
  metricKey: string
}

const COLUMNS: Readonly<Record<LaunchpadStage, ColumnConfig>> = {
  new: {
    icon: Sparkles,
    titleKey: 'memecoins.new.title',
    subtitleKey: 'memecoins.new.subtitle',
    emptyTitleKey: 'memecoins.new.emptyTitle',
    emptyBodyKey: 'memecoins.new.emptyBody',
    metricKey: 'memecoins.columns.age',
  },
  graduating: {
    icon: Rocket,
    titleKey: 'memecoins.graduating.title',
    subtitleKey: 'memecoins.graduating.subtitle',
    emptyTitleKey: 'memecoins.graduating.emptyTitle',
    emptyBodyKey: 'memecoins.graduating.emptyBody',
    metricKey: 'memecoins.columns.curve',
  },
  graduated: {
    icon: GraduationCap,
    titleKey: 'memecoins.graduated.title',
    subtitleKey: 'memecoins.graduated.subtitle',
    emptyTitleKey: 'memecoins.graduated.emptyTitle',
    emptyBodyKey: 'memecoins.graduated.emptyBody',
    metricKey: 'memecoins.columns.since',
  },
  legendary: {
    icon: Crown,
    titleKey: 'memecoins.legendary.title',
    subtitleKey: 'memecoins.legendary.subtitle',
    emptyTitleKey: 'memecoins.legendary.emptyTitle',
    emptyBodyKey: 'memecoins.legendary.emptyBody',
    metricKey: 'memecoins.columns.change24h',
  },
}

function LaunchpadColumn({ stage }: { stage: LaunchpadStage }) {
  const { t } = useTranslation()
  const config = COLUMNS[stage]
  const { tokens, isLoading, revalidating, error, throttled, retrying } =
    useLaunchpadColumn(stage)
  // Only the two columns that show an elapsed time need a ticking clock.
  const now = useTick(stage === 'new' || stage === 'graduated')
  const slow = useSlowLoad(isLoading)

  // The ghosts fill whatever height this column happens to have. A fixed
  // count drew a block of them across the top of a full-height pane and
  // stopped, which reads as an answer rather than a wait.
  const scrollRef = useRef<HTMLDivElement>(null)
  const ghostRows = useGhostRowCount(scrollRef, isLoading)
  // Zero is "not laid out yet", and a column not yet laid out is drawn wide:
  // the two-line shape is the cheaper one to repaint into if it turns out
  // narrow.
  const paneWidth = useElementWidth(scrollRef)
  const stacked = paneWidth > 0 && paneWidth < STACK_BELOW_PX

  const [prefs, setPrefs] = usePersistedState<LaunchpadBoardPrefs>(
    MEMECOIN_BOARD_PREFS_KEY,
    EMPTY_PREFS,
  )
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [amountOpen, setAmountOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const stagePrefs = prefs[stage]
  const sort = stagePrefs?.sort ?? null
  const quickBuy = useQuickBuy()
  const quickBuySol = quickBuySolOf(stagePrefs)

  // The launchpads the FEED carries right now, offered as chips. An open set:
  // the value is whatever string the provider published, and a fixed list
  // would go stale the week a new curve launched.
  const launchpadOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const token of tokens) if (token.launchpad) seen.add(token.launchpad)
    return [...seen].sort()
  }, [tokens])

  const arranged = useMemo(
    () => arrangeTokens(tokens, stage, stagePrefs, Date.now()),
    // `now` is in the deps on purpose: an age filter has to be re-measured as
    // the clock moves, and on the two columns that tick it re-runs each
    // second. On the other two it is a constant and this is a no-op.

    [tokens, stage, stagePrefs, now],
  )
  // Nothing moves under a reader: the list waits until they leave it.
  const { arriving, rows, waiting } = useHeldRows(
    arranged,
    scrollRef,
    stagePrefs,
  )
  useTrendBars(scrollRef, rows, stage)

  // Only Legendary spends a cell on this: the other three columns rank tokens
  // minutes old, whose "usual" volume does not exist yet.
  //
  // Measured on the FILTERED rows, which is the honest baseline: a reader who
  // has cut the column to coins above a billion is asking what is unusual for
  // those, not for a market they have excluded.
  const turnover = useMemo(
    () => (stage === 'legendary' ? turnoverMultiples(rows) : EMPTY_TURNOVER),
    [stage, rows],
  )
  const turnoverOf = (token: LaunchpadToken) =>
    turnover.get(coinKey(token)) ?? null

  // Blocks sized by market cap mean something only in that order.
  const byMarketCap =
    sort === null || (sort.key === 'mcap' && sort.dir === 'desc')
  const blocks =
    stage === 'legendary' && byMarketCap && rows.length >= BLOCKS ? BLOCKS : 0

  const setStagePrefs = useCallback(
    (patch: LaunchpadStagePrefs) => {
      setPrefs((prev) => ({
        ...prev,
        [stage]: { ...prev[stage], ...patch },
      }))
    },
    [setPrefs, stage],
  )

  // Teach the token directory what each row is called, keyed by VENUE the way
  // the pool rows do it, because that is the key `pairEntryForRef` reads back.
  // Without it, clicking a row opens a board whose header, watchlist entry and
  // recents chip all show the raw 44-character mint. Display only: the pin
  // never decides which token an order buys.
  useEffect(() => {
    for (const token of rows) {
      const venue = VENUE_BY_CHAIN[token.chain]
      if (!venue) continue
      registerDisplayToken({
        chain: venue,
        address: token.address,
        symbol: token.symbol,
        name: token.name,
        ...(token.decimals !== null ? { decimals: token.decimals } : {}),
      })
    }
  }, [rows])

  const onScroll = (event: UIEvent<HTMLDivElement>) =>
    setScrolled(event.currentTarget.scrollTop > 2)

  const empty = !isLoading && rows.length === 0 && !error
  // Two different empty states, and telling them apart is the whole point:
  // "nothing is minting" is a fact about the market, and a reader who has
  // just set a floor of ten million dollars needs to be told it was their own
  // filter rather than a quiet hour.
  const filtered = tokens.length > 0

  // Beside the heading while there is room for both, on the line below it in a
  // narrow column and in a tab, whose heading is the tab itself.
  const tabbed = usePaneTabbed()
  const tools = (
    <ColumnTools
      filterCount={activeFilterCount(stagePrefs?.filters)}
      onAmount={() => setAmountOpen(true)}
      onFilter={() => setFiltersOpen(true)}
      quickBuySol={quickBuySol}
    />
  )

  return (
    <div
      className={cn(
        'flex h-full flex-col',
        stage === 'legendary' && 'legendary',
      )}
    >
      {!tabbed && <ColumnTitle stage={stage}>{!stacked && tools}</ColumnTitle>}
      <LaunchpadFilterDialog
        stage={stage}
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={stagePrefs?.filters}
        onApply={(filters) => setStagePrefs({ filters })}
        launchpadOptions={launchpadOptions}
      />
      <QuickBuyAmountDialog
        open={amountOpen}
        onOpenChange={setAmountOpen}
        value={quickBuySol}
        onChange={(sol) => setStagePrefs({ quickBuySol: sol })}
      />

      <SortLine
        onSort={(next) => setStagePrefs({ sort: next })}
        sort={sort}
        stage={stage}
        waiting={waiting}
      >
        {(tabbed || stacked) && tools}
      </SortLine>

      {empty ? (
        <PaneEmpty
          icon={filtered ? ListFilter : config.icon}
          title={
            filtered
              ? t('memecoins.filters.emptyTitle')
              : t(config.emptyTitleKey)
          }
          body={
            filtered
              ? t('memecoins.filters.emptyBody', { count: tokens.length })
              : t(config.emptyBodyKey)
          }
          action={
            filtered ? (
              <Button
                className="mt-3"
                size="sm"
                variant="outline"
                onClick={() => setStagePrefs({ filters: {} })}
              >
                {t('memecoins.filters.clear')}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {error && rows.length === 0 ? (
        <div className="pb-2">
          <PaneErrorBanner
            venue={t(config.titleKey)}
            // A throttle already words itself in the user's language; anything
            // else is plumbing detail and gets the pane's own sentence.
            message={throttled ? error : t('memecoins.unavailableBody')}
          />
        </div>
      ) : null}

      {/* While the ghosts are up the pane masks its own bottom and stops
          scrolling: the stack is sized to overflow slightly, and a scrollbar
          on a pane with nothing in it yet is furniture for a list that does
          not exist. The mask is what turns the end of the stack into a column
          running out of sight instead of a hard edge halfway down.

          The crown on the largest coin stands out above its block, so that
          column begins under its own heading, and hides there what has been
          scrolled past. */}
      <div
        ref={scrollRef}
        className={cn(
          'min-h-0 flex-1',
          empty && 'hidden',
          isLoading
            ? 'skeleton-fade overflow-hidden'
            : 'overflow-x-hidden overflow-y-auto',
          stage === 'legendary' && !isLoading && '-mt-6 pt-6',
          stage === 'legendary' &&
            scrolled &&
            '[mask-image:linear-gradient(transparent_24px,black_30px)]',
        )}
        onScroll={stage === 'legendary' ? onScroll : undefined}
        style={
          isLoading
            ? ({
                '--skeleton-fade-start': `${GHOST_FADE_START * 100}%`,
              } as React.CSSProperties)
            : undefined
        }
        aria-busy={isLoading || revalidating}
      >
        {isLoading ? (
          <SkeletonStatus
            label={t(retrying ? 'memecoins.retrying' : 'memecoins.loading')}
          />
        ) : null}

        {isLoading ? (
          <>
            {stage === 'legendary' && <LegendaryTopGhost />}
            <ul>
              <LaunchpadGhostRows
                stage={stage}
                rows={ghostRows}
                stacked={stacked}
              />
            </ul>
          </>
        ) : (
          <>
            {blocks > 0 && (
              <LegendaryTop
                quickBuy={quickBuy}
                quickBuySol={quickBuySol}
                tokens={rows.slice(0, blocks)}
                turnoverOf={turnoverOf}
              />
            )}
            <ul>
              {rows.slice(blocks).map((token) => (
                <LaunchpadRow
                  key={coinKey(token)}
                  arriving={arriving.has(coinKey(token))}
                  age={
                    stage === 'new'
                      ? formatAge(token.createdAt, now)
                      : stage === 'graduated'
                        ? formatAge(token.graduatedAt, now)
                        : null
                  }
                  quickBuy={quickBuy}
                  quickBuySol={quickBuySol}
                  stacked={stacked}
                  stage={stage}
                  token={token}
                  turnover={turnoverOf(token)}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      {isLoading && <MemecoinPacedNote show={slow} />}
      <CoinHover list={scrollRef} rows={rows} stage={stage} />
    </div>
  )
}

/** The heading, which is also what the column is dragged by. */
function ColumnTitle({
  children,
  stage,
}: {
  children: React.ReactNode
  stage: LaunchpadStage
}) {
  const { t } = useTranslation()
  const grab = usePaneGrab()
  const { icon: Icon, titleKey } = COLUMNS[stage]

  return (
    <PaneTitleSlot className={cn(stage === 'legendary' && 'legendary')}>
      <div className="flex h-7 items-center gap-1.5">
        <h2
          className="mr-auto flex min-w-0 cursor-grab items-center gap-2 font-display text-[clamp(18px,8cqw,25px)] leading-none font-semibold tracking-[-0.045em] select-none"
          {...grab}
        >
          {stage === 'legendary' && (
            <Icon
              aria-hidden
              className="size-[21px] shrink-0"
              strokeWidth={2.25}
            />
          )}
          <span className="truncate pb-0.5">{t(titleKey)}</span>
        </h2>
        {children}
      </div>
    </PaneTitleSlot>
  )
}

/** The two things a trader sets per column: what to hide, how much to buy. */
function ColumnTools({
  filterCount,
  onAmount,
  onFilter,
  quickBuySol,
}: {
  filterCount: number
  onAmount: () => void
  onFilter: () => void
  quickBuySol: number
}) {
  const { t } = useTranslation()
  return (
    <>
      <button
        type="button"
        onClick={onFilter}
        title={t('memecoins.filters.open')}
        aria-label={t('memecoins.filters.open')}
        className={cn(
          PICK_ICON,
          'gap-1',
          // A column filtered down to nothing looks identical to a quiet
          // market until something says two bounds are set.
          filterCount > 0 &&
            'bg-(--row-chip,var(--raised)) text-foreground tabular-nums',
        )}
      >
        <ListFilter aria-hidden />
        {filterCount > 0 ? filterCount : null}
      </button>
      <button
        type="button"
        onClick={onAmount}
        title={t('memecoins.quickBuy.amountTitle')}
        aria-label={t('memecoins.quickBuy.amountTitle')}
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-pick bg-(--row-chip,var(--well)) px-2 font-mono text-[12.5px] leading-none font-medium tabular-nums transition-colors outline-none hover:bg-(--row-hover,var(--raised)) focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Zap className="size-[13px] text-up" strokeWidth={2.2} aria-hidden />
        {quickBuySol}
      </button>
    </>
  )
}

/**
 * What the column holds and the order it is in, which is also where that order
 * is changed. A sentence until somebody sorts it their own way.
 */
function SortLine({
  children,
  onSort,
  sort,
  stage,
  waiting,
}: {
  /** The column's tools, when its heading has no room for them. */
  children: React.ReactNode
  onSort: (sort: LaunchpadSort) => void
  sort: LaunchpadSort
  stage: LaunchpadStage
  /** How many coins are held back while somebody reads the list. */
  waiting: number
}) {
  const { t } = useTranslation()
  const { metricKey, subtitleKey } = COLUMNS[stage]
  const nameOf = (key: LaunchpadSortKey) =>
    key === 'token'
      ? t('memecoins.columns.token')
      : key === 'metric'
        ? t(metricKey)
        : key === 'mcap'
          ? t('memecoins.columns.mcap')
          : stage === 'legendary'
            ? t('memecoins.columns.volume')
            : t('memecoins.columns.flow')
  const Arrow = sort?.dir === 'asc' ? ArrowUp : ArrowDown

  return (
    <div
      className={cn(
        'relative z-10 mt-1 mb-2 flex items-center gap-1.5',
        children ? 'h-7' : 'h-5',
      )}
    >
      {waiting > 0 && (
        <span className="mr-auto flex h-[22px] min-w-0 items-center rounded-[7px] bg-field-magenta px-[9px] text-[12px] font-semibold text-ink tabular-nums">
          <span className="truncate">
            {t('memecoins.preview.waiting', { count: waiting })}
          </span>
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('memecoins.sortBy')}
          className={cn(
            'group/sort mr-auto flex min-w-0 items-center gap-1 rounded-[6px] text-[12.5px] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:text-foreground',
            waiting > 0 && 'hidden',
          )}
        >
          {sort ? (
            <>
              <span className="truncate font-medium text-foreground">
                {t('memecoins.sortedBy', { column: nameOf(sort.key) })}
              </span>
              <Arrow aria-hidden className="size-3.5 shrink-0" />
            </>
          ) : (
            <span className="truncate">{t(subtitleKey)}</span>
          )}
          <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-70" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          {/* It stays open: a second press turns the order around and a third
              puts the column back, with the rows moving behind it. */}
          {SORT_KEYS.map((key) => (
            <DropdownMenuItem
              closeOnClick={false}
              key={key}
              onClick={() => onSort(nextSort(sort, key))}
              title={
                key !== 'flow'
                  ? undefined
                  : stage === 'legendary'
                    ? t('memecoins.columns.turnoverHint')
                    : t('memecoins.columns.flowSortHint')
              }
            >
              <span className="flex-1">{nameOf(key)}</span>
              {sort?.key === key && <Arrow aria-hidden className="size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {children}
    </div>
  )
}

/** The scroll container's width, kept current by a ResizeObserver. */
function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const next = element.clientWidth
      setWidth((prev) => (prev === next ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

// Four zero-arg exports, because a pane type resolves to a component and the
// layout carries no per-pane configuration to pass a stage through.

export function MemeNewPane() {
  return <LaunchpadColumn stage="new" />
}

export function MemeGraduatingPane() {
  return <LaunchpadColumn stage="graduating" />
}

export function MemeGraduatedPane() {
  return <LaunchpadColumn stage="graduated" />
}

export function MemeLegendaryPane() {
  return <LaunchpadColumn stage="legendary" />
}
