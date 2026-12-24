// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pools of one chain, the busiest first.
 *
 * The same listing, and the same bar for what counts as a real pool, as the
 * desktop's pool map: a pool holding a dollar can print any volume it likes.
 */
import { memo, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'

import { useMobileFocus } from '../../mobile-focus-context'
import { leavePrice } from '../../lib/price-seed'
import { swingScale } from '../../lib/swing-scale'
import { Picks } from '../../primitives/phone-kit'
import { ScreenNote } from '../../primitives/screen-note'
import { MoveBar, SwingRow } from '../../primitives/swing-row'
import { ListFrame, ListSkeleton, useOpenOnChart } from './list-frame'
import type { PoolListingEntry } from '@pairlens/shared/instrument-types'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useDexChains } from '@/hooks/use-dex-chains'
import { DISCOVERY_POOL_LISTING, usePoolListing } from '@/hooks/use-pool-stats'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { isRankablePool, poolTileKey } from '@/lib/dex/pool-math'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'

export function PoolList({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { focusedClass, focusedVenue, focusedPair } = useMobileFocus()
  const chains = useDexChains().filter((chain) => chain.connected)
  const [picked, setPicked] = useState<string | null>(
    focusedClass === 'dex' ? focusedVenue : null,
  )
  const chain = chains.find((c) => c.market === picked) ?? chains.at(0) ?? null
  const [filter, setFilter] = useState('')
  const openOnChart = useOpenOnChart()

  const { pools, isLoading, error, throttled, retrying, retry } =
    usePoolListing(chain?.market, true, DISCOVERY_POOL_LISTING)

  const ranked = useMemo(
    () =>
      pools
        .filter(isRankablePool)
        .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0)),
    [pools],
  )
  const wanted = filter.trim().toLowerCase()
  const rows = useMemo(
    () =>
      wanted
        ? ranked.filter(
            (pool) =>
              pool.name.toLowerCase().includes(wanted) ||
              pool.baseAddress?.toLowerCase() === wanted,
          )
        : ranked,
    [ranked, wanted],
  )
  const scale = useMemo(
    () => swingScale(ranked.map((pool) => pool.change24hPct)),
    [ranked],
  )

  const market = chain?.market
  const open = useCallback(
    (pool: PoolListingEntry, pair: string) => {
      if (!market) return
      leavePrice(market, pair, pool.priceUsd, pool.change24hPct)
      openOnChart(market, pair, 'dex')
    },
    [market, openOnChart],
  )

  return (
    <ListFrame
      count={
        rows.length === 0
          ? undefined
          : wanted
            ? t('mobile.markets.matchCount', { count: rows.length })
            : t('mobile.markets.poolCount', { count: rows.length })
      }
      filter={filter}
      filterLabel={t('mobile.markets.filterPools')}
      onClose={onClose}
      onFilter={setFilter}
      picks={
        chains.length > 1 ? (
          <Picks
            className="px-4"
            items={chains.map((c) => ({ id: c.market, label: c.displayName }))}
            label={t('mobile.markets.chain')}
            onPick={setPicked}
            value={market}
          />
        ) : undefined
      }
      title={t(assetClassVisual('dex').nameKey)}
    >
      {!chain ? (
        <ScreenNote
          body={t('dexChains.emptyBody')}
          title={t('dexChains.emptyTitle')}
        />
      ) : rows.length > 0 ? (
        rows.map((pool) => (
          <PoolRow
            key={poolTileKey(pool)}
            market={chain.market}
            onOpen={open}
            pair={pairOf(pool)}
            pool={pool}
            scale={scale}
            selected={focusedVenue === chain.market ? focusedPair : null}
          />
        ))
      ) : wanted && ranked.length > 0 ? (
        <ScreenNote title={t('mobile.markets.noPools')} />
      ) : error || retrying ? (
        <ScreenNote
          action={retrying ? undefined : t('poolMap.retry')}
          body={
            retrying
              ? t('poolMap.retryingBody')
              : throttled && error
                ? error
                : t('poolMap.unavailableBody')
          }
          onAction={retry}
          title={
            retrying
              ? t('poolMap.retryingTitle')
              : t('poolMap.unavailableTitle')
          }
        />
      ) : isLoading ? (
        <ListSkeleton label={t('poolMap.loadingLabel')} />
      ) : (
        <ScreenNote
          body={t('poolMap.emptyBody')}
          title={t('poolMap.emptyTitle')}
        />
      )}
    </ListFrame>
  )
}

/** The pair a pool's chart opens on: its token by address, never by ticker. */
function pairOf(pool: PoolListingEntry): string | null {
  const base = pool.baseAddress ?? pool.baseSymbol
  return base
    ? normalizeInstrumentId('dex', `${base}-${pool.quoteSymbol ?? 'USDC'}`)
    : null
}

const PoolRow = memo(function PoolRow({
  pool,
  pair,
  market,
  scale,
  selected,
  onOpen,
}: {
  pool: PoolListingEntry
  pair: string | null
  market: string
  scale: number
  selected: string | null
  onOpen: (pool: PoolListingEntry, pair: string) => void
}) {
  const { t } = useTranslation()
  const base = pool.baseSymbol ?? pool.name
  return (
    <SwingRow
      bar={<MoveBar change={pool.change24hPct} scale={scale} />}
      coin={
        <PairAvatar
          assetClass="dex"
          base={base}
          className="size-9"
          market={market}
          size="md"
        />
      }
      on={pair !== null && pair === selected}
      onPress={() => pair && onOpen(pool, pair)}
      title={
        pool.baseSymbol && pool.quoteSymbol
          ? `${pool.baseSymbol}-${pool.quoteSymbol}`
          : pool.name
      }
      under={
        <>
          <span className="font-mono text-foreground tabular-nums">
            {pool.priceUsd === null ? '--' : formatPrice(pool.priceUsd)}
          </span>
          {pool.volume24hUsd === null ? null : (
            <span className="min-w-0 truncate text-[13px]">
              {t('memecoins.row.volume', {
                value: formatCompactUsd(pool.volume24hUsd),
              })}
            </span>
          )}
        </>
      }
    />
  )
})
