// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the wallet's ranges have earned and not yet taken out.
 *
 * The figure comes from the chain itself, and both families now report what a
 * claim would actually pay. On EVM chains that is a static `collect` against the
 * position manager, sent from the owner's address. On Solana neither program
 * offers such a simulation, so the connector replays the pool's fee growth
 * across the position's two boundary ticks instead and arrives at the same
 * thing. Both legs, per position, plus the totals.
 *
 * A row can still fall back. When a boundary tick array cannot be read, THAT
 * position keeps `feesAsOf: 'last-touch'` and its settled figure, and is
 * labelled as the floor it is while every other row stays live.
 *
 * What is NOT here, and why the footnote says so. Fees ALREADY collected leave
 * no trace in state, so there is no fees-to-date figure and therefore no fee
 * APR. The pool publishes its current tick and not its history, so there is no
 * time-in-range percentage. And loss versus simply holding needs a cost basis a
 * v3 position does not store. Each of those needs an indexer or a fee-growth
 * snapshot diffed over time; a bar chart of invented daily fees would be worse
 * than an empty pane, because it would look measured.
 *
 * Totals are per TOKEN, not in dollars. A wallet's positions span pools this
 * pane has no price for, and a dollar total that silently skipped the unpriced
 * ones would read as the whole claim.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Coins } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { usePanePair } from '@pairlens/plugin-sdk'
import type { LpPositionEntry } from '@/lib/dex/lp-types'

import {
  PANE_FOOTNOTE,
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
  Th,
} from '@/components/panes/pane-primitives'
import { Caption, Figure } from '@/components/panes/figures'
import { DexPaneHeader } from '@/components/dex/dex-pane-primitives'
import { RangeBadge } from '@/components/dex/lp-pane-primitives'
import {
  shortWalletLabel,
  useLpSourceState,
} from '@/components/dex/use-lp-source-state'
import {
  sortLpPositions,
  useLpChains,
  useLpPositions,
} from '@/hooks/use-lp-positions'
import { dexChain } from '@/lib/dex/chain-catalog'
import { orientPosition, totalClaimableBySymbol } from '@/lib/dex/lp-display'
import { splitPairKey } from '@/lib/dex/pair-legs'
import { formatAmount } from '@/lib/format-price'

export function FeeAccrualPane() {
  const activePair = usePanePair()
  const state = useLpSourceState(activePair)
  if (!state.wallet) return state.gate
  return <FeeAccrualPaneInner owner={state.wallet.address} pair={activePair} />
}

function FeeAccrualPaneInner({
  owner,
  pair,
}: {
  owner: string
  pair: { market: string; pairKey: string } | null
}) {
  const { t } = useTranslation()
  const legs = splitPairKey(pair?.pairKey)
  const chains = useLpChains()
  const { positions, isPending, errors } = useLpPositions(chains, owner, pair)

  const sorted = useMemo(
    () => sortLpPositions(positions, pair?.market),
    [positions, pair?.market],
  )
  const totals = useMemo(() => totalClaimableBySymbol(sorted), [sorted])

  if (chains.length === 0) {
    return (
      <PaneEmpty
        icon={Coins}
        title={t('feeAccrual.noChainsTitle')}
        body={t('feeAccrual.noChainsBody')}
      />
    )
  }

  if (sorted.length === 0) {
    return (
      <PaneEmpty
        icon={Coins}
        title={
          isPending ? t('feeAccrual.loadingTitle') : t('feeAccrual.emptyTitle')
        }
        body={
          isPending
            ? t('feeAccrual.loadingBody')
            : t('feeAccrual.emptyBody', { wallet: shortWalletLabel(owner) })
        }
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <DexPaneHeader
        subtitle={t('feeAccrual.subtitle', {
          wallet: shortWalletLabel(owner),
          count: sorted.length,
        })}
      />

      {errors.length > 0 ? (
        <div className="flex shrink-0 flex-col gap-1 pt-2">
          {errors.slice(0, 2).map((error) => (
            <PaneErrorBanner
              key={`${error.chain}:${error.message}`}
              venue={error.chain}
              message={error.message}
            />
          ))}
        </div>
      ) : null}

      {/* The total, per token. Two lines at most: past that the table below is
          the readable form and a stacked list of ten symbols is not. */}
      <div className="shrink-0 pb-3">
        {totals.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            {t('feeAccrual.nothingClaimable')}
          </p>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
            {totals.slice(0, 4).map((total) => (
              <Figure
                key={total.symbol}
                className="text-[26px] tracking-[-0.045em] text-up"
              >
                {formatAmount(total.amount)}
                <span className="ml-1.5 font-sans text-[13px] font-medium tracking-normal text-muted-foreground">
                  {total.symbol}
                </span>
              </Figure>
            ))}
          </div>
        )}
        <Caption className="mt-1 block">
          {t('feeAccrual.claimableLabel')}
        </Caption>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className={cn('w-full', PANE_TABLE_BODY)}>
          {/* `bg-card`: the band that scrolls under the rows has to be the
              column's own surface, not the board's background. */}
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <Th>{t('feeAccrual.columns.position')}</Th>
              <Th align="right" className="hidden @min-[340px]/pane:table-cell">
                {t('feeAccrual.columns.fee')}
              </Th>
              <Th align="right">{t('feeAccrual.columns.claimable')}</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((entry) => (
              <FeeRow
                key={`${entry.market}:${entry.managerAddress}:${entry.tokenId}`}
                entry={entry}
                legs={entry.matchesPair === true ? legs : null}
              />
            ))}
          </tbody>
        </table>
      </div>

      <p className={cn('shrink-0 pt-2 leading-relaxed', PANE_FOOTNOTE)}>
        {t('feeAccrual.footnote')}
      </p>
    </div>
  )
}

function FeeRow({
  entry,
  legs,
}: {
  entry: LpPositionEntry
  legs: { base: string; quote: string } | null
}) {
  const { t } = useTranslation()
  const view = orientPosition(entry, legs)
  const chain = dexChain(entry.market)
  const hasFees =
    (view.baseFees !== null && view.baseFees > 0) ||
    (view.quoteFees !== null && view.quoteFees > 0)

  return (
    <tr className="h-11! hover:bg-well">
      <td className="w-full max-w-0 pr-3 font-sans text-[13px]">
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate">
            {view.baseSymbol}/{view.quoteSymbol}
          </span>
          <RangeBadge inRange={entry.inRange} compact />
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {[entry.dexName, chain?.displayName].filter(Boolean).join(' · ')}
        </span>
      </td>
      <td className="hidden pr-3 text-right text-muted-foreground @min-[340px]/pane:table-cell">
        {entry.feeTier === null ? '' : `${(entry.feeTier * 100).toFixed(2)}%`}
      </td>
      <td className="text-right whitespace-nowrap">
        {view.baseFees === null && view.quoteFees === null ? (
          <span className="text-xs text-muted-foreground">
            {t('feeAccrual.notRead')}
          </span>
        ) : (
          <>
            <span className={cn('block', hasFees && 'text-up')}>
              {view.baseFees === null
                ? ''
                : `${formatAmount(view.baseFees)} ${view.baseSymbol}`}
            </span>
            <span
              className={cn(
                'block text-xs',
                hasFees ? 'text-up' : 'text-muted-foreground',
              )}
            >
              {view.quoteFees === null
                ? ''
                : `${formatAmount(view.quoteFees)} ${view.quoteSymbol}`}
            </span>
            {/* A floor, not a live claim. Rare now that the Solana connector
                replays fee growth: it means this position's boundary ticks
                could not be read, so only the settled amount is known. */}
            {entry.feesAsOf === 'last-touch' ? (
              <span className="block font-sans text-muted-foreground">
                {t('feeAccrual.lastTouch')}
              </span>
            ) : null}
          </>
        )}
      </td>
    </tr>
  )
}
