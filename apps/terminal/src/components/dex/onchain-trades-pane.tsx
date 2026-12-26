// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every swap through the pool as it confirms, with the wallet that signed it.
 *
 * One polled feed for the pane rather than a socket per row — the providers
 * have no streaming trade endpoint, and the poll cadence is set against
 * GeckoTerminal's free tier, which a charted pair is already spending on
 * candles and a ticker.
 *
 * The counterparty column is an ADDRESS and nothing else. A prototype showed
 * badges like "market maker" and "DAO treasury"; no wallet-labelling source is
 * connected, and a guessed label on a tape is a claim about who is on the
 * other side of a trade. The address links to the chain's explorer, where the
 * reader can decide that for themselves.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Receipt } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { usePanePair } from '@pairlens/plugin-sdk'
import type { PoolTrade } from '@pairlens/shared/instrument-types'

import {
  PANE_COLUMN_HEADER,
  PaneEmpty,
  PaneErrorBanner,
} from '@/components/panes/pane-primitives'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PaneDataUnavailable } from '@/components/layout/pane-data-unavailable'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { usePoolTrades } from '@/hooks/use-pool-stats'
import { clockTime } from '@/lib/dex/clock'
import { dexChain, explorerTxUrl } from '@/lib/dex/chain-catalog'
import { truncateAddress } from '@/lib/dex/pool-math'
import { formatCompactUsd } from '@/lib/format-price'

/** Prints drawn. The provider serves ~200; the pane shows a fraction. */
const MAX_ROWS = 200
/** The "large prints only" filter, in USD. */
const LARGE_TRADE_USD = 50_000

/** The row geometry, shared by the column header and every print. */
const GRID =
  'grid grid-cols-[3.25rem_1fr_1.15fr_3rem] gap-2 @min-[21rem]/pane:grid-cols-[3.25rem_1fr_1.15fr_6rem_3rem]'

export function OnchainTradesPane() {
  const activePair = usePanePair()
  if (!activePair) return <PanePairPicker />
  return (
    <OnchainTradesPaneInner
      market={activePair.market}
      pairKey={activePair.pairKey}
    />
  )
}

function OnchainTradesPaneInner({
  market,
  pairKey,
}: {
  market: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const chain = dexChain(market)
  const [largeOnly, setLargeOnly] = useState(false)

  const { trades, isLoading, noPool, error } = usePoolTrades(market, pairKey, {
    enabled: Boolean(chain),
    // Filtering at the provider rather than after the fact: the endpoint takes
    // a minimum, so the large-print view fetches large prints instead of
    // dropping most of a page on arrival.
    minVolumeUsd: largeOnly ? LARGE_TRADE_USD : 0,
  })

  const rows = useMemo(() => trades.slice(0, MAX_ROWS), [trades])

  // The bar behind a print is its share of the largest one on screen.
  const largest = useMemo(
    () => rows.reduce((max, trade) => Math.max(max, trade.amountUsd), 0),
    [rows],
  )

  const net1h = useMemo(() => {
    const cutoff = Date.now() - 3_600_000
    let net = 0
    for (const trade of rows) {
      if (trade.ts < cutoff) continue
      net += trade.side === 'buy' ? trade.amountUsd : -trade.amountUsd
    }
    return net
  }, [rows])

  if (!chain) {
    return (
      <PaneEmpty
        icon={Receipt}
        title={t('onchainTrades.notOnChainTitle')}
        body={t('onchainTrades.notOnChainBody')}
      />
    )
  }

  if (noPool) {
    return <PaneDataUnavailable compact market={market} pairKey={pairKey} />
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-xs">
      <div className="flex shrink-0 items-center gap-1.5 pb-1.5">
        {[false, true].map((large) => (
          <button
            key={String(large)}
            type="button"
            onClick={() => setLargeOnly(large)}
            aria-pressed={large === largeOnly}
            className={cn(PICK, large === largeOnly && PICK_ON)}
          >
            {large
              ? t('onchainTrades.filterLarge', {
                  value: formatCompactUsd(LARGE_TRADE_USD),
                })
              : t('onchainTrades.filterAll')}
          </button>
        ))}
        <span className="ml-auto truncate text-muted-foreground">
          {t('onchainTrades.net1h')}{' '}
          <span
            className={cn(
              'font-mono font-medium tabular-nums',
              net1h > 0 && 'text-up',
              net1h < 0 && 'text-down',
            )}
          >
            {net1h > 0 ? '+' : net1h < 0 ? '-' : ''}
            {formatCompactUsd(Math.abs(net1h))}
          </span>
        </span>
      </div>

      {error ? (
        <div className="pt-2">
          <PaneErrorBanner venue={chain.displayName} message={error} />
        </div>
      ) : null}

      <div className={cn(GRID, 'shrink-0 pb-1', PANE_COLUMN_HEADER)}>
        <span>{t('onchainTrades.columns.side')}</span>
        <span className="text-right">{t('onchainTrades.columns.value')}</span>
        <span className="text-right">{t('onchainTrades.columns.price')}</span>
        <span className="hidden text-right @min-[21rem]/pane:block">
          {t('onchainTrades.columns.wallet')}
        </span>
        <span className="text-right">{t('onchainTrades.columns.time')}</span>
      </div>

      {/* A read that failed found nothing out, so it is not "no swaps". */}
      {rows.length === 0 && error ? null : rows.length === 0 ? (
        <PaneEmpty
          icon={Receipt}
          title={
            isLoading
              ? t('onchainTrades.loadingTitle')
              : t('onchainTrades.emptyTitle')
          }
          body={
            isLoading
              ? t('onchainTrades.loadingBody')
              : t('onchainTrades.emptyBody')
          }
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {rows.map((trade) => (
            <TradeRow
              key={trade.id}
              trade={trade}
              market={market}
              largest={largest}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function TradeRow({
  trade,
  market,
  largest,
}: {
  trade: PoolTrade
  market: string
  largest: number
}) {
  const { t } = useTranslation()
  const buy = trade.side === 'buy'
  const url = explorerTxUrl(market, trade.txHash)

  return (
    <div
      className={cn(
        GRID,
        'relative h-[22px] items-center font-mono text-xs tabular-nums',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute inset-y-px left-0 rounded-[4px]',
          buy ? 'bg-up/20' : 'bg-down/20',
        )}
        style={{
          width: `${largest > 0 ? (trade.amountUsd / largest) * 100 : 0}%`,
        }}
      />
      <span
        className={cn(
          'relative pl-1 font-sans text-[13px]',
          buy ? 'text-up' : 'text-down',
        )}
      >
        {buy ? t('onchainTrades.buy') : t('onchainTrades.sell')}
      </span>
      <span className="relative text-right">
        {formatCompactUsd(trade.amountUsd)}
      </span>
      <span className="relative truncate text-right text-foreground/70">
        {trade.priceUsd === null ? '--' : formatSwapPrice(trade.priceUsd)}
      </span>
      <span className="relative hidden justify-self-end @min-[21rem]/pane:block">
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer noopener"
            title={t('onchainTrades.openTx')}
            className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            {truncateAddress(trade.wallet, 4, 4)}
            <ExternalLink className="size-2.5 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-muted-foreground">
            {truncateAddress(trade.wallet, 4, 4)}
          </span>
        )}
      </span>
      <span className="relative text-right text-muted-foreground">
        {clockTime(trade.ts)}
      </span>
    </div>
  )
}

/** A swap price, which on a memecoin pair runs to eight leading zeros. */
function formatSwapPrice(price: number): string {
  if (price >= 1000) return price.toFixed(2)
  if (price >= 1) return price.toFixed(4)
  return price.toPrecision(4)
}
