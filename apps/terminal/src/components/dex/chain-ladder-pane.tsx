// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same asset priced on every chain, with gas folded in.
 *
 * The point of the pane is the last column. The deepest pool is routinely not
 * the best fill: Ethereum wins on impact and loses on gas below a few hundred
 * thousand dollars, and the ladder flips above that. Comparing raw quotes
 * would hide exactly that, so the ranking is on what LANDS — output value
 * minus the aggregator's own gas estimate.
 *
 * Cross-chain identity is the honest limit here, and the pane states it. There
 * is no canonical mapping from a token on one chain to "the same" token on
 * another (bridged, wrapped and native versions are different contracts), so a
 * row is only quoted where the chain's own resolver finds a pool for the
 * pair's tickers. A chain where it does not is drawn dimmed and says so rather
 * than being quietly dropped.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ListOrdered } from 'lucide-react'
import { useQueries } from '@tanstack/react-query'

import { cn } from '@pairlens/ui/lib/utils'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'
import { usePanePair } from '@pairlens/plugin-sdk'
import { isTokenAddress } from '@pairlens/shared/market-ref'
import type { SwapRouteQuote } from '@pairlens/market-engine/types'

import {
  PANE_FOOTNOTE,
  PANE_TABLE_BODY,
  PaneEmpty,
  Th,
} from '@/components/panes/pane-primitives'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { DexPaneHeader } from '@/components/dex/dex-pane-primitives'
import { fetchSwapRoute, useDexConnectors } from '@/hooks/use-swap-route'
import { useDexChains } from '@/hooks/use-dex-chains'
import { splitPairKey } from '@/lib/dex/pair-legs'
import { tokenTicker } from '@/lib/dex/token-label'
import { formatAmount, formatCompactUsd } from '@/lib/format-price'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'

/**
 * Notional the ladder is sized for. Fixed rather than typed in: a ladder is a
 * comparison, and it is only a comparison while every row is quoting the same
 * money.
 */
const LADDER_USD = 250_000
const QUOTE_STALE_MS = 60_000

/** Which columns go first as the pane narrows. The last one never does. */
const HIDE_IMPACT = 'hidden @min-[300px]/pane:table-cell'
const HIDE_GAS = 'hidden @min-[360px]/pane:table-cell'
const HIDE_PRICE = 'hidden @min-[430px]/pane:table-cell'

export function ChainLadderPane() {
  const activePair = usePanePair()
  if (!activePair) return <PanePairPicker />
  return (
    <ChainLadderPaneInner
      home={activePair.market}
      pairKey={activePair.pairKey}
    />
  )
}

type LadderRow = {
  market: string
  displayName: string
  iconUrl: string
  quote: SwapRouteQuote | null
  isLoading: boolean
  gasUsd: number | null
  /** Output value less gas, in output-token units. The ranking number. */
  netOut: number | null
}

function ChainLadderPaneInner({
  pairKey,
  home,
}: {
  pairKey: string
  /** The chain the pair was opened on: the only one its contract exists on. */
  home: string
}) {
  const { t } = useTranslation()
  const chains = useDexChains()
  const connectors = useDexConnectors()
  const legs = splitPairKey(pairKey)
  const base = legs?.base ?? ''
  const token = useDisplayTokenByAddress(
    isTokenAddress(base) ? base : undefined,
  )
  // A token opened from a list has its contract in the key, not its name.
  const ticker = tokenTicker(base, token)
  const baseLabel = ticker.label
  const connected = useMemo(
    () => chains.filter((chain) => chain.connected),
    [chains],
  )
  // Each chain quotes the pair against ITS OWN stable leg: the same base
  // ticker on Base and on BNB Chain is quoted in USDC and USDT respectively,
  // and forcing one quote symbol everywhere would simply fail to resolve on
  // half the ladder.
  const results = useQueries({
    queries: connected.map((chain) => {
      // A contract is one chain's own. Every other chain is asked for the
      // token by its ticker, and one nobody has a name for is not asked.
      const asset =
        !isTokenAddress(base) || chain.market === home
          ? base
          : token
            ? baseLabel
            : ''
      const pair = asset ? `${asset}-${chain.quoteSymbol}` : null
      const plugin = connectors.get(chain.market) ?? null
      return {
        queryKey: ['chain-ladder-quote', chain.market, pair, LADDER_USD],
        queryFn: async () =>
          fetchSwapRoute(plugin, {
            market: chain.market,
            pairKey: pair,
            side: 'buy' as const,
            // The probe is in quote units, and every chain's quote leg is its
            // canonical USD stable, so the notional is the size.
            size: LADDER_USD,
          }),
        enabled: Boolean(plugin && pair),
        staleTime: QUOTE_STALE_MS,
        gcTime: 5 * 60_000,
        retry: false,
        refetchOnWindowFocus: false,
      }
    }),
  })

  const rows = useMemo<Array<LadderRow>>(() => {
    return connected.map((chain, index) => {
      const result = results[index]
      const quote = result?.data ?? null
      const gasUsd = quote?.gasUsd ?? null
      // Gas is priced in USD and the output in tokens, so it converts through
      // the quote's own execution price before it can be subtracted.
      const gasInOutput =
        gasUsd !== null && quote && quote.amountIn > 0
          ? gasUsd * (quote.amountOut / quote.amountIn)
          : 0
      return {
        market: chain.market,
        displayName: chain.displayName,
        iconUrl: chain.iconUrl,
        quote,
        isLoading: Boolean(result?.isPending && result.fetchStatus !== 'idle'),
        gasUsd,
        netOut: quote ? quote.amountOut - gasInOutput : null,
      }
    })
  }, [connected, results])

  const best = useMemo(() => {
    let bestRow: LadderRow | null = null
    for (const row of rows) {
      if (row.netOut === null) continue
      if (!bestRow || row.netOut > bestRow.netOut!) bestRow = row
    }
    return bestRow
  }, [rows])

  const sorted = useMemo(() => {
    return rows.slice().sort((a, b) => {
      if (a.netOut === null && b.netOut === null) return 0
      if (a.netOut === null) return 1
      if (b.netOut === null) return -1
      return b.netOut - a.netOut
    })
  }, [rows])

  if (!legs) {
    return (
      <PaneEmpty
        icon={ListOrdered}
        title={t('chainLadder.noPairTitle')}
        body={t('chainLadder.noPairBody')}
      />
    )
  }

  if (connected.length === 0) {
    return (
      <PaneEmpty
        icon={ListOrdered}
        title={t('chainLadder.noChainsTitle')}
        body={t('chainLadder.noChainsBody')}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The asset and the notional. The reasoning the subtitle used to carry
          is the footnote's job, and saying it twice on a pane this narrow cost
          a row the ladder wanted. */}
      <DexPaneHeader
        subtitle={
          <>
            {baseLabel}
            <span className="ml-2">
              {t('chainLadder.sizedFor', {
                value: formatCompactUsd(LADDER_USD),
              })}
            </span>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto">
        <table className={cn('w-full', PANE_TABLE_BODY)}>
          {/* `bg-card`: the header band scrolls over the column's own surface,
              which is no longer the board background. */}
          <thead className="sticky top-0 z-10 bg-card">
            <tr>
              <Th>{t('chainLadder.columns.chain')}</Th>
              <Th align="right" className={HIDE_PRICE}>
                {t('chainLadder.columns.price')}
              </Th>
              <Th align="right" className={HIDE_IMPACT}>
                {t('chainLadder.columns.impact')}
              </Th>
              <Th align="right" className={HIDE_GAS}>
                {t('chainLadder.columns.gas')}
              </Th>
              <Th align="right" className="whitespace-nowrap">
                {t('chainLadder.columns.youReceive')}
              </Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <LadderRowView
                key={row.market}
                row={row}
                isBest={best?.market === row.market}
                bestNetOut={best?.netOut ?? null}
                baseSymbol={baseLabel}
              />
            ))}
          </tbody>
        </table>
      </div>

      <p className={cn('shrink-0 pt-2 leading-relaxed', PANE_FOOTNOTE)}>
        {t('chainLadder.footnote')}
      </p>
    </div>
  )
}

function LadderRowView({
  row,
  isBest,
  bestNetOut,
  baseSymbol,
}: {
  row: LadderRow
  isBest: boolean
  bestNetOut: number | null
  baseSymbol: string
}) {
  const { t } = useTranslation()
  const quote = row.quote

  if (!quote) {
    return (
      <tr className="h-10! text-muted-foreground">
        <td className="w-full max-w-0 pr-3 font-sans text-[13px]">
          <span className="flex items-center gap-2">
            <img src={row.iconUrl} alt="" className="size-5 rounded-full" />
            <span className="truncate">{row.displayName}</span>
          </span>
        </td>
        <td className="text-right font-sans whitespace-nowrap" colSpan={4}>
          {row.isLoading ? (
            <Skeleton className="ml-auto h-3 w-16" />
          ) : (
            t('chainLadder.notFound', { asset: baseSymbol })
          )}
        </td>
      </tr>
    )
  }

  // Distance from the best fill, in basis points of what lands.
  const bps =
    bestNetOut !== null && bestNetOut > 0 && row.netOut !== null
      ? ((row.netOut - bestNetOut) / bestNetOut) * 10_000
      : null

  return (
    <tr className="h-10! hover:bg-well">
      <td className="w-full max-w-0 pr-3 font-sans text-[13px]">
        <span className="flex items-center gap-2">
          <img src={row.iconUrl} alt="" className="size-5 rounded-full" />
          <span className="truncate">{row.displayName}</span>
        </span>
      </td>
      <td className={cn('pr-3 text-right', HIDE_PRICE)}>
        {quote.executionPrice && quote.executionPrice > 0
          ? formatAmount(1 / quote.executionPrice)
          : '--'}
      </td>
      <td className={cn('pr-3 text-right text-muted-foreground', HIDE_IMPACT)}>
        {quote.priceImpact === null
          ? '--'
          : `${(quote.priceImpact * 100).toFixed(2)}%`}
      </td>
      <td className={cn('pr-3 text-right text-muted-foreground', HIDE_GAS)}>
        {row.gasUsd === null ? '--' : formatCompactUsd(row.gasUsd)}
      </td>
      <td className="text-right">
        <span className={cn('block', isBest && 'font-semibold')}>
          {row.netOut === null ? '--' : formatAmount(row.netOut)}
        </span>
        <span
          className={cn(
            'block font-sans',
            isBest ? 'font-medium' : 'text-muted-foreground',
          )}
        >
          {isBest
            ? t('chainLadder.best')
            : bps === null
              ? ''
              : t('chainLadder.versusBest', { bps: bps.toFixed(1) })}
        </span>
      </td>
    </tr>
  )
}
