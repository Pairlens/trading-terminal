// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Memecoins, one stage of their life at a time.
 *
 * The desktop shows the four stages as four columns. Here they are four picks
 * over one list, and only the picked one asks its feed. The bar at the end of
 * a row says the one thing its stage is about: how far up the curve a token
 * is, who is buying and who is selling, or how a large one did today.
 */
import { memo, useCallback, useMemo, useState } from 'react'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'

import { useMobileFocus } from '../../mobile-focus-context'
import { swingScale } from '../../lib/swing-scale'
import { Picks } from '../../primitives/phone-kit'
import { ScreenNote } from '../../primitives/screen-note'
import {
  CurveBar,
  FlowBar,
  MoveBar,
  SwingRow,
} from '../../primitives/swing-row'
import { ListFrame, ListSkeleton, useOpenOnChart } from './list-frame'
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
import { VENUE_BY_CHAIN } from '@/components/memecoins/launchpad-row'
import { useLaunchpadColumn } from '@/hooks/use-launchpad'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { authorityOf } from '@/lib/memecoins/authority'
import { activeFlow } from '@/lib/memecoins/board-prefs'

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

export function LaunchpadList({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { focusedVenue, focusedPair } = useMobileFocus()
  const [stage, setStage] = useState<LaunchpadStage>('graduating')
  const [filter, setFilter] = useState('')
  const openOnChart = useOpenOnChart()
  const { tokens, isLoading, error, throttled, retrying, retry, fetchedAt } =
    useLaunchpadColumn(stage)

  const wanted = filter.trim().toLowerCase()
  const rows = useMemo(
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

  const open = useCallback(
    (market: string, pair: string) => openOnChart(market, pair, 'memecoin'),
    [openOnChart],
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
      title={t(assetClassVisual('memecoin').nameKey)}
    >
      {rows.length > 0 ? (
        rows.map((token) => (
          <TokenRow
            key={`${token.chain}:${token.address}`}
            onOpen={open}
            readAt={fetchedAt}
            scale={scale}
            selected={`${focusedVenue}:${focusedPair}`}
            stage={stage}
            token={token}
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
  onOpen: (market: string, pair: string) => void
}) {
  const { t } = useTranslation()
  const market = VENUE_BY_CHAIN[token.chain]
  const pair = normalizeInstrumentId('memecoin', `${token.address}-USDC`)
  const authority = authorityOf(token)
  const flow = activeFlow(token, stage)
  // What is new about it: minted a minute ago, or graduated one.
  const born =
    stage === 'new'
      ? token.createdAt
      : stage === 'graduated'
        ? token.graduatedAt
        : null
  return (
    <SwingRow
      bar={
        stage === 'graduating' ? (
          <CurveBar
            progress={token.curveProgress}
            rebuilt={token.source !== 'jupiter-gems'}
          />
        ) : stage === 'legendary' ? (
          <MoveBar change={token.flow.h24?.priceChangePercent} scale={scale} />
        ) : (
          <FlowBar
            buys={flow?.buys ?? 0}
            format={formatFlowCount}
            sells={flow?.sells ?? 0}
          />
        )
      }
      coin={
        <TokenMark
          address={token.address}
          className="size-9 rounded-chip"
          iconUrl={token.iconUrl}
          symbol={token.symbol}
        />
      }
      on={selected === `${market}:${pair}`}
      // A chain no connector routes has no chart to open.
      onPress={() => market && onOpen(market, pair)}
      title={
        <>
          {token.symbol}
          {authority ? (
            <span
              className="ml-1.5 inline-flex align-[-2px]"
              title={
                authority === 'live'
                  ? t('memecoins.row.authoritiesLive')
                  : t('memecoins.row.authoritiesRevoked')
              }
            >
              {authority === 'live' ? (
                <ShieldAlert
                  aria-hidden
                  className="size-[15px] text-caution"
                  strokeWidth={2.25}
                />
              ) : (
                <ShieldCheck aria-hidden className="size-[15px] text-quiet" />
              )}
              <span className="sr-only">
                {authority === 'live'
                  ? t('memecoins.row.authoritiesLive')
                  : t('memecoins.row.authoritiesRevoked')}
              </span>
            </span>
          ) : null}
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
  )
})
