// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * P&L, full screen: the Discover card's number with its window, the guardrail
 * it feeds, the orders behind it and what every account holds.
 *
 * ## What this number actually is
 *
 * `dailyPnl` is the risk store's running total for the CURRENT reset window,
 * fed by `PositionLedger.applyFill` on live order updates. That ledger is
 * session-scoped and average-cost: it realises a round trip it watched happen
 * and nothing else, so coins bought before this session sell for zero rather
 * than for an invented profit. Fees are not deducted. This screen says all of
 * that at its end, because a P&L figure with an unstated definition is worse
 * than no P&L figure, and because the same number is what the daily-loss
 * guardrail locks against, so the two must never be able to disagree.
 *
 * It is a PERCENT, and there is no per-trade P&L to break it down into: the
 * ledger keeps a cost basis per pair, not a realised total per order. So the
 * list of trades says what each one was worth, never what it earned.
 *
 * ## Prices without a ticker per asset
 *
 * Holdings are valued from one public snapshot a minute (`useValuedAccounts`),
 * never from a stream per asset: no screen but the chart, the price and the
 * book may repaint on a tick. When a price is missing the row shows its amount
 * and no value, which is what "we do not know" looks like.
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { priceEms } from '../lib/price-width'
import { useValuedAccounts } from '../lib/use-valued-accounts'
import { useMobileActions } from '../mobile-focus-context'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { BLOCK_TITLE, BlockHead } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import type { Account } from '@/lib/accounts/account-values'
import type { OrderEvent } from '@/stores/order-events-store'
import type { MobileOverlay } from '../mobile-focus-context'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { useRiskConfigStore } from '@/stores/risk-config-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import {
  getOrderEvents,
  subscribeOrderEvents,
} from '@/stores/order-events-store'
import { useWalletsStore } from '@/stores/wallets-store'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { holdingAmount, money } from '@/lib/accounts/account-money'
import { venueName } from '@/components/accounts/account-look'
import { formatOrderAmount } from '@/lib/format-price'
import { windowLeft } from '@/lib/risk/window-left'
import { USD_PEGGED } from '@/lib/risk/position-size'

/** What happens at the end of the bar, in the settings bar's own words. */
const BREACH_ACTION_KEY: Record<string, string> = {
  block_all: 'settings.risk.stopsAll',
  block_buys: 'settings.risk.stopsBuys',
  warn: 'settings.risk.warnsHere',
  off: 'settings.risk.actionOff',
}

/** As many orders as fit a thumb's flick; the desktop has the whole history. */
const TRADES_SHOWN = 8

export default memo(function PnlScreen({
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'pnl' }>
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { pushOverlay } = useMobileActions()

  // The whole risk store: every field read here changes on a fill or on a
  // settings edit, never on a tick.
  const risk = useRiskConfigStore()
  const orders = useSyncExternalStore(
    subscribeOrderEvents,
    getOrderEvents,
    getOrderEvents,
  )
  const credentials = useCredentialsStore((s) => s.credentials)
  const credentialsSealed = useCredentialsStore((s) => s.sealed)
  const credentialsLoaded = useCredentialsStore((s) => s.loaded)
  const loadCredentials = useCredentialsStore((s) => s.load)
  const wallets = useWalletsStore((s) => s.wallets)
  const walletsSealed = useWalletsStore((s) => s.sealed)
  const walletsLoaded = useWalletsStore((s) => s.loaded)
  const loadWallets = useWalletsStore((s) => s.load)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const { real, paper, rate, currency, symbol } = useValuedAccounts()

  // Same boot the sibling account surfaces do: free-riding on the provider's
  // startup load would paint "nothing connected" during the keychain read.
  useEffect(() => {
    void loadCredentials()
    void loadWallets()
  }, [loadCredentials, loadWallets])
  // The canonical market id → display name map, the same one the context bar
  // names the focused venue with.
  const { markets } = useAvailableMarkets()

  const openRiskSettings = useCallback(
    () => pushOverlay({ kind: 'settings', section: 'risk' }),
    [pushOverlay],
  )
  const openConnect = useCallback(
    () => pushOverlay({ kind: 'connect' }),
    [pushOverlay],
  )

  const venueLabel = useCallback(
    (market: string) =>
      markets.find((m) => m.value === market)?.label ?? market.toUpperCase(),
    [markets],
  )
  // The orders the window counted, which are the live ones that filled.
  const trades = useMemo(
    () =>
      orders
        .filter(
          (order) =>
            order.mode === 'live' &&
            order.status === 'filled' &&
            order.ts >= risk.windowStart,
        )
        .slice(0, TRADES_SHOWN),
    [orders, risk.windowStart],
  )

  // Paper is worked out the same way and never added to anything.
  const groups = [...real, ...paper].filter(
    (account) => account.holdings.length > 0,
  )
  const total = real.reduce((sum, account) => sum + account.usd, 0)
  const largestOf = (accounts: Array<Account>) =>
    Math.max(
      0,
      ...accounts.flatMap((account) =>
        account.holdings.map((holding) => holding.usd ?? 0),
      ),
    )
  const largest = { real: largestOf(real), paper: largestOf(paper) }
  const anyUnpriced = real.some((account) =>
    account.holdings.some((holding) => holding.usd === null),
  )

  // Sealed ≠ empty: a locked vault still HOLDS accounts, and reporting them
  // as absent invites the user to re-enter keys they already stored.
  const vaultSealed = credentialsSealed || walletsSealed
  const nothingConnected =
    !vaultSealed &&
    credentialsLoaded &&
    walletsLoaded &&
    credentials.length === 0 &&
    wallets.length === 0
  const locked = risk.ordersLocked || risk.buyOrdersLocked

  const { dailyPnl } = risk
  const figure = `${dailyPnl > 0 ? '+' : ''}${dailyPnl.toLocaleString(
    i18n.language,
    { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  )}%`

  return (
    <FullScreenOverlay onBack={onClose} title={t('mobile.panels.pnlToday')}>
      <div className="px-4 pb-2">
        <p
          className={cn(
            '-ml-[0.05em] font-display leading-[0.8] font-bold tracking-[-0.075em] whitespace-nowrap tabular-nums',
            dailyPnl > 0 && 'text-up',
            dailyPnl < 0 && 'text-down',
          )}
          style={{
            fontSize: `min(122px, calc((min(100vw, 480px) - 24px) / ${priceEms(figure)}))`,
            paddingTop: 10,
          }}
        >
          {figure}
        </p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-0.5 text-[15px] leading-snug text-quiet">
          <span>
            {t('mobile.pnl.windowSince', {
              time: timeOf(risk.windowStart, i18n.language),
            })}
          </span>
          <span>
            {t('mobile.pnl.tradesCount', { count: risk.dailyTradeCount })}
          </span>
          <span>
            {t('settings.risk.timeRemaining', {
              time: windowLeft(risk.windowStart, risk.resetInterval),
            })}
          </span>
        </p>

        {locked ? (
          <div
            className="mt-4 flex items-start gap-3 rounded-[20px] bg-solid px-4 py-[15px] text-solid-foreground"
            role="status"
          >
            <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span className="min-w-0 text-[15px] leading-snug">
              <b className="block font-semibold">
                {risk.ordersLocked
                  ? t('settings.risk.lockBanner')
                  : t('settings.risk.lockBannerBuys')}
              </b>
              <span className="mt-1 block text-sm opacity-80">
                {t('mobile.pnl.lockedHint')}
              </span>
            </span>
          </div>
        ) : null}

        <section className="mt-[18px] rounded-[20px] bg-card px-4 pt-[17px] pb-[15px]">
          <BlockHead
            more={t('mobile.pnl.riskSettings')}
            onMore={openRiskSettings}
            title={t('mobile.pnl.guardrailLabel')}
          />
          {risk.maxDailyLoss > 0 ? (
            <LossBar
              action={t(
                BREACH_ACTION_KEY[risk.dailyLossAction] ??
                  'settings.risk.actionOff',
              )}
              limit={risk.maxDailyLoss}
              lost={Math.max(0, -dailyPnl)}
            />
          ) : (
            <p className="mt-2.5 text-[15px] leading-normal text-pretty text-quiet">
              {t('mobile.pnl.noLimit')}
            </p>
          )}
        </section>

        {trades.length > 0 ? (
          <section className="mt-5">
            <h3 className={BLOCK_TITLE}>{t('mobile.pnl.tradesLabel')}</h3>
            <ul className="mt-0.5">
              {trades.map((order) => (
                <TradeRow
                  key={order.orderId}
                  order={order}
                  venue={venueLabel(order.market)}
                />
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-5">
          <div className="flex items-end justify-between gap-3">
            <h3 className={BLOCK_TITLE}>{t('mobile.pnl.holdingsLabel')}</h3>
            {rate !== null && total > 0 ? (
              <span className="shrink-0 pb-0.5 font-mono text-[15px] font-medium tabular-nums">
                {money(symbol, total * rate)}
              </span>
            ) : null}
          </div>

          {/* Data first, invitation second: a balance the app is holding must
              never be hidden behind "nothing connected yet". */}
          {groups.length > 0 ? (
            <>
              {groups.map((account) => (
                <AccountHoldings
                  account={account}
                  key={account.id}
                  largest={account.paper ? largest.paper : largest.real}
                  rate={rate}
                  symbol={symbol}
                />
              ))}
              <p className="mt-3 text-[13px] leading-normal text-quiet">
                {rate === null
                  ? t('mobile.pnl.noFxRate', { currency })
                  : anyUnpriced
                    ? t('mobile.pnl.someUnpriced')
                    : t('mobile.pnl.pricedFrom')}
              </p>
            </>
          ) : vaultSealed ? (
            <div className="-mt-3">
              <ScreenNote
                action={t('security.vault.sealedBannerAction')}
                body={t('accounts.vaultSealedBody')}
                onAction={() => setUnlockOpen(true)}
                size="small"
                title={t('mobile.accounts.sealedTitle')}
              />
            </div>
          ) : nothingConnected ? (
            <div className="-mt-3">
              <ScreenNote
                action={t('accounts.connect')}
                body={t('mobile.pnl.connectBody')}
                onAction={openConnect}
                size="small"
                title={t('mobile.pnl.connectTitle')}
              />
            </div>
          ) : (
            <p className="mt-2 text-[15px] leading-normal text-pretty text-quiet">
              {t('mobile.pnl.noPositionsBody')}
            </p>
          )}
        </section>

        <p className="mt-6 text-[13px] leading-normal text-pretty text-quiet">
          {t('mobile.pnl.explainer')}
        </p>
      </div>
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </FullScreenOverlay>
  )
})

/**
 * What the day has cost against what it may cost. The bar fills towards the
 * cream end, which is where orders stop.
 */
function LossBar({
  lost,
  limit,
  action,
}: {
  lost: number
  limit: number
  action: string
}) {
  const { t, i18n } = useTranslation()
  const share = Math.min(100, (lost / limit) * 100)
  const used = lost.toLocaleString(i18n.language, { maximumFractionDigits: 2 })
  return (
    <>
      <div className="relative mt-3.5 h-[34px] overflow-hidden rounded-chip bg-well">
        <i
          aria-hidden
          className="absolute inset-y-0 left-0 bg-down-fill transition-[width] duration-500 ease-settle motion-reduce:transition-none"
          style={{ width: `${share.toFixed(1)}%` }}
        />
        {lost > 0 ? null : (
          <i
            aria-hidden
            className="absolute inset-y-0 left-0 w-1.5 bg-primary"
          />
        )}
        <i aria-hidden className="absolute inset-y-0 right-0 w-1.5 bg-solid" />
      </div>
      <p className="mt-2.5 flex justify-between gap-3 text-sm leading-snug">
        <span className="font-semibold">
          {lost > 0
            ? t('mobile.pnl.guardrailUsed', { used, cap: limit })
            : t('mobile.pnl.guardrailUnused', { cap: limit })}
        </span>
        <span className="text-right text-quiet">{action}</span>
      </p>
    </>
  )
}

/** One order that filled: what, when, where, and what it was worth. */
function TradeRow({ order, venue }: { order: OrderEvent; venue: string }) {
  const { t, i18n } = useTranslation()
  const { name } = useInstrumentName(order.pair, order.market)
  const [base = '', quote = ''] = order.pair.split('-')
  const size = Number(order.fillSize || order.size)
  const price = Number(order.avgPrice || order.price)
  const worth = size * price
  return (
    <li className="flex h-[54px] items-center gap-3">
      <PairAvatar
        base={base}
        className="size-8"
        market={order.market}
        size="md"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15.5px] leading-tight font-medium">
          {t(
            order.side === 'sell'
              ? 'messages.fill.sold'
              : 'messages.fill.bought',
            {
              amount: `${formatOrderAmount(size, i18n.language)} ${name.split('-')[0]}`,
            },
          )}
        </span>
        <span className="mt-0.5 block truncate text-[13px] leading-tight text-quiet">
          {`${timeOf(order.ts, i18n.language)}, ${venue}`}
        </span>
      </span>
      <span className="shrink-0 font-mono text-[15px] font-medium tabular-nums">
        {worth > 0
          ? `${worth.toLocaleString(i18n.language, { maximumFractionDigits: worth < 1 ? 6 : 2 })} ${quote}`
          : '--'}
      </span>
    </li>
  )
}

/** The colour of the kind of account, the one its card has on Accounts. */
const BAR: Record<Account['kind'], string> = {
  exchange: 'bg-field-gold',
  wallet: 'bg-field-iris',
  broker: 'bg-field-green',
}

function AccountHoldings({
  account,
  rate,
  symbol,
  largest,
}: {
  account: Account
  rate: number | null
  symbol: string
  /** The dollars that fill a bar, over every account: the bars compare. */
  largest: number
}) {
  const { t } = useTranslation()
  const venue = venueName(account.kind, account.venue)
  // A `~` marks a total some holdings could not join: a floor, not the
  // account's value.
  const partial = account.holdings.some((holding) => holding.usd === null)
  return (
    <div className="mt-3">
      <p className="mb-0.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">
          {account.label || venue}
          {account.paper ? (
            <span className="ml-2 rounded-[6px] bg-solid px-1.5 text-xs text-solid-foreground">
              {t('accounts.paper')}
            </span>
          ) : account.label && account.label !== venue ? (
            <span className="font-normal text-quiet">{`, ${venue}`}</span>
          ) : null}
        </span>
        {rate !== null && account.usd > 0 ? (
          <span className="shrink-0 font-mono text-quiet tabular-nums">
            {`${partial ? '~' : ''}${money(symbol, account.usd * rate)}`}
          </span>
        ) : null}
      </p>
      <ul>
        {account.holdings.map((holding) => {
          const share =
            holding.usd !== null && largest > 0 ? holding.usd / largest : 0
          const dollars = USD_PEGGED.has(holding.currency.toUpperCase())
          return (
            <li
              className="flex h-[31px] items-center gap-2.5 text-[14.5px]"
              key={holding.currency}
            >
              <i
                aria-hidden
                className={cn(
                  'h-[22px] shrink-0 rounded-[6px]',
                  account.paper
                    ? 'bg-solid'
                    : dollars
                      ? 'bg-raised'
                      : BAR[account.kind],
                )}
                style={{ width: `max(10px, ${(share * 34).toFixed(1)}%)` }}
              />
              <b className="shrink-0 font-semibold">{holding.currency}</b>
              <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-quiet tabular-nums">
                {holdingAmount(holding.amount, dollars)}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {holding.usd === null || rate === null
                  ? '--'
                  : money(symbol, holding.usd * rate)}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Local time of day, e.g. "09:14". */
function timeOf(at: number, locale: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  })
}
