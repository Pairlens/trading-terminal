// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Crypto Up/Down — the recurring windows on both venues, priced against the
 * tape they settle on.
 *
 * Kalshi opens a fifteen-minute "will BTC be higher" window on five assets
 * every quarter hour; Polymarket runs an hourly and a daily one on four. They
 * are the busiest contracts either venue lists and they were, until this pane,
 * reachable here only by searching for them by name and landing on one at a
 * time — which is the wrong shape entirely, because the trade is a comparison:
 * five windows close on the same boundary and only one of them is mispriced.
 *
 * TWO shapes, because there are two questions and a table only answers one.
 *
 * **Focus** is the default and it is one window: an asset switcher, the live
 * price and the clock, a shape that stands on the settlement reference or hangs
 * from it, both legs as buttons priced in cents, and the spot flow that will
 * decide it. That is the question people actually open these contracts with —
 * "is BTC going to be above 71,860 in four minutes" — and it has no comparison
 * in it at all.
 *
 * **Board** is the scanner, unchanged, and it is the comparison: thirteen
 * windows, reference, spot, distance, what the market pays for Up, and what a
 * driftless diffusion at recent realized volatility makes of the same window.
 *
 * Neither venue can draw either one, for the same reason: they do not carry the
 * spot market their own contracts settle against. What Focus adds over Board is
 * that its tape is genuinely live — the scanner prices thirteen rows off bulk
 * ticker snapshots on a sixty-second REST cadence, which is right for ranking
 * and useless in the last minute of a fifteen-minute window, so the focused
 * asset alone gets a real ticker subscription and a real trade feed.
 *
 * Three things the pane refuses to do, all for the same reason:
 *
 *  - **No model column without a reference AND a volatility sample.** A blank
 *    is a fact; a model computed off a missing leg is a number someone will
 *    trade.
 *  - **No stale window.** The rows come from a thirty-second fetch and a
 *    fifteen-minute contract expires while you read it, so the clock filters
 *    every render, not every fetch.
 *  - **No silent approximation.** Polymarket publishes a window's opening price
 *    up to a few minutes late, and until then the terminal estimates it from
 *    spot; that row marks its reference and the tooltip says why.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Timer } from 'lucide-react'

import { cn } from '@pairlens/ui'

import {
  UpDownBoardHead,
  UpDownBoardSkeleton,
  UpDownFocusSkeleton,
} from './updown-skeletons'
import type { UpDownRow } from '@/lib/predictions/crypto-updown'
import type { PredictionUpDownHorizon } from '@pairlens/shared/instrument-types'
import { UpDownFocusCard } from '@/components/predictions/updown-focus-card'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import {
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
} from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import {
  useCryptoUpDownWindows,
  useSpotHistories,
} from '@/hooks/use-crypto-updown'
import { usePredictionVenues } from '@/hooks/use-prediction-events'
import { useBulkTickerSnapshots } from '@/hooks/use-bulk-ticker-quotes'
import { usePredictionSelect } from '@/lib/predictions/navigate'
import { formatPredictionPrice } from '@/lib/format-price'
import { track } from '@/lib/analytics-events'
import {
  UPDOWN_HORIZONS,
  collectUpDownRows,
  formatWindowCountdown,
  priceRow,
  spotPairsOf,
  urgencyOf,
} from '@/lib/predictions/crypto-updown'
import {
  focusAssets,
  pickFocusRow,
  spotText,
} from '@/lib/predictions/updown-focus'
import { updownSpotPrice } from '@/lib/predictions/updown-spot-venue'
import { usePersistedState } from '@/hooks/use-persisted-state'

/**
 * The countdown is the point of the board, so it ticks per second.
 *
 * Safe here in a way it would not be on the chart rails: this pane subscribes
 * to no streaming context, holds a dozen rows, and its whole subject is the
 * last few minutes of a window. Rounding to the minute — which is what
 * `formatTimeUntil` does everywhere else — would print "in 1m" for anything
 * between 61 and 119 seconds.
 */
const TICK_MS = 1_000

export function CryptoUpDownPane() {
  const { t } = useTranslation()
  const venues = usePredictionVenues()
  const select = usePredictionSelect()
  const snapshots = useBulkTickerSnapshots()
  const [horizon, setHorizon] = useState<PredictionUpDownHorizon | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // Persisted, because which of the two questions someone reads this pane for
  // is a standing preference rather than a per-visit one, and a board rebuilt
  // from a workspace should come back the way it was left.
  const [view, setView] = usePersistedState<'focus' | 'board'>(
    'updown-view',
    'focus',
  )
  const [asset, setAsset] = useState<string | null>(null)

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])

  const { data, isLoading, dataUpdatedAt } = useCryptoUpDownWindows(venues)

  const rows = useMemo(
    () => collectUpDownRows(data ?? [], now),
    // `now` moves every second and the filter it drives is the expiry cut, so
    // a closed window leaves the board on the tick rather than on the fetch.
    [data, now],
  )
  const pairs = useMemo(() => spotPairsOf(rows), [rows])
  const histories = useSpotHistories(pairs)
  const spotPrices = useMemo(
    () =>
      new Map(pairs.map((pair) => [pair, updownSpotPrice(snapshots, pair)])),
    [pairs, snapshots],
  )

  const priced = useMemo(
    () =>
      rows
        .filter((row) => horizon === null || row.meta.horizon === horizon)
        .map((row) => {
          const history = histories.get(row.meta.spotPair)
          return priceRow(
            row,
            spotPrices.get(row.meta.spotPair),
            history?.candles,
            history?.state ?? 'pending',
            // Ticks every second with `now`, which is what makes a parked poll
            // visible: spot and the clock keep moving, and the age of the
            // quote they are being compared against moves with them.
            dataUpdatedAt > 0 ? now - dataUpdatedAt : undefined,
          )
        }),
    [rows, horizon, histories, spotPrices, dataUpdatedAt, now],
  )

  const assets = useMemo(() => focusAssets(priced), [priced])
  const mixed = useMemo(
    () => new Set(priced.map((row) => row.venue)).size > 1,
    [priced],
  )
  // Falls back rather than latching: an asset whose last window just closed and
  // whose next one has not been listed yet would otherwise leave the card empty
  // with a chip still selected. Null means "whatever closes next", which is
  // also the right first thing to show someone who has not chosen.
  const activeAsset = asset !== null && assets.includes(asset) ? asset : null
  const focusRow = useMemo(
    () => pickFocusRow(priced, activeAsset, horizon),
    [priced, activeAsset, horizon],
  )

  const results = data ?? []
  const errors = results.filter((r) => r.error)

  if (venues.length === 0) {
    return (
      <PaneEmpty
        body={t('cryptoUpDown.noVenuesBody')}
        icon={Timer}
        title={t('events.noVenuesTitle')}
      />
    )
  }

  // The pane keeps its own shape while it waits: the header, both filters and
  // the view toggle are furniture rather than answers, so they are drawn for
  // real and only the body below them is a skeleton. They work, too — someone
  // who opens on Board and wants Focus should not have to wait for two venues
  // to reply before the toggle appears.
  const loading = isLoading && priced.length === 0

  return (
    <div aria-busy={loading} className="flex h-full flex-col">
      <PaneHeaderMetric>
        {loading
          ? t('cryptoUpDown.subtitle')
          : t('cryptoUpDown.windowCount', { count: priced.length })}
      </PaneHeaderMetric>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 pb-3">
        {view === 'focus' && loading && <AssetSwitcherSkeleton />}
        {view === 'focus' && !loading && assets.length > 1 && (
          <Picks
            label={t('cryptoUpDown.pickAsset')}
            onChange={(next) => {
              setAsset(next)
              // Null is "whatever closes next" and is the default, so it is
              // reported as its own value rather than dropped: someone
              // returning to the default is a use of the switcher too.
              track('prediction_updown_asset_selected', {
                asset: next ?? 'next',
                horizon: horizon ?? 'all',
              })
            }}
            options={[
              [null, t('cryptoUpDown.focus.assetNext')],
              ...assets.map((name): [string, string] => [name, name]),
            ]}
            value={activeAsset}
          />
        )}
        <Picks
          label={t('cryptoUpDown.pickWindow')}
          onChange={setHorizon}
          options={[
            [null, t('cryptoUpDown.horizonAll')],
            ...UPDOWN_HORIZONS.map((h): [PredictionUpDownHorizon, string] => [
              h,
              t(`cryptoUpDown.horizon.${h}`),
            ]),
          ]}
          value={horizon}
        />
        <div className="ml-auto">
          {/* Two words rather than an icon pair: the difference between them
              is what they ANSWER, not how they look. */}
          <Picks
            label={t('cryptoUpDown.pickView')}
            onChange={(next) => {
              setView(next)
              track('prediction_updown_view_changed', { view: next })
            }}
            options={[
              ['focus', t('cryptoUpDown.viewFocus')],
              ['board', t('cryptoUpDown.viewBoard')],
            ]}
            value={view}
          />
        </div>
      </div>

      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          view === 'board' && 'overflow-y-auto',
        )}
      >
        {errors.length > 0 && (
          <div className="flex shrink-0 flex-col gap-1.5 pb-2">
            {errors.map((result) => (
              <PaneErrorBanner
                key={`err:${result.market}`}
                message={result.error ?? ''}
                venue={result.label}
              />
            ))}
          </div>
        )}

        {loading ? (
          <>
            <SkeletonStatus label={t('cryptoUpDown.loading')} />
            {view === 'focus' ? (
              <UpDownFocusSkeleton />
            ) : (
              <UpDownBoardSkeleton />
            )}
          </>
        ) : priced.length === 0 ? (
          <PaneEmpty
            body={t('cryptoUpDown.emptyBody')}
            icon={Timer}
            title={t('cryptoUpDown.emptyTitle')}
          />
        ) : view === 'focus' ? (
          focusRow === null ? (
            <PaneEmpty
              body={t('cryptoUpDown.focus.noWindowBody')}
              icon={Timer}
              title={t('cryptoUpDown.focus.noWindowTitle')}
            />
          ) : (
            // Keyed on the window, so a settled contract rolling into the next
            // one gets a fresh chart and a fresh subscription rather than a
            // line that steps across the boundary.
            <UpDownFocusCard key={focusRow.key} now={now} row={focusRow} />
          )
        ) : (
          <table className={cn('w-full', PANE_TABLE_BODY)}>
            <UpDownBoardHead />
            <tbody>
              {priced.map((row) => (
                <Row
                  key={row.key}
                  mixed={mixed}
                  onOpen={() => {
                    track('prediction_updown_opened', {
                      venue: row.venue,
                      horizon: row.meta.horizon,
                      hasModel: row.modelUp !== undefined,
                      view: 'board',
                    })
                    select.openEvent({ venue: row.venue, event: row.event })
                  }}
                  row={row}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

/** One row of choices where one is on. */
function Picks<T extends string | null>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Array<[value: NoInfer<T>, label: string]>
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div aria-label={label} className="flex gap-0.5" role="group">
      {options.map(([option, name]) => (
        <button
          aria-pressed={option === value}
          className={cn(PICK, 'px-2', option === value && PICK_ON)}
          key={name}
          onClick={() => onChange(option)}
          type="button"
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/**
 * The switcher before the venues have said which assets they are listing.
 *
 * "Next" is real and already on, because it is the default and it does not
 * name an asset: it is whatever comes back. The picks beside it are ghosts at
 * the real width, so the row does not grow under the reader.
 */
function AssetSwitcherSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="flex gap-0.5">
      <span className={cn(PICK, 'px-2', PICK_ON)}>
        {t('cryptoUpDown.focus.assetNext')}
      </span>
      {[0, 1, 2, 3].map((index) => (
        <span className="flex h-7 items-center px-2" key={index}>
          <Shimmer className="h-2.5 w-6" delayIndex={index} />
        </span>
      ))}
    </div>
  )
}

function Row({
  mixed,
  onOpen,
  row,
}: {
  /** Whether the board carries more than one venue. */
  mixed: boolean
  onOpen: () => void
  row: UpDownRow
}) {
  const { t } = useTranslation()
  const urgency = urgencyOf(row.msToClose)

  return (
    <tr
      className="cursor-pointer transition-colors [&>td]:hover:bg-raised/60 [&>td]:first:rounded-l-pick [&>td]:last:rounded-r-pick"
      onClick={onOpen}
    >
      <td className="pr-2 @min-[420px]/pane:pr-3">
        <button
          className="flex w-full items-baseline gap-1.5 text-left font-sans text-[13px] outline-none focus-visible:underline"
          type="button"
        >
          <span className="font-semibold">{row.meta.asset}</span>
          <span className="text-muted-foreground">
            {t(`cryptoUpDown.horizon.${row.meta.horizon}`)}
          </span>
          <span
            className={cn(
              'truncate text-xs text-muted-foreground',
              // The same name on every row is the first thing a narrow pane
              // can do without.
              !mixed && 'hidden @min-[420px]/pane:inline',
            )}
          >
            {row.venueLabel}
          </span>
        </button>
      </td>

      <td
        className={cn(
          'pr-2 @min-[420px]/pane:pr-3 text-right',
          // Time is not money: the last minute is loud, not red.
          urgency === 'closing' && 'font-bold',
          urgency === 'open' && 'text-muted-foreground',
        )}
      >
        {formatWindowCountdown(row.msToClose)}
      </td>

      <td
        className="hidden pr-2 @min-[420px]/pane:pr-3 text-right text-muted-foreground @min-[560px]/pane:table-cell"
        title={
          row.meta.referenceExact
            ? t('cryptoUpDown.referenceTooltip', {
                source: row.meta.settlementSource,
              })
            : t('cryptoUpDown.referenceApproxTooltip', {
                source: row.meta.settlementSource,
              })
        }
      >
        {row.reference === undefined ? (
          <Missing state={row.referenceState} />
        ) : (
          <>
            {/* An approximation says so where it is read, not only in the
                footnote: the row beside it is exact and the two must not look
                like the same claim. */}
            {row.meta.referenceExact ? '' : '≈'}
            {spotText(row.reference)}
          </>
        )}
      </td>

      <td className="hidden pr-2 @min-[420px]/pane:pr-3 text-right @min-[560px]/pane:table-cell">
        {row.spot === undefined ? '--' : spotText(row.spot)}
      </td>

      <td
        className={cn(
          'pr-2 @min-[420px]/pane:pr-3 text-right',
          row.drift === undefined
            ? 'text-muted-foreground'
            : row.drift >= 0
              ? 'text-up'
              : 'text-down',
        )}
      >
        {row.drift === undefined ? '--' : formatSignedPercent(row.drift)}
      </td>

      <td className="pr-2 @min-[420px]/pane:pr-3 text-right">
        {row.marketUp === undefined
          ? '--'
          : formatPredictionPrice(row.marketUp)}
      </td>

      {/* The volatility is what the model column MEANS. Without it a
          ten-point edge reads as free money rather than as "the market is
          pricing much higher vol than the last five days realized", which is
          what it usually is. It does not earn a column of its own on a table
          this wide, so it rides the cell it explains. */}
      <td
        className="hidden pr-2 @min-[420px]/pane:pr-3 text-right text-muted-foreground @min-[420px]/pane:table-cell"
        title={
          row.sigma === undefined
            ? undefined
            : t('cryptoUpDown.modelTooltip', {
                sigma: Math.round(row.sigma * 100),
              })
        }
      >
        {row.modelUp === undefined ? '--' : formatPredictionPrice(row.modelUp)}
      </td>

      <td
        className={cn(
          'text-right',
          row.edge === undefined
            ? 'text-muted-foreground'
            : row.edge >= 0
              ? 'text-up'
              : 'text-down',
        )}
        // Same withholding as the focus card's strip, and the same reason it
        // has to be sayable: a dash here otherwise reads as "no edge".
        title={row.quoteStale ? t('cryptoUpDown.oddsStaleTooltip') : undefined}
      >
        {row.edge === undefined ? '--' : formatEdgePoints(row.edge)}
      </td>
    </tr>
  )
}

/**
 * Why a cell is blank, in one character.
 *
 * A dash is "we do not have this"; the dotted form is "we asked and it has not
 * landed". They mean different things to someone deciding whether to wait.
 */
function Missing({ state }: { state: UpDownRow['referenceState'] }) {
  return (
    <span className="text-muted-foreground">
      {state === 'pending' ? '···' : '--'}
    </span>
  )
}

/** A signed percentage with enough places to see a basis point move. */
function formatSignedPercent(fraction: number): string {
  const percent = fraction * 100
  const sign = percent > 0 ? '+' : ''
  return `${sign}${percent.toFixed(Math.abs(percent) < 1 ? 2 : 1)}%`
}

/**
 * The edge, in probability POINTS.
 *
 * Points rather than percent, for the same reason the movers rail states its
 * moves that way: the thing being compared is two probabilities, and
 * probabilities are compared by subtraction. "Model 4 points above market" is
 * a sentence; "model 5.4% above market" is arithmetic about a ratio nobody is
 * trading.
 */
function formatEdgePoints(edge: number): string {
  const points = edge * 100
  const sign = points > 0 ? '+' : ''
  return `${sign}${points.toFixed(1)}`
}
