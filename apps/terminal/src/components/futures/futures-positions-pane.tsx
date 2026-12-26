// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Open perpetual-futures positions across every connected futures account.
 *
 * A net-new surface, for the same reason the prediction one was: `positions-
 * pane` is misnamed and renders ORDERS, and a spot balance sheet has no
 * concept of a holding that can be liquidated. What a perp position needs on
 * screen is the contract, which way it leans, how big it is, what it cost,
 * where the mark is now, where it dies, and what it is up or down.
 *
 * Deliberately no live mark: a ticker subscription per open position would put
 * a socket on this pane for every row, and the venue already reports mark,
 * liquidation and unrealised PnL inside the positions payload itself. The
 * chart is one click away for a moving price.
 *
 * Closing is the one write. It goes through the guarded `placeOrder` path as a
 * reduce-only market order on the opposite side, behind a confirm dialog —
 * reduce-only is what makes a mistimed double-click harmless: the venue will
 * shrink the position and refuse to flip it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Layers, Loader2 } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Link } from '@tanstack/react-router'

import type { NormalizedPosition } from '@pairlens/market-engine/types'
import type { FuturesAccountPositions } from '@/hooks/use-futures-positions'
import { toast } from '@/lib/messages'
import { clearOrderTrouble, orderTrouble } from '@/lib/messages/order-messages'
import {
  futuresAccountName,
  useFuturesAccounts,
  useFuturesPositions,
} from '@/hooks/use-futures-positions'
import { useFuturesFundingVenues } from '@/hooks/use-funding-rates'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import { formatAmount, formatPrice } from '@/lib/format-price'
import { contractsToBase } from '@/lib/futures/ticket-math'
import { useMarketData } from '@/lib/market-data-provider'
import { perpTicker } from '@/lib/pairs'
import { joinVenueNames } from '@/components/futures/funding-scanner'
import { ConnectNotice } from '@/components/panes/connect-notice'
import { perpOrder } from '@/lib/orders/terminal-order'
import {
  PANE_ROW_BUTTON,
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
  Th,
} from '@/components/panes/pane-primitives'

export function FuturesPositionsPane() {
  const { t, i18n } = useTranslation()
  const accounts = useFuturesAccounts()
  const venues = useFuturesFundingVenues()
  const here = useOptionalChartConfig()?.market
  const { data, isPending, refetch } = useFuturesPositions(accounts)
  const [closing, setClosing] = useState<{
    result: FuturesAccountPositions
    position: NormalizedPosition
  } | null>(null)

  if (accounts.length === 0) {
    return (
      <ConnectNotice
        body={t('futuresPositions.noAccountsBody', {
          venues: joinVenueNames(
            venues.map((v) => v.label),
            i18n.language,
            'disjunction',
          ),
        })}
        connect={venues.find((v) => v.market === here)?.market}
        title={t('futuresPositions.noAccountsTitle')}
        venues={venues.map((v) => v.market)}
      />
    )
  }

  // Only while EVERY venue is still in flight. One slow exchange must not hold
  // back the rows another already answered with.
  if (isPending) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          {t('futuresPositions.loading')}
        </p>
      </div>
    )
  }

  const results = data
  const rowCount = results.reduce((n, r) => n + r.positions.length, 0)
  const errors = results.filter((r) => r.error)

  if (rowCount === 0 && errors.length === 0) {
    return (
      <PaneEmpty
        body={t('futuresPositions.emptyBody')}
        icon={Layers}
        title={t('futuresPositions.emptyTitle')}
      />
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-2">
        {errors.map((result) => (
          <PaneErrorBanner
            key={`err:${result.account.market}:${result.account.credentialId}`}
            message={result.error ?? ''}
            venue={futuresAccountName(result.account)}
          />
        ))}

        {rowCount > 0 && (
          <table className={cn('w-full', PANE_TABLE_BODY)}>
            <thead>
              <tr>
                <Th>{t('futuresPositions.colContract')}</Th>
                <Th>{t('futuresPositions.colSide')}</Th>
                <Th align="right">{t('futuresPositions.colSize')}</Th>
                <Th align="right">{t('futuresPositions.colEntry')}</Th>
                <Th align="right">{t('futuresPositions.colMark')}</Th>
                <Th align="right">{t('futuresPositions.colLiquidation')}</Th>
                <Th align="right">{t('futuresPositions.colPnl')}</Th>
                <Th align="right">{''}</Th>
              </tr>
            </thead>
            <tbody>
              {results.map((result) =>
                result.positions.map((position) => (
                  <Row
                    key={`${result.account.market}:${result.account.credentialId}:${position.pair}:${position.side}`}
                    onClose={() => setClosing({ result, position })}
                    position={position}
                    result={result}
                  />
                )),
              )}
            </tbody>
          </table>
        )}
      </div>

      <CloseDialog
        onDone={() => {
          setClosing(null)
          void refetch()
        }}
        onOpenChange={(open) => {
          if (!open) setClosing(null)
        }}
        target={closing}
      />
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

/** A number the venue did not report, rendered as absent rather than as zero. */
function num(value: number | undefined): string {
  return value != null && Number.isFinite(value) ? formatPrice(value) : '--'
}

function Row({
  result,
  position,
  onClose,
}: {
  result: FuturesAccountPositions
  position: NormalizedPosition
  onClose: () => void
}) {
  const { t } = useTranslation()
  const isLong = position.side === 'long'
  // Contract counts mean nothing on their own for a venue whose contract is a
  // fraction of the base asset, so the base equivalent rides underneath —
  // shown only when the venue's contract is NOT one unit of the base, which is
  // where the confusion actually lives.
  const contractSize = position.contractSize
  const baseEquivalent =
    contractSize != null &&
    contractSize > 0 &&
    contractSize !== 1 &&
    position.contracts > 0
      ? contractsToBase(position.contracts, contractSize)
      : null
  const pnl = position.unrealizedPnl

  return (
    <tr>
      <td
        className="max-w-56 truncate pr-3 font-sans text-[13px]"
        title={position.pair}
      >
        <Link
          className="font-medium underline-offset-4 hover:underline"
          params={{ pair: position.pair }}
          to="/pair/$pair"
        >
          {perpTicker(position.pair)}
        </Link>
        <span className="ml-1.5 text-xs text-muted-foreground">
          {result.account.venueLabel}
        </span>
        {/* A paper position must not pass for a live one on the same venue. */}
        {result.account.shared && (
          <span className="block truncate text-xs text-muted-foreground">
            {result.account.accountLabel}
          </span>
        )}
      </td>
      <td className="pr-3">
        {/* Which way it points is a word, not a gain: the money column is the
            only one on this row that takes a colour. */}
        <span className="font-sans text-[13px] font-medium">
          {isLong
            ? t('futuresPositions.sideLong')
            : t('futuresPositions.sideShort')}
          {position.leverage != null ? ` ${position.leverage}x` : ''}
        </span>
      </td>
      <td className="pr-3 text-right">
        {position.contracts}
        {baseEquivalent !== null && (
          <span className="ml-1 text-[11px] text-muted-foreground">
            ≈ {formatAmount(baseEquivalent)}
          </span>
        )}
      </td>
      <td className="pr-3 text-right">{num(position.entryPrice)}</td>
      <td className="pr-3 text-right">{num(position.markPrice)}</td>
      <td className="pr-3 text-right">{num(position.liquidationPrice)}</td>
      <td
        className={cn(
          'pr-3 text-right font-semibold',
          pnl == null ? '' : pnl > 0 ? 'text-up' : pnl < 0 ? 'text-down' : '',
        )}
      >
        {pnl != null && Number.isFinite(pnl)
          ? `${pnl > 0 ? '+' : ''}${pnl.toFixed(2)}`
          : '--'}
      </td>
      <td className="text-right">
        <button className={PANE_ROW_BUTTON} onClick={onClose} type="button">
          {t('futuresPositions.close')}
        </button>
      </td>
    </tr>
  )
}

/**
 * The close confirmation. A reduce-only market order on the opposite side,
 * sized at the full contract count — the venue clamps it to what is actually
 * open, which is what makes a stale row safe to act on.
 */
function CloseDialog({
  target,
  onOpenChange,
  onDone,
}: {
  target: {
    result: FuturesAccountPositions
    position: NormalizedPosition
  } | null
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { placeOrder } = useMarketData()
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    if (!target) return
    clearOrderTrouble()
    setSubmitting(true)
    try {
      const { account } = target.result
      const result = await placeOrder(
        perpOrder({
          market: account.market,
          pair: target.position.pair,
          side: target.position.side === 'long' ? 'sell' : 'buy',
          type: 'market',
          contracts: String(target.position.contracts),
          account: { id: account.credentialId, mode: account.mode },
          reduceOnly: true,
          // The risk guard prices a contract count, and the venue told us what
          // a contract is worth on this market. Omitting it would have the
          // guard assume 1 and read a KuCoin close of 0.001 BTC contracts as a
          // thousand times its real size.
          ...(target.position.contractSize
            ? { contractSize: target.position.contractSize }
            : {}),
        }),
      )
      if (result.success) {
        toast.success(t('futuresPositions.closeSubmitted'))
        onDone()
      } else {
        orderTrouble(
          t('terminal.trade.orderRejected'),
          result.error ?? t('common.unknownError'),
        )
      }
    } catch (err) {
      orderTrouble(t('terminal.trade.orderFailed'), String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AlertDialog onOpenChange={onOpenChange} open={target !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('futuresPositions.closeTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {target
              ? t('futuresPositions.closeBody', {
                  contracts: target.position.contracts,
                  pair: target.position.pair,
                  venue: futuresAccountName(target.result.account),
                })
              : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={submitting}
            onClick={(event) => {
              // The dialog closes itself on action; the request outlives it,
              // and the toast is what reports the outcome.
              event.preventDefault()
              void submit()
            }}
          >
            {submitting
              ? t('terminal.trade.submitting')
              : t('futuresPositions.closeConfirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
