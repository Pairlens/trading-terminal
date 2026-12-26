// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Memecoins, one stage of their life at a time.
 *
 * The desktop shows the four stages as four columns. Here they are four picks
 * over one list, and only the picked one asks its feed. At the end of a row is
 * where the coin is going. A new mint has not been anywhere yet, so that list
 * shows who is buying and who is selling instead.
 *
 * Holding a row, or tapping its picture, opens a closer look at the coin
 * (`coin-sheet.tsx`). The list keeps its order for as long as that is open.
 */
import { memo, useCallback, useMemo, useState } from 'react'
import { Pointer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'

import { cn } from '@pairlens/ui'
import { useMobileActions, useMobileFocus } from '../../mobile-focus-context'
import { Picks } from '../../primitives/phone-kit'
import { ScreenNote } from '../../primitives/screen-note'
import { FlowBar, SwingRow } from '../../primitives/swing-row'
import { CoinSheet } from './coin-sheet'
import { ListFrame, ListSkeleton, useOpenOnChart } from './list-frame'
import { useCoinWheel } from './use-coin-wheel'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'
import {
  ChangeCell,
  TokenMark,
  formatAge,
  formatFlowCount,
  formatWorth,
} from '@/components/memecoins/memecoin-pane-primitives'
import { CoinTrendLine } from '@/components/memecoins/coin-trend-line'
import { countPreview } from '@/components/memecoins/coin-preview/preview-events'
import { VerdictIcon } from '@/components/memecoins/coin-preview/verdict-icon'
import { verdictWords } from '@/components/memecoins/coin-preview/verdict-words'
import { useLegendHolders } from '@/hooks/use-coin-preview'
import { useCoinTrend, useTrendBars } from '@/hooks/use-coin-trend'
import { useLaunchpadColumn } from '@/hooks/use-launchpad'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { haptic } from '@/lib/haptics'
import { activeFlow } from '@/lib/memecoins/board-prefs'
import { coinKey } from '@/lib/memecoins/coin-key'
import { worthOf } from '@/lib/memecoins/coin-trend'
import { holdRows } from '@/lib/memecoins/held-rows'
import { VENUE_BY_CHAIN } from '@/lib/memecoins/venue-by-chain'
import { judgeCoin, mostToSay } from '@/lib/memecoins/verdict'

const STAGES = [
  { id: 'new', title: 'memecoins.new.title' },
  { id: 'graduating', title: 'memecoins.graduating.title' },
  { id: 'graduated', title: 'memecoins.graduated.title' },
  { id: 'legendary', title: 'memecoins.legendary.title' },
] as const

const EMPTY = {
  new: { title: 'memecoins.new.emptyTitle', body: 'memecoins.new.emptyBody' },
  graduating: {
    title: 'memecoins.graduating.emptyTitle',
    body: 'memecoins.graduating.emptyBody',
  },
  graduated: {
    title: 'memecoins.graduated.emptyTitle',
    body: 'memecoins.graduated.emptyBody',
  },
  legendary: {
    title: 'memecoins.legendary.emptyTitle',
    body: 'memecoins.legendary.emptyBody',
  },
} as const

const pairOf = (token: LaunchpadToken) =>
  normalizeInstrumentId('memecoin', `${token.address}-USDC`)

export function LaunchpadList({
  coin: opened,
  onClose,
}: {
  /** The coin that is being looked at, over the list. */
  coin: string | null
  /** Closes that look, or the screen when there is none. */
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { focusedVenue, focusedPair } = useMobileFocus()
  const { pushOverlay, selectTab, setFocusedPair, setFocusedVenue } =
    useMobileActions()
  const [stage, setStage] = useState<LaunchpadStage>('graduating')
  const [filter, setFilter] = useState('')
  const openOnChart = useOpenOnChart()
  const { tokens, isLoading, error, throttled, retrying, retry, fetchedAt } =
    useLaunchpadColumn(stage)

  const wanted = filter.trim().toLowerCase()
  const found = useMemo(
    () =>
      wanted
        ? tokens.filter(
            (token) =>
              token.symbol.toLowerCase().includes(wanted) ||
              token.name.toLowerCase().includes(wanted) ||
              token.address.toLowerCase() === wanted,
          )
        : tokens,
    [tokens, wanted],
  )

  const look = useCallback(
    (coin: string) => {
      countPreview(stage, 'mobile')
      pushOverlay({ kind: 'markets', cls: 'memecoin', coin })
    },
    [pushOverlay, stage],
  )
  const wheel = useCoinWheel({ opened, onOpen: look, onClose })

  // A new mint on top would roll the wheel on by a coin. While one is open the
  // rows keep their places and only their figures move.
  const [held, setHeld] = useState<Array<LaunchpadToken> | null>(null)
  if ((held !== null) !== (wheel.coin !== null)) {
    setHeld(wheel.coin === null ? null : found)
  }
  const rows = useMemo(
    () => (held ? holdRows(held, found).rows : found),
    [held, found],
  )
  useTrendBars(wheel.list, rows, stage)
  const token = rows.find((row) => coinKey(row) === wheel.coin)
  const holders = useLegendHolders(rows, wheel.coin !== null)
  const tallest = useMemo(
    () => (held ? mostToSay(held.map(holders.withHolders)) : null),
    [held, holders],
  )

  const open = useCallback(
    (one: LaunchpadToken) => {
      const market = VENUE_BY_CHAIN[one.chain]
      // A chain no connector routes has no chart to open.
      if (market) openOnChart(market, pairOf(one), 'memecoin')
    },
    [openOnChart],
  )
  const trade = useCallback(
    (one: LaunchpadToken) => {
      haptic('selection')
      const market = VENUE_BY_CHAIN[one.chain]
      if (market !== focusedVenue) setFocusedVenue(market)
      setFocusedPair(pairOf(one), 'memecoin')
      selectTab('trade')
    },
    [focusedVenue, selectTab, setFocusedPair, setFocusedVenue],
  )

  return (
    <ListFrame
      count={
        wanted && rows.length > 0
          ? t('mobile.markets.matchCount', { count: rows.length })
          : undefined
      }
      filter={filter}
      filterLabel={t('mobile.markets.filterTokens')}
      onClose={onClose}
      onCloseSheet={opened === null ? undefined : onClose}
      onFilter={setFilter}
      picks={
        <Picks
          className="px-4"
          items={STAGES.map(({ id, title }) => ({ id, label: t(title) }))}
          label={t('mobile.markets.stage')}
          onPick={setStage}
          value={stage}
        />
      }
      scrollRef={wheel.list}
      sheet={
        token && (
          <CoinSheet
            checking={holders.isChecking(token)}
            onChart={open}
            onTrade={trade}
            ref={wheel.sheet}
            tallest={tallest}
            token={holders.withHolders(token)}
          />
        )
      }
      tip={
        <p className="flex h-[34px] items-center justify-center gap-[7px] px-4 text-sm text-quiet">
          <Pointer aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{t('memecoins.preview.holdTip')}</span>
        </p>
      }
      title={t(assetClassVisual('memecoin').nameKey)}
    >
      {rows.length > 0 ? (
        rows.map((row) => (
          <TokenRow
            key={coinKey(row)}
            onOpen={open}
            readAt={fetchedAt}
            selected={`${focusedVenue}:${focusedPair}`}
            stage={stage}
            token={row}
          />
        ))
      ) : wanted && tokens.length > 0 ? (
        <ScreenNote title={t('mobile.markets.noTokens')} />
      ) : error || retrying ? (
        <ScreenNote
          action={retrying ? undefined : t('poolMap.retry')}
          body={throttled && error ? error : t('memecoins.unavailableBody')}
          onAction={retry}
          title={retrying ? t('memecoins.retrying') : t(EMPTY[stage].title)}
        />
      ) : isLoading ? (
        <ListSkeleton label={t('memecoins.loading')} />
      ) : (
        <ScreenNote body={t(EMPTY[stage].body)} title={t(EMPTY[stage].title)} />
      )}
    </ListFrame>
  )
}

const TokenRow = memo(function TokenRow({
  token,
  stage,
  selected,
  readAt,
  onOpen,
}: {
  token: LaunchpadToken
  stage: LaunchpadStage
  /** The market on the chart, `venue:pair`. */
  selected: string
  /** When the feed answered: an age is counted from there. */
  readAt: number | null
  onOpen: (token: LaunchpadToken) => void
}) {
  const trend = useCoinTrend(token)
  const flow = activeFlow(token, stage)
  return (
    <div className="pl-coin-row" data-coin={coinKey(token)}>
      <SwingRow
        bar={
          trend && stage !== 'new' ? (
            <CoinTrendLine height={34} trend={trend} width={112} />
          ) : (
            stage !== 'legendary' && (
              <FlowBar
                buys={flow?.buys ?? 0}
                format={formatFlowCount}
                sells={flow?.sells ?? 0}
              />
            )
          )
        }
        coin={
          // The whole start of the row, because a picture of 36px is small for
          // a thumb.
          <span
            className="-my-3 -mr-1.5 -ml-2.5 flex py-3 pr-1.5 pl-2.5"
            data-coin-picture
          >
            <TokenMark
              address={token.address}
              className="size-9 rounded-chip"
              iconUrl={token.iconUrl}
              symbol={token.symbol}
            />
          </span>
        }
        on={selected === `${VENUE_BY_CHAIN[token.chain]}:${pairOf(token)}`}
        onPress={() => onOpen(token)}
        title={
          <>
            {token.symbol}
            {stage !== 'legendary' && <TokenVerdict token={token} />}
          </>
        }
        under={
          <>
            <span className="font-mono text-foreground tabular-nums">
              {formatWorth(worthOf(token))}
            </span>
            <StageFact readAt={readAt} stage={stage} token={token} />
          </>
        }
      />
    </div>
  )
})

/** The one thing its stage is about, and its name where that leaves room. */
function StageFact({
  readAt,
  stage,
  token,
}: {
  readAt: number | null
  stage: LaunchpadStage
  token: LaunchpadToken
}) {
  if (stage === 'new' || stage === 'graduated') {
    const born = stage === 'new' ? token.createdAt : token.graduatedAt
    return (
      <span className="min-w-0 truncate text-[13px]">
        {born && readAt ? formatAge(born, readAt) : token.name}
      </span>
    )
  }
  return (
    <>
      {stage === 'legendary' ? (
        <ChangeCell
          className="font-mono text-[13px] font-medium tabular-nums"
          percent={token.flow.h24?.priceChangePercent ?? null}
        />
      ) : (
        token.curveProgress !== null && (
          <span className="font-mono text-[13px] font-medium text-asset-memecoin-text tabular-nums">
            {/* A curve worked out from the price rather than published. */}
            {token.source === 'jupiter-gems' ? '' : '~'}
            {Math.round(token.curveProgress * 100)}%
          </span>
        )
      )}
      <span className="min-w-0 truncate text-[13px]">{token.name}</span>
    </>
  )
}

/** The same answer as the sheet it opens, down to the words. */
function TokenVerdict({ token }: { token: LaunchpadToken }) {
  const { t } = useTranslation()
  const verdict = judgeCoin(token)
  const { title, detail } = verdictWords(t, verdict, token)
  return (
    <span className="ml-1.5 inline-flex align-[-2px]">
      <VerdictIcon
        className={cn(
          'size-[15px] text-quiet',
          // Filled in for more than one, as the band on the sheet is.
          verdict.tone === 'one' && 'text-caution',
          verdict.tone === 'bad' && 'size-4 fill-field-gold text-ink',
        )}
        strokeWidth={verdict.warnings.length > 0 ? 2.4 : 2}
        tone={verdict.tone}
      />
      <span className="sr-only">{`${title}, ${detail}`}</span>
    </span>
  )
}
