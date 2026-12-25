// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Memecoins, one stage of their life at a time.
 *
 * The desktop shows the four stages as four columns. Here they are four picks
 * over one list, and only the picked one asks its feed. The bar at the end of
 * a row says the one thing its stage is about: how far up the curve a token
 * is, who is buying and who is selling, or how a large one did today.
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
import { swingScale } from '../../lib/swing-scale'
import { Picks } from '../../primitives/phone-kit'
import { ScreenNote } from '../../primitives/screen-note'
import {
  CurveBar,
  FlowBar,
  MoveBar,
  SwingRow,
} from '../../primitives/swing-row'
import { CoinSheet } from './coin-sheet'
import { ListFrame, ListSkeleton, useOpenOnChart } from './list-frame'
import { useCoinWheel } from './use-coin-wheel'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'
import {
  TokenMark,
  formatAge,
  formatFlowCount,
  formatMcap,
} from '@/components/memecoins/memecoin-pane-primitives'
import { countPreview } from '@/components/memecoins/coin-preview/preview-events'
import { VerdictIcon } from '@/components/memecoins/coin-preview/verdict-icon'
import { verdictWords } from '@/components/memecoins/coin-preview/verdict-words'
import { useLegendHolders } from '@/hooks/use-coin-preview'
import { useLaunchpadColumn } from '@/hooks/use-launchpad'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { haptic } from '@/lib/haptics'
import { activeFlow } from '@/lib/memecoins/board-prefs'
import { coinKey } from '@/lib/memecoins/coin-key'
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
  const scale = useMemo(
    () => swingScale(tokens.map((token) => token.flow.h24?.priceChangePercent)),
    [tokens],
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
            scale={scale}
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
  scale,
  selected,
  readAt,
  onOpen,
}: {
  token: LaunchpadToken
  stage: LaunchpadStage
  scale: number
  /** The market on the chart, `venue:pair`. */
  selected: string
  /** When the feed answered: an age is counted from there. */
  readAt: number | null
  onOpen: (token: LaunchpadToken) => void
}) {
  const flow = activeFlow(token, stage)
  // What is new about it: minted a minute ago, or graduated one.
  const born =
    stage === 'new'
      ? token.createdAt
      : stage === 'graduated'
        ? token.graduatedAt
        : null
  return (
    <div className="pl-coin-row" data-coin={coinKey(token)}>
      <SwingRow
        bar={
          stage === 'graduating' ? (
            <CurveBar
              progress={token.curveProgress}
              rebuilt={token.source !== 'jupiter-gems'}
            />
          ) : stage === 'legendary' ? (
            <MoveBar
              change={token.flow.h24?.priceChangePercent}
              scale={scale}
            />
          ) : (
            <FlowBar
              buys={flow?.buys ?? 0}
              format={formatFlowCount}
              sells={flow?.sells ?? 0}
            />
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
              {formatMcap(token.marketCapUsd ?? token.fdvUsd)}
            </span>
            <span className="min-w-0 truncate text-[13px]">
              {born && readAt ? formatAge(born, readAt) : token.name}
            </span>
          </>
        }
      />
    </div>
  )
})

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
