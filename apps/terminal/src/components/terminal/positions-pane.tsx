// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { ListOrdered, Loader2, Receipt, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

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
import { cn } from '@pairlens/ui/lib/utils'

import { PICK, PICK_ON } from '@/components/chrome/picks'
import { FuturesPositionsPane } from '@/components/futures/futures-positions-pane'
import { PaneHeaderSlot } from '@/components/layout/pane-header-slot'
import { ConnectNotice } from '@/components/panes/connect-notice'
import {
  PANE_COLUMN_HEADER,
  PANE_ROW_BUTTON,
  PANE_TABLE_BODY,
  PaneEmpty,
  Th,
} from '@/components/panes/pane-primitives'
import { WalletSelector } from '@/components/terminal/wallet-selector'
import { registerFillPanel } from '@/lib/trading/reveal-fill'
import { useMarketData } from '@/lib/market-data-provider'
import { usePanePair, usePaneWallet } from '@/lib/layout/pane-context'
import { orderTrouble } from '@/lib/messages/order-messages'
import { isPerpPairKey } from '@/lib/pairs'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useFuturesAccounts } from '@/hooks/use-futures-positions'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'
import {
  getOrderEvents,
  subscribeOrderEvents,
} from '@/stores/order-events-store'

type OrderUpdateEvent = {
  market: string
  instId: string
  ordId: string
  clOrdId: string
  side: string
  ordType: string
  sz: string
  px: string
  fillSz: string
  avgPx: string
  state: 'live' | 'filled' | 'canceled' | 'partially_filled'
  fee: string
  feeCcy: string
  uTime: string
  cTime: string
  triggerOrder?: boolean
  triggerPx?: string
}

// Order events are capped at 100 in the store

type View = 'positions' | 'orders' | 'fills' | 'balances'
const VIEWS: ReadonlyArray<View> = ['positions', 'orders', 'fills', 'balances']
const SPOT_VIEWS: ReadonlyArray<View> = ['orders', 'fills', 'balances']

/**
 * Which list this pane shows. It lives in the pane's header row, at the far
 * end: under the title, or beside the cell's own tabs, it would be a second row
 * of tabs that look exactly like the first.
 */
function ViewPicks({
  view,
  views,
  counts,
  onChange,
}: {
  view: View
  views: ReadonlyArray<View>
  counts: Record<View, number>
  onChange: (view: View) => void
}) {
  const { t } = useTranslation()
  return (
    <PaneHeaderSlot>
      <div className="flex gap-0.5" role="tablist">
        {views.map((id) => (
          <button
            aria-selected={id === view}
            className={cn(PICK, 'h-6 px-2 text-xs', id === view && PICK_ON)}
            key={id}
            onClick={() => onChange(id)}
            role="tab"
            type="button"
          >
            {t(`positions.${id}`)}
            {counts[id] > 0 && (
              <span className="font-normal text-muted-foreground tabular-nums">
                {counts[id]}
              </span>
            )}
          </button>
        ))}
      </div>
    </PaneHeaderSlot>
  )
}

function TableHeader({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  )
}

/**
 * The shared `Th` with the container query two columns need: status and time
 * fold away once the pane is narrower than the row they belong to.
 */
function ThWide({
  children,
  align = 'left',
}: {
  children: React.ReactNode
  align?: 'left' | 'right'
}) {
  return (
    <th
      className={cn(
        'hidden h-6 pr-3 align-top last:pr-0 @sm/pane:table-cell',
        PANE_COLUMN_HEADER,
        align === 'right' ? 'text-right' : 'text-left',
      )}
    >
      {children}
    </th>
  )
}

function SideBadge({ side }: { side: string }) {
  const { t } = useTranslation()
  const isBuy = side.toLowerCase() === 'buy'
  return (
    <span
      className={cn(
        'font-sans text-[13px] font-medium',
        isBuy ? 'text-up' : 'text-down',
      )}
    >
      {isBuy ? t('positions.buy') : t('positions.sell')}
    </span>
  )
}

function StatusBadge({
  state,
  t,
}: {
  state: string
  t: (k: string) => string
}) {
  const label =
    state === 'live'
      ? t('positions.live')
      : state === 'partially_filled'
        ? t('positions.partiallyFilled')
        : state === 'filled'
          ? t('positions.filled')
          : state === 'canceled'
            ? t('positions.canceled')
            : state
  const settled = state === 'filled' || state === 'canceled'
  return (
    <span
      className={cn(
        'font-sans text-[13px]',
        settled && 'text-muted-foreground',
      )}
    >
      {label}
    </span>
  )
}

function formatPair(instId: string): string {
  const i = instId.indexOf('-')
  return i === -1 ? instId : instId.slice(0, i) + '/' + instId.slice(i + 1)
}

function relativeTime(ts: string): string {
  const ms = Number(ts)
  if (!ms) return ''
  const diff = Date.now() - ms
  if (diff < 60_000) return '<1m'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  return `${Math.floor(diff / 86_400_000)}d`
}

function CancelButton({
  market,
  orderId,
  pair,
  side,
  onCancel,
}: {
  market: string
  orderId: string
  pair: string
  side: string
  onCancel: (market: string, orderId: string, pair: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const handleConfirm = async () => {
    setConfirmOpen(false)
    setLoading(true)
    try {
      await onCancel(market, orderId, pair)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setConfirmOpen(true)}
        disabled={loading}
        className={PANE_ROW_BUTTON}
        type="button"
      >
        {loading ? (
          <Loader2 className="size-3 animate-spin" />
        ) : (
          t('common.cancel')
        )}
      </button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('positions.cancelOrderTitle')}
            </AlertDialogTitle>
            {/* The side rides in as a translated word, not `.toLowerCase()` on
                an English literal: "buy"/"sell" have no lowercase form to
                borrow in ja/ko/zh, and German capitalises the noun. */}
            <AlertDialogDescription>
              {t('positions.cancelOrderBody', {
                side:
                  side.toLowerCase() === 'buy'
                    ? t('positions.sideBuy')
                    : t('positions.sideSell'),
                pair: pair.replace('-', '/'),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('positions.keepOrder')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm} variant="destructive">
              {t('positions.cancelOrder')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function PositionsPane() {
  const { t } = useTranslation()
  const { cancelOrder: cancelMarketOrder } = useMarketData()
  const wallet = usePaneWallet()
  const hasWallet = !!wallet
  const { markets } = useAvailableMarkets()
  const venues = useMemo(
    () =>
      markets
        .filter((m) => m.assetClasses.includes('crypto-spot'))
        .map((m) => m.value),
    [markets],
  )

  // Order events from exchange (REST backfill + private WS updates).
  // Managed by MarketDataProvider — just read from the store here.
  const orderEvents = useSyncExternalStore(
    subscribeOrderEvents,
    getOrderEvents,
    getOrderEvents,
  )
  const { holdings, totalValue, currencySymbol } = usePortfolioValue(
    wallet?.walletId,
  )

  // Partition into open orders vs fills — keyed on the store snapshot so it
  // only recomputes when order events actually change, not on every render.
  const { sortedOrders, fills } = useMemo(() => {
    const openOrders = new Map<string, OrderUpdateEvent>()
    const fillEntries: Array<OrderUpdateEvent> = []
    for (const e of orderEvents) {
      const entry: OrderUpdateEvent = {
        market: e.market,
        instId: e.pair,
        ordId: e.orderId,
        clOrdId: '',
        side: e.side,
        ordType: e.type,
        sz: e.size,
        px: e.price,
        fillSz: e.fillSize,
        avgPx: e.avgPrice,
        state:
          e.status === 'filled'
            ? 'filled'
            : e.status === 'cancelled'
              ? 'canceled'
              : e.status === 'partially_filled'
                ? 'partially_filled'
                : 'live',
        fee: e.fee,
        feeCcy: e.feeCcy,
        uTime: String(e.ts),
        cTime: String(e.ts),
        triggerOrder: e.triggerOrder,
        triggerPx: e.triggerPrice,
      }
      if (e.status === 'filled') {
        fillEntries.push(entry)
      } else if (e.status === 'live' || e.status === 'partially_filled') {
        openOrders.set(e.orderId, entry)
      }
    }
    return {
      sortedOrders: Array.from(openOrders.values()).sort(
        (a, b) => Number(b.cTime) - Number(a.cTime),
      ),
      fills: fillEntries,
    }
  }, [orderEvents])

  const handleCancel = useCallback(
    async (market: string, orderId: string, pair: string) => {
      const result = await cancelMarketOrder(market, orderId, pair).catch(
        (err: unknown) => ({
          success: false,
          error: err instanceof Error ? err.message : String(err),
        }),
      )
      if (!result.success) {
        orderTrouble(t('copilot.cancelFailed'), result.error)
      }
    },
    [cancelMarketOrder, t],
  )

  // Spot has no positions to speak of, only what you hold and what is working.
  // One key can open both a spot and a futures account, so having the tab does
  // not make it the first thing to see: beside a spot chart that is the orders.
  const futures = useFuturesAccounts()
  const views = futures.length > 0 ? VIEWS : SPOT_VIEWS
  const pair = usePanePair()
  const first = pair && isPerpPairKey(pair.pairKey) ? views[0] : 'orders'
  const [picked, setView] = useState<View | null>(null)
  const view = picked && views.includes(picked) ? picked : first

  // "See the fill" on the order's receipt lands here.
  useEffect(() => registerFillPanel(() => setView('fills')), [])

  const hasKeys = useCredentialsStore((s) => s.credentials.length > 0)
  const hasWallets = useWalletsStore((s) => s.wallets.length > 0)
  const loaded = useCredentialsStore((s) => s.loaded)

  if (loaded && !hasKeys && !hasWallets) {
    return (
      <ConnectNotice
        body={t('positions.connectBody')}
        title={t('positions.connectTitle')}
        venues={venues}
      />
    )
  }

  // Several accounts and none picked yet: the choice is right here.
  const accountPick = pair ? (
    <WalletSelector className="bg-well" leads={false} market={pair.market} />
  ) : undefined

  return (
    <div className="flex h-full flex-col">
      <ViewPicks
        counts={{
          positions: 0,
          orders: sortedOrders.length,
          fills: fills.length,
          balances: holdings.length,
        }}
        onChange={setView}
        view={view}
        views={views}
      />

      <div className="min-h-0 flex-1 overflow-hidden">
        {/* Positions tab */}
        {view === 'positions' && <FuturesPositionsPane />}

        {/* Orders tab */}
        {view === 'orders' && (
          <div className="h-full overflow-auto">
            {!hasWallet ? (
              <PaneEmpty
                icon={ListOrdered}
                action={accountPick}
                title={t('positions.pickAccountOrders')}
              />
            ) : sortedOrders.length === 0 ? (
              <PaneEmpty icon={ListOrdered} title={t('positions.noOrders')} />
            ) : (
              <table className={cn('w-full', PANE_TABLE_BODY)}>
                <TableHeader>
                  <Th>{t('positions.side')}</Th>
                  <Th>{t('positions.pair')}</Th>
                  <Th>{t('positions.type')}</Th>
                  <Th align="right">{t('positions.price')}</Th>
                  <Th align="right">{t('positions.size')}</Th>
                  <ThWide>{t('positions.status')}</ThWide>
                  <Th align="right">{t('positions.time')}</Th>
                  {/* The cancel column: a button per row, no name. */}
                  <th className="h-6" />
                </TableHeader>
                <tbody>
                  {sortedOrders.map((order) => {
                    const fillProgress =
                      order.state === 'partially_filled' && Number(order.sz) > 0
                        ? Number(order.fillSz) / Number(order.sz)
                        : 0
                    return (
                      <tr key={order.ordId}>
                        <td className="pr-3">
                          <SideBadge side={order.side} />
                        </td>
                        <td className="pr-3">{formatPair(order.instId)}</td>
                        <td className="pr-3 font-sans text-[13px] capitalize text-muted-foreground">
                          {order.triggerOrder
                            ? `${order.ordType} (trigger)`
                            : order.ordType}
                        </td>
                        <td className="pr-3 text-right">
                          {order.px ||
                            (order.triggerPx ? `@${order.triggerPx}` : '-')}
                        </td>
                        <td className="pr-3 text-right">
                          <span>{order.sz}</span>
                          {fillProgress > 0 && (
                            <div className="mt-0.5 h-0.5 w-full rounded-full bg-well">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{
                                  width: `${Math.min(fillProgress * 100, 100)}%`,
                                }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="hidden pr-3 @sm/pane:table-cell">
                          <StatusBadge state={order.state} t={t} />
                        </td>
                        <td className="pr-3 text-right text-muted-foreground">
                          {relativeTime(order.cTime)}
                        </td>
                        <td className="text-right">
                          <CancelButton
                            market={order.market}
                            orderId={order.ordId}
                            pair={order.instId}
                            side={order.side}
                            onCancel={handleCancel}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Fills tab */}
        {view === 'fills' && (
          <div className="h-full overflow-auto">
            {!hasWallet ? (
              <PaneEmpty
                icon={Receipt}
                action={accountPick}
                title={t('positions.pickAccountFills')}
              />
            ) : fills.length === 0 ? (
              <PaneEmpty icon={Receipt} title={t('positions.noFills')} />
            ) : (
              <table className={cn('w-full', PANE_TABLE_BODY)}>
                <TableHeader>
                  <Th>{t('positions.side')}</Th>
                  <Th>{t('positions.pair')}</Th>
                  <Th align="right">{t('positions.price')}</Th>
                  <Th align="right">{t('positions.size')}</Th>
                  <Th align="right">{t('positions.fee')}</Th>
                  <ThWide align="right">{t('positions.time')}</ThWide>
                </TableHeader>
                <tbody>
                  {fills.map((fill) => (
                    <tr key={fill.ordId}>
                      <td className="pr-3">
                        <SideBadge side={fill.side} />
                      </td>
                      <td className="pr-3">{formatPair(fill.instId)}</td>
                      <td className="pr-3 text-right">
                        {fill.avgPx || fill.px || '-'}
                      </td>
                      <td className="pr-3 text-right">
                        {fill.fillSz || fill.sz}
                      </td>
                      <td className="pr-3 text-right text-muted-foreground">
                        {fill.fee ? `${fill.fee} ${fill.feeCcy}` : '-'}
                      </td>
                      <td className="hidden pr-3 text-right text-muted-foreground @sm/pane:table-cell">
                        {relativeTime(fill.uTime)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Balances tab */}
        {view === 'balances' && (
          <div className="h-full overflow-auto">
            {!hasWallet ? (
              <PaneEmpty
                icon={Wallet}
                action={accountPick}
                title={t('positions.pickAccountBalances')}
              />
            ) : holdings.length === 0 ? (
              <PaneEmpty
                icon={Wallet}
                title={t('positions.noBalances', 'No balance data')}
              />
            ) : (
              <>
                {totalValue > 0 && (
                  <div className="mb-2 flex flex-col gap-0.5">
                    <span className={PANE_COLUMN_HEADER}>
                      {t('positions.total', 'Total')}
                    </span>
                    <span className="font-display text-2xl leading-none font-semibold tracking-[-0.045em] tabular-nums">
                      {currencySymbol}
                      {totalValue >= 1_000
                        ? totalValue.toLocaleString(undefined, {
                            maximumFractionDigits: 2,
                          })
                        : totalValue.toFixed(2)}
                    </span>
                  </div>
                )}
                <table className={cn('w-full', PANE_TABLE_BODY)}>
                  <TableHeader>
                    <Th>{t('positions.asset', 'Asset')}</Th>
                    <Th align="right">{t('positions.total', 'Total')}</Th>
                    <Th align="right">{currencySymbol}</Th>
                  </TableHeader>
                  <tbody>
                    {holdings.map((h) => (
                      <tr key={h.currency}>
                        <td className="pr-3 font-sans text-[13px] font-medium">
                          {h.currency}
                        </td>
                        <td className="pr-3 text-right text-muted-foreground">
                          {h.amount >= 1
                            ? h.amount.toFixed(4)
                            : h.amount.toPrecision(4)}
                        </td>
                        <td className="pr-3 text-right text-foreground">
                          {h.value != null
                            ? `${currencySymbol}${h.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                            : '--'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
