// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The phone's order ticket: one component for spot, perps, stocks, on-chain
 * swaps and predictions, and for the states around it (nothing connected, the
 * vault shut, stopped by the user's own limit, the receipt).
 *
 * Its own drawing over reused logic, deliberately. `TradeEntryPanel` is not
 * mounted here: it is a desktop layout around component-local state, and the
 * phone's limit price has to be shared with a chart overlay, which means
 * lifting that state whatever else happens. What IS reused is everything that
 * decides an outcome: `placeOrder` (the attended, guarded path, and the ONLY
 * way an order leaves this file), the `OrderButton` and its hold times,
 * `orderNotionalUsd` / `evaluatePositionSize` / `lowerToLimit` for the user's
 * own limit, `lib/predictions/ticket-math` for every figure on a prediction
 * ticket, the credential and wallet stores, the receipt, and the same `trade:*`
 * persisted preferences the desktop ticket writes, stake presets included, so
 * a list edited on the desk is the list offered on the phone.
 *
 * Render budget: the ticket reads no stream context. The live price arrives
 * through a render-null probe that writes a ref on every tick and wakes this
 * component at most once a second, so a moving market never re-renders the
 * fields the user is typing into. The order-book strip and the risk row
 * subscribe on their own — they are leaves, and among the components allowed
 * to. Nothing that ticks may be read in THIS function body; a hook that looks
 * innocent (`useTradeRisk` did) puts every held asset's socket on the ticket's
 * render path.
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  ChevronRight,
  KeyRound,
  LockOpen,
  Plus,
  Shield,
  Wallet,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isTokenAddress } from '@pairlens/shared/market-ref'

import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { equityTicketPolicy } from '../lib/equity-ticket'
import { useOrderDraftStore } from '../lib/order-draft-store'
import { BigButton, Figures } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import { predictionIdentity } from '../lib/prediction-identity'
import { PredictionOutcomeStrip } from './prediction-outcome-strip'
import { TradeOrderbookStrip } from './trade-orderbook-strip'
import { TradePayoutCard } from './trade-payout-card'
import { TradeRiskRow, TradeRiskStop } from './trade-risk-row'
import { TradeSlideConfirm } from './trade-slide-confirm'
import { PredictionRules } from './prediction-rules'
import {
  AmountField,
  LiquidationMeter,
  PriceField,
  QuickKeys,
  SegmentButton,
  SideButtons,
  TicketToggle,
} from './ticket-pieces'
import type { PredictionIdentity } from '../lib/prediction-identity'
import type { MobileOrderType } from '../lib/order-draft-store'
import type { RefObject } from 'react'
import type { OrderReceiptData } from '@/components/terminal/ticket/order-receipt'
import type { WalletChain } from '@pairlens/market-engine/adapter'
import { toast } from '@/lib/messages'
import { clearOrderTrouble, orderTrouble } from '@/lib/messages/order-messages'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useTradeElsewhere } from '@/hooks/use-trade-elsewhere'
import { track } from '@/lib/analytics-events'
import { haptic } from '@/lib/haptics'
import { binarySideOf } from '@/lib/predictions/event-labels'
import { fitTitle } from '@/lib/fit-title'
import { splitPairAssets } from '@/lib/pairs'
import { tokenTicker } from '@/lib/dex/token-label'
import { useDisplayTokenByAddress } from '@/stores/token-directory-store'
import {
  formatOrderAmount,
  formatOrderTotal,
  formatPredictionPrice,
  formatPrice,
} from '@/lib/format-price'
import { formatResolutionDate } from '@/lib/format-time'
import { useContractSize } from '@/lib/futures/contract-size'
import {
  balanceScopeFor,
  credentialsForMarket,
} from '@/lib/venues/credential-alias'
import { leverageLabel } from '@/lib/futures/leverage-label'
import {
  clampLeverage,
  contractsToBase,
  estimateLiquidationPrice,
  leveragePresets,
  perpNotional,
} from '@/lib/futures/ticket-math'
import {
  useOptionalCandleData,
  useOptionalTickerData,
} from '@/lib/chart-terminal-context'
import { useMarketData } from '@/lib/market-data-provider'
import { useActiveWallet } from '@/lib/active-wallet-context'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'
import {
  dexBalanceCredentialKey,
  getBalances,
  subscribeBalances,
} from '@/stores/balances-store'
import { upsertOrderEvent } from '@/stores/order-events-store'
import { useEquitySessionPhase } from '@/hooks/use-equity-session'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useSwapPresets } from '@/hooks/use-swap-presets'
import { formatSlippage, swapExecutionOf } from '@/lib/trading/swap-presets'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'
import { NoticeTiles } from '@/components/panes/pane-notice'
import { KeySecurityDialog } from '@/components/security/key-security-dialog'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { OrderReceipt } from '@/components/terminal/ticket/order-receipt'
import { venueTile } from '@/components/terminal/trade-connect-gate'
import { CHAIN_NAME } from '@/components/terminal/wallet-selector'
import {
  centsToPrice,
  clampPriceCents,
  contractsForAmount,
  normalizeContracts,
  predictionFillPrice,
  predictionPayout,
  priceToCents,
} from '@/lib/predictions/ticket-math'
import { predictionCollateral } from '@/lib/predictions/collateral'
import { usePredictionEventContext } from '@/hooks/use-prediction-event'

// ── Live price, without a per-tick render ─────────────────────────────

type LivePrices = {
  last: number | null
  bestBid: number | null
  bestAsk: number | null
}

const EMPTY_PRICES: LivePrices = { last: null, bestBid: null, bestAsk: null }

/** How often a moving market is allowed to wake the ticket. */
const PRICE_SAMPLE_MS = 1000

/**
 * Renders null, subscribes to the two per-tick contexts, and does two things
 * with what it reads: writes the latest values into a ref (so the submit
 * handler always converts against a fresh price) and wakes its parent at most
 * once a second (so the market-order summary rows are not stale). This is the
 * repo's established isolation shape — the tick reaches this function, not the
 * tree.
 */
const LivePriceProbe = memo(function LivePriceProbe({
  target,
  onSample,
}: {
  target: RefObject<LivePrices>
  onSample: (prices: LivePrices) => void
}) {
  const ticker = useOptionalTickerData()
  const candleData = useOptionalCandleData()

  target.current = {
    last:
      ticker?.lastTradePrice ??
      ticker?.midPrice ??
      candleData?.latestCandle?.close ??
      null,
    bestBid: ticker?.bestBid ?? null,
    bestAsk: ticker?.bestAsk ?? null,
  }

  const lastEmit = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const now = Date.now()
    const due = lastEmit.current + PRICE_SAMPLE_MS
    if (now >= due) {
      lastEmit.current = now
      onSample(target.current)
      return
    }
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      lastEmit.current = Date.now()
      onSample(target.current)
    }, due - now)
  })

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  return null
})

// ── Small helpers ─────────────────────────────────────────────────────

function toNumber(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** A percentage of an available balance, trimmed to a typable string. */
function scaleAmount(available: string, pct: number): string {
  const n = parseFloat(available) * (pct / 100)
  if (!Number.isFinite(n) || n <= 0) return ''
  return n.toFixed(8).replace(/\.?0+$/, '')
}

/** Base size for a quote-denominated amount at a price. */
function baseSizeAt(amount: number, price: number): string {
  return (amount / price).toFixed(8).replace(/\.?0+$/, '')
}

function formatAvailable(value: string): string {
  const n = Number(value)
  if (!Number.isFinite(n)) return '0'
  if (n >= 1_000)
    return n.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (n >= 1)
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })
  if (n > 0) return n.toPrecision(4)
  return '0'
}

function useBalance(currency: string, scope?: string): string {
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )
  for (const balance of balances) {
    if (scope && balance.credentialId !== scope) continue
    if (balance.currency === currency) return balance.total
  }
  return '0'
}

// ── Ticket ────────────────────────────────────────────────────────────

const PERCENTS = [25, 50, 75, 100] as const

export default memo(function MobileTradePanel() {
  const { t, i18n } = useTranslation()
  const { focusedPair, focusedVenue, focusedClass } = useMobileFocus()
  const { pushOverlay } = useMobileActions()
  const {
    placeOrder,
    status: mdStatus,
    availableMarkets,
    refreshWalletBalances,
  } = useMarketData()

  const side = useOrderDraftStore((s) => s.side)
  const orderType = useOrderDraftStore((s) => s.orderType)
  const limitPrice = useOrderDraftStore((s) => s.limitPrice)
  const stopPrice = useOrderDraftStore((s) => s.stopPrice)
  const amount = useOrderDraftStore((s) => s.amount)
  const sizeCcy = useOrderDraftStore((s) => s.sizeCcy)
  const setSide = useOrderDraftStore((s) => s.setSide)
  const setOrderType = useOrderDraftStore((s) => s.setOrderType)
  const setLimitPrice = useOrderDraftStore((s) => s.setLimitPrice)
  const setStopPrice = useOrderDraftStore((s) => s.setStopPrice)
  const setAmount = useOrderDraftStore((s) => s.setAmount)
  const setSizeCcy = useOrderDraftStore((s) => s.setSizeCcy)
  const focusMarket = useOrderDraftStore((s) => s.focusMarket)
  const markTicketOpened = useOrderDraftStore((s) => s.markTicketOpened)
  const setTradeReady = useOrderDraftStore((s) => s.setTradeReady)
  const clearAmount = useOrderDraftStore((s) => s.clearAmount)

  const [submitting, setSubmitting] = useState(false)
  const [receipt, setReceipt] = useState<OrderReceiptData | null>(null)
  const pricesRef = useRef<LivePrices>(EMPTY_PRICES)
  const [prices, setPrices] = useState<LivePrices>(EMPTY_PRICES)
  // The execution preset the desk selected: slippage for every swap, and on
  // Solana the priority fee, tip and lane too. Read-only on the phone: the
  // three profiles are edited on the desktop ticket and shared from there.
  const swapPresets = useSwapPresets(focusedClass)
  const slippageBps = swapPresets.active.slippageBps
  const [confirmMode] = useTradeConfirmMode()
  // The same slot the desktop ticket's stake chips write, so a preset edited on
  // the desk is the preset offered on the phone. Read-only here: editing the
  // list is a desktop affordance (a gear beside the row), and three chips plus
  // Max is the whole control at 402px.
  const [predictionPresets] = usePersistedState<Array<number>>(
    'trade:presets:predictionUsd',
    [25, 50, 100],
  )

  // The draft belongs to a (venue, pair); moving pair clears the numbers.
  useEffect(() => {
    focusMarket(focusedVenue, focusedPair)
  }, [focusMarket, focusedVenue, focusedPair])

  // The chart's limit line only appears once the ticket has been opened.
  useEffect(() => {
    markTicketOpened()
  }, [markTicketOpened])

  // ── Venue, credentials, wallet ──
  const credentials = useCredentialsStore((s) => s.credentials)
  const credentialsLoaded = useCredentialsStore((s) => s.loaded)
  const credentialsSealed = useCredentialsStore((s) => s.sealed)
  const loadCredentials = useCredentialsStore((s) => s.load)
  const wallets = useWalletsStore((s) => s.wallets)
  const walletsLoaded = useWalletsStore((s) => s.loaded)
  const walletsSealed = useWalletsStore((s) => s.sealed)
  const loadWallets = useWalletsStore((s) => s.load)
  const { activeWallet } = useActiveWallet()

  useEffect(() => {
    loadCredentials()
    loadWallets()
  }, [loadCredentials, loadWallets])

  const marketInfo = availableMarkets.find((m) => m.marketId === focusedVenue)
  // A broker's prices come with the key as well, so there is no book either.
  const pricesLocked = useMarketCredentialGate(focusedVenue).state !== 'ok'
  // Same split the desktop ticket makes: Polymarket signs with a chain wallet
  // AND trades contracts, and only the first half is a DEX question.
  const isPrediction = marketInfo?.assetClasses.includes('prediction') ?? false
  const usesWallet = marketInfo?.walletChain != null
  const isDex = usesWallet && !isPrediction
  // Read off the connector's declared asset classes rather than a venue
  // allowlist, so a second stock broker inherits both the session controls
  // below and the USD quote here for free.
  const isEquities = marketInfo?.assetClasses?.includes('stocks') === true
  // Perpetual futures. Independent of every flag above, exactly as on the
  // desktop ticket: a perp venue is a CEX that takes API keys, so `usesWallet`
  // stays false and the credential path is untouched. What it adds is
  // leverage, a reduce-only intent and a size counted in contracts.
  const isPerp = marketInfo?.assetClasses.includes('crypto-perp') ?? false
  const maxLeverage = marketInfo?.maxLeverage ?? 1

  // Derived after the venue is known: a stock's key is the bare ticker, so its
  // quote cannot come from the string.
  const { base: baseAsset, quote: quoteAsset } = splitPairAssets(focusedPair, {
    equity: isEquities,
  })
  // What the ticket calls the base. On a pool the leg is a contract address:
  // that stays the key for balances and the order, and nobody reads one.
  const basePin = useDisplayTokenByAddress(
    isTokenAddress(baseAsset) ? baseAsset : undefined,
    focusedVenue,
  )
  const baseLabel = tokenTicker(baseAsset, basePin).label
  const { contractSize, known: contractSizeKnown } = useContractSize(
    focusedVenue,
    focusedPair,
  )
  const showBaseEquivalent = isPerp && contractSizeKnown && contractSize !== 1
  const sizeAsset = sizeCcy === 'base' ? baseLabel : quoteAsset
  const venueLabel =
    marketInfo?.walletChain != null
      ? CHAIN_NAME[marketInfo.walletChain]
      : (CREDENTIAL_SCHEMAS[focusedVenue]?.label ??
        marketInfo?.displayName ??
        focusedVenue.toUpperCase())

  // Alias-resolved, like the desktop ticket: a futures venue signs with its
  // spot sibling's key, so a raw market match finds nothing for
  // `binance-futures` and the connect gate below fires on a connected account.
  const marketCreds = useMemo(
    () => credentialsForMarket(credentials, focusedVenue),
    [credentials, focusedVenue],
  )
  const chainWallets = useMemo(
    () =>
      usesWallet
        ? wallets.filter((w) => w.chain === marketInfo?.walletChain)
        : [],
    [usesWallet, wallets, marketInfo?.walletChain],
  )

  // The phone has no account switcher in the ticket: it trades from the
  // account the terminal already considers active, or from the venue's only
  // one. A venue with several accounts and none active picks the first —
  // choosing is a Settings › Accounts job, not a decision to block a trade on.
  const selectedCred = usesWallet
    ? undefined
    : (marketCreds.find((c) => c.id === activeWallet?.walletId) ??
      marketCreds[0])
  const selectedWallet = usesWallet
    ? (chainWallets.find((w) => w.id === activeWallet?.walletId) ??
      chainWallets[0])
    : undefined

  // Mirrors the desktop ticket's gate exactly: no key for the venue, no wallet
  // for the chain, or a connector that only streams prices. A SEALED vault is
  // excluded on purpose — the store is empty because it could not be read.
  const needsConnect =
    marketInfo != null &&
    !(usesWallet ? walletsSealed : credentialsSealed) &&
    (usesWallet ? walletsLoaded : credentialsLoaded) &&
    (!marketInfo.capabilities.includes('trade') ||
      (usesWallet ? chainWallets.length === 0 : marketCreds.length === 0))

  // Published for the chart's limit line: the draggable level only renders on
  // a ticket that can actually place an order (user-reported — the line was
  // floating over the ConnectCard). Live on purpose: connecting flips it on,
  // switching to an unconnected venue flips it off.
  useEffect(() => {
    setTradeReady(!needsConnect)
  }, [needsConnect, setTradeReady])

  const balanceScope = usesWallet
    ? selectedWallet
      ? dexBalanceCredentialKey(selectedWallet.id, focusedVenue)
      : undefined
    : selectedCred
      ? balanceScopeFor(selectedCred.id, focusedVenue)
      : undefined
  const availableBase = useBalance(baseAsset, balanceScope)
  const availableQuote = useBalance(quoteAsset, balanceScope)
  // A prediction pair key has no quote leg to read a balance for. Hooks cannot
  // be called in a loop, so every candidate is read and the shared rule picks
  // between them — the desktop ticket's own scan drifted from this list once.
  const collateralBalances: Record<string, string> = {
    USDC: useBalance('USDC', balanceScope),
    USD: useBalance('USD', balanceScope),
    USDT: useBalance('USDT', balanceScope),
  }
  const collateral = predictionCollateral((c) => collateralBalances[c])
  // What the Max chip stakes. Floored to cents rather than rounded, exactly as
  // on the desktop chip: a chip that asks for a hundredth of a cent more than
  // the account holds is a rejection with no visible cause.
  const maxCollateral = (() => {
    const total = Number(collateral.total)
    if (!Number.isFinite(total) || total <= 0) return ''
    return String(Math.floor(total * 100) / 100)
  })()

  // ── Prediction identity ──
  // The pair key is a venue ticker (`KXBTCD-26AUG15-T53`); what it MEANS was
  // pinned by the row that opened it. The context bar over the chart already
  // carries the subject and the side, so what the ticket adds is the question
  // itself and the date the collateral comes back — a 68¢ price a month out and
  // the same price an hour out are different bets, and the key carries neither.
  //
  // The pin alone was not enough. A shared `/pair/…` link opened on a fresh
  // profile has no pin at all, and the ticket used to render a bare Buy/Sell
  // form over an unnamed contract — money committed to a question nobody
  // printed. `usePredictionEventContext` re-reads the event from the venue and
  // fills every field the pin would have carried, so a cold link and a warm one
  // say the same thing. It costs nothing on a non-prediction venue: with no
  // prediction connector for `focusedVenue` the query is disabled outright.
  //
  // The preference order between the two sources lives in
  // `lib/prediction-identity.ts`, shared with the chart's event strip — the
  // ticket and the strip are one screen apart and must not name the same
  // contract differently.
  const eventContext = usePredictionEventContext(focusedPair, focusedVenue)
  const identity = predictionIdentity(eventContext)
  const outcomeLabel = identity?.outcomeLabel ?? ''
  const predictionEvent = identity?.event ?? null
  const predictionVenueLabel = identity?.venueLabel ?? ''

  // ── Order-type availability ──
  const supportsLimit = !isDex || marketInfo?.dexLimitOrders === true
  const supportsStop =
    !isDex && !isPrediction && marketInfo?.triggerOrders === true
  // Kalshi takes no market order at all; the segment is dropped rather than
  // disabled, and the draft is coerced so a stale 'market' cannot submit.
  const limitOnly = isPrediction && marketInfo?.limitOnly === true

  const sessionPhase = useEquitySessionPhase(isEquities)
  const [extendedHoursChoice, setExtendedHoursChoice] = useState<
    boolean | null
  >(null)
  const {
    outsideRegularHours,
    needsLimit,
    extendedHoursEligible,
    extendedHours,
  } = equityTicketPolicy({
    isEquities,
    sessionPhase,
    orderType,
    extendedHoursChoice,
  })

  useEffect(() => {
    // A stale Stop must go straight to Limit, even without trigger support.
    if (outsideRegularHours) {
      if (needsLimit) setOrderType('limit')
      return
    }
    if (limitOnly && orderType !== 'limit') setOrderType('limit')
    if (orderType === 'limit' && !supportsLimit) setOrderType('market')
    if (orderType === 'stop' && !supportsStop) setOrderType('market')
  }, [
    orderType,
    limitOnly,
    outsideRegularHours,
    needsLimit,
    supportsLimit,
    supportsStop,
    setOrderType,
  ])

  // The choice belongs to this limit ticket, never to the persisted draft.
  useEffect(() => {
    setExtendedHoursChoice(null)
  }, [focusedVenue, focusedPair, extendedHoursEligible])

  // ── Leverage + reduce-only (perps) ──
  // Local state and never persisted, for the same reason extended hours is
  // not: 25x inherited from last night is a decision nobody is making now,
  // and a reduce-only flag carried onto a market with nothing open turns the
  // next order into a rejection.
  //
  // Null until the user picks one on this market and pair, and the summary says
  // so. Leverage is account state at the venue: sending a default 1x would
  // quietly rewrite a 20x symbol set up elsewhere, and showing one would
  // promise a margin the order does not have.
  const [leverage, setLeverage] = useState<number | null>(null)
  const [reduceOnly, setReduceOnly] = useState(false)
  useEffect(() => {
    // Separate from the reset below: a venue switch can LOWER the ceiling, and
    // a leverage above it is a rejection at submit rather than a UI problem.
    setLeverage((current) =>
      current === null ? null : clampLeverage(current, maxLeverage),
    )
  }, [maxLeverage])
  useEffect(() => {
    setLeverage(null)
    setReduceOnly(false)
  }, [focusedVenue, focusedPair])

  // Seeding the price field from the live market is what puts the chart's
  // limit line where the user is looking instead of at zero. Seeded once per
  // (pair, order type): a field the user deliberately emptied stays empty.
  const seedKeyRef = useRef('')
  const seedPrice = useCallback(
    (next: MobileOrderType) => {
      const key = `${focusedPair}:${next}`
      if (seedKeyRef.current === key) return
      if (next === 'market') {
        seedKeyRef.current = key
        return
      }
      const live = pricesRef.current
      const reference =
        (side === 'buy' ? live.bestAsk : live.bestBid) ?? live.last
      if (reference == null) return
      seedKeyRef.current = key
      // Clamped, because the terminal produced this number rather than the user:
      // `priceToCents` rounds to tenths, so a 99.96¢ ask seeds exactly 100,
      // which is not a probability — the ticket would open on its own range
      // error and the chart's limit line would refuse to draw it.
      const seeded = isPrediction
        ? String(clampPriceCents(priceToCents(reference)))
        : String(Number(reference.toPrecision(8)))
      if (next === 'limit') {
        if (limitPrice === '') setLimitPrice(seeded)
      } else if (stopPrice === '') {
        setStopPrice(seeded)
      }
    },
    [
      focusedPair,
      isPrediction,
      side,
      limitPrice,
      stopPrice,
      setLimitPrice,
      setStopPrice,
    ],
  )

  // Covers the ticket that opens straight onto Limit: the probe's first sample
  // arrives after mount, and `prices` in the deps is what retries the seed.
  useEffect(() => {
    seedPrice(orderType)
  }, [seedPrice, orderType, prices])

  const handleOrderType = useCallback(
    (next: MobileOrderType) => {
      if (next !== orderType) haptic('selection')
      setOrderType(next)
      seedPrice(next)
    },
    [orderType, setOrderType, seedPrice],
  )

  // Buy/Sell and the order type are segment controls, which is the one control
  // class iOS itself ticks for — and here the segment repaints the whole
  // ticket, so the tick is confirming a change the user is about to type into.
  const handleSide = useCallback(
    (next: 'buy' | 'sell') => {
      if (next !== side) haptic('selection')
      setSide(next)
    },
    [side, setSide],
  )

  const handlePercent = useCallback(
    (pct: number) => {
      if (side === 'sell') {
        setSizeCcy('base')
        setAmount(scaleAmount(availableBase, pct))
        return
      }
      if (sizeCcy === 'quote') {
        setAmount(scaleAmount(availableQuote, pct))
        return
      }
      const reference =
        toNumber(orderType === 'limit' ? limitPrice : stopPrice) ||
        pricesRef.current.last ||
        0
      if (reference <= 0) return
      const quoteShare = parseFloat(availableQuote) * (pct / 100)
      setAmount(
        Number.isFinite(quoteShare) && quoteShare > 0
          ? baseSizeAt(quoteShare, reference)
          : '',
      )
    },
    [
      side,
      sizeCcy,
      availableBase,
      availableQuote,
      orderType,
      limitPrice,
      stopPrice,
      setAmount,
      setSizeCcy,
    ],
  )

  // ── Derived order figures ──
  const typedPrice = toNumber(orderType === 'limit' ? limitPrice : stopPrice)
  // Cents in the field, dollars everywhere else. One conversion, at the edge.
  // Null for anything outside (0, 100) cents. Every consumer refuses on null
  // rather than substituting a bound — a price left over from another
  // instrument is not a price, and clamping it bought the venue's worst fill.
  const predictionLimitPrice = isPrediction ? centsToPrice(limitPrice) : null
  const predictionPriceInvalid =
    isPrediction &&
    orderType === 'limit' &&
    limitPrice !== '' &&
    predictionLimitPrice === null
  // The price the order is SIZED against, which on a market order is the far
  // touch rather than the last trade: an outcome quoted 61 bid / 68 ask is a
  // 10% difference in how many contracts a hundred dollars buys, and sizing off
  // the last print would overstate the position by that much.
  const predictionPrice = isPrediction
    ? predictionFillPrice({
        limitPrice: orderType === 'limit' ? predictionLimitPrice : null,
        bid: prices.bestBid,
        ask: prices.bestAsk,
        last: prices.last,
        side,
      })
    : null
  const referencePrice = isPrediction
    ? predictionPrice
    : orderType === 'market'
      ? (prices.last ?? null)
      : typedPrice || null
  const sizeNumber = toNumber(amount)
  // Dollars in the field, contracts on the wire. This is the ONLY conversion —
  // the count under the field, the payout card, the risk row, the submit gate
  // and `placeOrder` all read this one number, so none of them can disagree
  // with what the user was shown. Floored inside `contractsForAmount`, so the
  // committed stake is always at or under what was typed.
  const predictionContracts = isPrediction
    ? Number(
        contractsForAmount({
          amountUsd: sizeNumber,
          price: predictionPrice,
          side,
        }),
      )
    : 0
  const payout = isPrediction
    ? predictionPayout({
        contracts: predictionContracts,
        price: predictionPrice,
        side,
      })
    : null
  const orderValue =
    sizeCcy === 'quote'
      ? sizeNumber
      : referencePrice != null
        ? sizeNumber * referencePrice
        : null

  // ── Perp order figures ──
  const perpBaseEquivalent =
    showBaseEquivalent && sizeNumber > 0
      ? contractsToBase(sizeNumber, contractSize)
      : null
  const perpNotionalValue = isPerp
    ? perpNotional({
        contracts: sizeNumber,
        contractSize,
        price: referencePrice,
      })
    : null
  const perpLiquidation = isPerp
    ? estimateLiquidationPrice({
        entryPrice: referencePrice,
        leverage,
        side,
      })
    : null

  // The risk verdict is computed inside `TradeRiskRow`, not here: the hook
  // behind it subscribes a ticker per held asset and re-renders on each tick,
  // which in this fiber would wake the whole ticket at socket rate and undo
  // `LivePriceProbe`. Only the one bit the submit gate needs comes back up,
  // and only when it changes.
  const [riskBlocks, setRiskBlocks] = useState(false)

  const isLiveOrder = usesWallet || selectedCred?.mode === 'live'
  // A stake that buys less than one whole contract is not an order the venue
  // can take, however valid the dollar figure in the field looks. Named rather
  // than inlined into the gate below: `trade-risk-gate.test.ts` reads that
  // expression as text, and a comment inside it truncates what the test sees.
  const predictionSizeOk = !isPrediction || predictionContracts >= 1

  const canSubmit =
    !needsConnect &&
    (usesWallet ? selectedWallet != null : selectedCred != null) &&
    mdStatus === 'connected' &&
    !submitting &&
    sizeNumber > 0 &&
    predictionSizeOk &&
    !needsLimit &&
    (orderType === 'market' ||
      (isPrediction ? predictionLimitPrice !== null : typedPrice > 0)) &&
    !riskBlocks

  // ── What a placed order leaves behind ──
  // The receipt waits in a ref until the button has finished saying so:
  // clearing the amount under a button that is still playing its finish would
  // blank the thing being confirmed. A tab change hides this panel and stops
  // that finish, so a receipt still in the ref goes up right then, and one
  // that arrives while nobody is looking is told by a message too.
  const receiptRef = useRef<OrderReceiptData | null>(null)
  const lookingRef = useRef(false)
  const marketOnScreen = `${focusedVenue}:${focusedPair}`
  const marketRef = useRef(marketOnScreen)
  marketRef.current = marketOnScreen
  useEffect(() => setReceipt(null), [marketOnScreen])

  const printReceipt = useCallback(() => {
    if (!receiptRef.current) return
    setReceipt(receiptRef.current)
    receiptRef.current = null
    clearAmount()
  }, [clearAmount])

  useEffect(() => {
    lookingRef.current = true
    return () => {
      lookingRef.current = false
      printReceipt()
    }
  }, [printReceipt])

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return false
    clearOrderTrouble()
    setSubmitting(true)
    try {
      const live = pricesRef.current
      const params: Record<string, unknown> = {
        market: focusedVenue,
        pair: focusedPair,
        side,
      }

      if (isPrediction) {
        // Contracts at a probability price. Ordered before the wallet branch:
        // Polymarket satisfies both tests and its orders are not swaps.
        const account = usesWallet ? selectedWallet : selectedCred
        if (!account) return false
        params['credentialId'] = account.id
        // Contracts, whole — the venue counts them, and the field's dollars
        // were converted once, above, where the payout card read the same
        // figure. Sent as displayed rather than reconverted against the live
        // ref: the user just committed to a stated stake and payout, and a
        // sample-fresh divisor would quietly send a different count than the
        // card they were reading.
        params['size'] = normalizeContracts(predictionContracts)
        if (orderType === 'limit') {
          // Belt and braces behind the disabled slider: an out-of-range field
          // must never reach the venue as a clamped worst-case price.
          if (predictionLimitPrice === null) return false
          params['type'] = 'limit'
          params['price'] = String(predictionLimitPrice)
        } else {
          params['type'] = 'market'
        }
      } else if (isDex) {
        if (!selectedWallet) return false
        params['walletId'] = selectedWallet.id
        params['mode'] = 'live'

        if (orderType === 'limit') {
          // Resting DEX orders are denominated in the base token at the limit
          // price — the connector escrows the matching input leg.
          params['type'] = 'limit'
          params['price'] = limitPrice
          params['size'] =
            sizeCcy === 'quote'
              ? baseSizeAt(sizeNumber, toNumber(limitPrice))
              : amount
        } else {
          // A swap's size is the INPUT token: a buy spends the quote leg, a
          // sell spends the base leg.
          const price = live.last
          if (
            (side === 'buy' && sizeCcy === 'base') ||
            (side === 'sell' && sizeCcy === 'quote')
          ) {
            if (!price) throw new Error(t('mobile.trade.noPrice'))
          }
          params['type'] = 'market'
          params['slippageBps'] = slippageBps
          if (marketInfo?.walletChain === 'solana') {
            params['swap'] = swapExecutionOf(swapPresets.active)
          }
          params['size'] =
            side === 'buy'
              ? sizeCcy === 'base'
                ? (sizeNumber * (price ?? 0)).toFixed(8)
                : amount
              : sizeCcy === 'quote'
                ? baseSizeAt(sizeNumber, price ?? 1)
                : amount
        }
      } else if (isPerp) {
        // Contracts, not base units, and no tgtCcy: ccxt's unified interface
        // takes a contract count for contract markets, and there is no second
        // leg to denominate the size in. Leverage rides per order (the
        // connector sets it on the symbol first, idempotently); reduce-only
        // only when asked for, so an opening order never carries it.
        if (!selectedCred) return false
        params['credentialId'] = selectedCred.id
        params['size'] = amount
        // Leverage only on a deliberate choice, and never on a close: it is
        // account state at the venue, not an order field. The contract size is
        // the risk guard's hint and is sent only when the venue published one
        // — passed as 1 on an unknown it would overstate a 0.001 BTC contract
        // a thousandfold.
        if (leverage !== null && !reduceOnly) params['leverage'] = leverage
        if (contractSizeKnown) params['contractSize'] = contractSize
        if (reduceOnly) params['reduceOnly'] = true
        if (orderType === 'limit') {
          params['type'] = 'limit'
          params['price'] = limitPrice
        } else if (orderType === 'stop') {
          params['type'] = 'market'
          params['trigger'] = { triggerPrice: stopPrice, triggerType: 'sl' }
        } else {
          params['type'] = 'market'
        }
      } else {
        if (!selectedCred) return false
        params['credentialId'] = selectedCred.id

        if (orderType === 'limit') {
          params['type'] = 'limit'
          params['price'] = limitPrice
          params['size'] =
            sizeCcy === 'quote'
              ? baseSizeAt(sizeNumber, toNumber(limitPrice))
              : amount
          if (extendedHours && extendedHoursEligible) {
            params['extendedHours'] = true
          }
        } else if (orderType === 'stop') {
          // A stop is a market order behind an exchange-native trigger. Venues
          // take the size in base units for trigger orders, so a quote-
          // denominated amount converts at the trigger price.
          params['type'] = 'market'
          params['trigger'] = { triggerPrice: stopPrice, triggerType: 'sl' }
          params['size'] =
            sizeCcy === 'quote'
              ? baseSizeAt(sizeNumber, toNumber(stopPrice))
              : amount
        } else {
          params['type'] = 'market'
          params['size'] = amount
          params['tgtCcy'] = sizeCcy === 'base' ? 'base_ccy' : 'quote_ccy'
        }
      }

      // The ONE exit. `placeOrder` is the attended, guarded path: vault seal,
      // order locks, maxPositionSize, idempotency key, trade counting and the
      // trade_* analytics all live behind it. `placeUnattendedOrder` is for
      // orders nobody is watching and must never be reachable from a ticket.
      const result = await placeOrder(params)

      if (!result.success) {
        // The one place the phone is allowed a long haptic. A rejection lands
        // as a message at the top of a screen whose bottom half the user is
        // still looking at, and the venue can take a second to say no.
        haptic('error')
        orderTrouble(
          t('terminal.trade.orderRejected'),
          result.error ?? t('common.unknownError'),
        )
        return false
      }

      if (isDex && selectedWallet) {
        // A swap fills atomically and there is no exchange order stream to
        // echo it back, so the journal entry is written here.
        const fillPrice =
          orderType === 'limit' ? toNumber(limitPrice) : (live.last ?? 0)
        const orderSize = String(params['size'] ?? '0')
        const baseFill =
          orderType === 'limit'
            ? Number(orderSize)
            : side === 'buy' && fillPrice > 0
              ? Number(orderSize) / fillPrice
              : Number(orderSize)
        upsertOrderEvent({
          orderId: result.orderId ?? crypto.randomUUID(),
          market: focusedVenue,
          pair: focusedPair,
          side,
          type: orderType === 'limit' ? 'limit' : 'market',
          size: baseFill.toFixed(8),
          price: String(fillPrice),
          fillSize: orderType === 'limit' ? '0' : baseFill.toFixed(8),
          avgPrice: orderType === 'limit' ? '0' : String(fillPrice),
          mode: 'live',
          status: orderType === 'limit' ? 'live' : 'filled',
          fee: '0',
          feeCcy: '',
          ts: Date.now(),
          account: { walletId: selectedWallet.id },
        })
        refreshWalletBalances(focusedVenue, selectedWallet.id, focusedPair)
      }

      haptic('success')
      // The receipt states what was SENT, which on a prediction ticket is not
      // what was typed: the field holds dollars, the venue took contracts, and
      // a prediction pair key has no base leg to name (`splitPairAssets` on
      // `KXBTCD-26AUG15-T53` yields a date fragment).
      const price = referencePrice
      const printed: OrderReceiptData = {
        ...(result.orderId ? { orderId: result.orderId } : {}),
        side,
        kind: orderType === 'market' ? 'market' : 'limit',
        amount: isPrediction
          ? predictionContracts
          : isPerp || sizeCcy === 'base'
            ? sizeNumber
            : price !== null && price > 0
              ? sizeNumber / price
              : null,
        unit: isPrediction
          ? outcomeLabel || t('terminal.trade.contracts').toLowerCase()
          : isPerp
            ? t('terminal.trade.contracts').toLowerCase()
            : baseLabel,
        ...(isPerp ? { contractSize } : {}),
        price,
        quote: isPrediction ? collateral.currency : quoteAsset,
        venue: venueLabel,
        ...(isPrediction ? { formatPrice: formatPredictionPrice } : {}),
      }
      const sameMarket = marketRef.current === marketOnScreen
      if (sameMarket) receiptRef.current = printed
      if (!sameMarket || !lookingRef.current) {
        // Nobody is standing at this ticket any more, and an order nobody
        // confirms reads as lost.
        toast.success(t('terminal.trade.sentTo', { venue: venueLabel }), {
          description: `${t(side === 'buy' ? 'terminal.trade.buy' : 'terminal.trade.sell')} ${
            printed.amount === null
              ? ''
              : formatOrderAmount(printed.amount, i18n.language)
          } ${printed.unit}`,
        })
        if (sameMarket) printReceipt()
        // Same pair on another venue keeps the draft, and this one is spent.
        else if (useOrderDraftStore.getState().pairKey === focusedPair) {
          clearAmount()
        }
      }
      return true
    } catch (err) {
      haptic('error')
      orderTrouble(t('terminal.trade.orderFailed'), String(err))
      return false
    } finally {
      setSubmitting(false)
    }
  }, [
    canSubmit,
    focusedVenue,
    focusedPair,
    side,
    isDex,
    isPrediction,
    isPerp,
    leverage,
    reduceOnly,
    contractSize,
    contractSizeKnown,
    predictionLimitPrice,
    predictionContracts,
    outcomeLabel,
    usesWallet,
    selectedWallet,
    selectedCred,
    extendedHours,
    extendedHoursEligible,
    orderType,
    limitPrice,
    stopPrice,
    amount,
    sizeCcy,
    sizeNumber,
    slippageBps,
    placeOrder,
    refreshWalletBalances,
    clearAmount,
    printReceipt,
    marketOnScreen,
    referencePrice,
    baseLabel,
    quoteAsset,
    collateral.currency,
    venueLabel,
    t,
  ])

  const openOrderbook = useCallback(
    () => pushOverlay({ kind: 'orderbook' }),
    [pushOverlay],
  )
  // The way back to the question this ticket is a leg of: every sibling
  // outcome, every price, the resolution criteria. Only when the venue
  // actually returned the event — a control that opens nothing is worse than
  // no control, so the card renders as a heading in the states where it did
  // not (loading, not found, a venue this build cannot reach).
  const openPredictionEvent = useCallback(() => {
    if (!predictionEvent) return
    track('mobile_prediction_surface_opened', {
      surface: 'event',
      source: 'trade_ticket',
    })
    pushOverlay({
      kind: 'predictionEvent',
      event: predictionEvent,
      venue: focusedVenue,
      venueLabel: predictionVenueLabel,
    })
  }, [focusedVenue, predictionEvent, predictionVenueLabel, pushOverlay])
  // A DEX signs with a chain wallet, a CEX or broker with an API key. Sending
  // the venue id for both is what used to drop a DEX user into the exchange
  // wizard, which has no wallet form behind it — the desktop gate makes the
  // same split with `?connectChain=` vs `?connect=`.
  const walletChain = marketInfo?.walletChain
  const openConnect = useCallback(
    () =>
      pushOverlay(
        walletChain != null
          ? { kind: 'connect', chain: walletChain }
          : { kind: 'connect', market: focusedVenue },
      ),
    [pushOverlay, focusedVenue, walletChain],
  )

  const openRiskSettings = useCallback(
    () => pushOverlay({ kind: 'settings', section: 'risk' }),
    [pushOverlay],
  )

  const vaultShut = usesWallet ? walletsSealed : credentialsSealed
  const [unlockOpen, setUnlockOpen] = useState(false)

  // ── The words around the money ──
  // Something that can sign is picked. Without it the ticket has no mode to
  // wear, and cream would read as "this is paper" about an order nobody can
  // place.
  const hasAccount = usesWallet ? selectedWallet != null : selectedCred != null
  const paper = hasAccount && !isLiveOrder
  const oneTap = confirmMode === 'click'
  const buying = side === 'buy'
  const shortOutcome = outcomeLabel !== '' && outcomeLabel.length <= 18
  const buttonLabel = paper
    ? t(
        buying
          ? 'mobile.trade.slideToBuyPaper'
          : 'mobile.trade.slideToSellPaper',
      )
    : isPerp && reduceOnly
      ? t(
          buying
            ? 'mobile.trade.slideToBuyReduce'
            : 'mobile.trade.slideToSellReduce',
        )
      : isPerp && leverage !== null
        ? // Only a leverage that is actually sent with the order is named here.
          t(
            buying ? 'mobile.trade.slideToBuyAt' : 'mobile.trade.slideToSellAt',
            {
              leverage,
              venue: venueLabel,
            },
          )
        : isPrediction && shortOutcome
          ? t(
              buying
                ? 'mobile.trade.slideToBuyThis'
                : 'mobile.trade.slideToSellThis',
              { name: outcomeLabel },
            )
          : t(buying ? 'mobile.trade.slideToBuy' : 'mobile.trade.slideToSell', {
              venue: venueLabel,
            })
  const pressLabel = t(
    paper
      ? buying
        ? 'terminal.trade.buyOnPaper'
        : 'terminal.trade.sellOnPaper'
      : buying
        ? 'terminal.trade.buyAsset'
        : 'terminal.trade.sellAsset',
    {
      asset: isPrediction
        ? outcomeLabel || t('terminal.trade.thisOutcome')
        : baseLabel,
    },
  )
  const submitHint = t('terminal.trade.gestureAndMoney', {
    gesture: isLiveOrder
      ? t('mobile.trade.realMoney')
      : t('mobile.trade.practiceMoney'),
    money: t(oneTap ? 'mobile.trade.oneTapSends' : 'mobile.trade.letGoEarly'),
  })

  // ── The figures under the amount ──
  /** The same amount said in the other leg, under the one being typed. */
  const otherLeg = (() => {
    if (!(sizeNumber > 0)) return null
    if (isPrediction) {
      return predictionContracts >= 1
        ? t('terminal.trade.contractCount', {
            count: predictionContracts,
            formatted: predictionContracts.toLocaleString(i18n.language),
          })
        : t('mobile.trade.underOneContract')
    }
    if (isPerp) {
      const parts = [
        perpBaseEquivalent === null
          ? null
          : `${formatOrderAmount(perpBaseEquivalent, i18n.language)} ${baseLabel}`,
        perpNotionalValue === null
          ? null
          : `${formatOrderTotal(perpNotionalValue, quoteAsset, i18n.language)} ${quoteAsset}`,
      ]
      return parts.filter((part) => part !== null).join(', ')
    }
    if (referencePrice === null) return null
    return sizeCcy === 'quote'
      ? `${formatOrderAmount(sizeNumber / referencePrice, i18n.language)} ${baseLabel}`
      : `${formatOrderTotal(sizeNumber * referencePrice, quoteAsset, i18n.language)} ${quoteAsset}`
  })()

  const available = isPrediction
    ? `${formatAvailable(collateral.total)} ${collateral.currency}`
    : isPerp
      ? // Margin, not a base balance: a perp position is collateral in the
        // settle currency, and the base asset is never held.
        `${formatAvailable(availableQuote)} ${quoteAsset}`
      : `${formatAvailable(buying ? availableQuote : availableBase)} ${buying ? quoteAsset : baseLabel}`

  // Selling a balance uses up the balance: how much of it stays.
  const heldBase = Number(availableBase)
  const sellingBase =
    sizeCcy === 'base'
      ? sizeNumber
      : referencePrice
        ? sizeNumber / referencePrice
        : 0
  const leftAfter =
    !buying && !isPrediction && !isPerp && heldBase > 0
      ? Math.max(0, heldBase - sellingBase)
      : null

  const figures = [
    ...(isPerp
      ? [
          {
            key: 'notional',
            name: t('terminal.trade.notional'),
            value:
              perpNotionalValue === null
                ? '--'
                : `${formatOrderTotal(perpNotionalValue, quoteAsset, i18n.language)} ${quoteAsset}`,
          },
          {
            key: 'margin',
            name: t('terminal.trade.margin'),
            value:
              perpNotionalValue === null || leverage === null
                ? '--'
                : `${formatOrderTotal(perpNotionalValue / leverage, quoteAsset, i18n.language)} ${quoteAsset}`,
          },
        ]
      : isPrediction
        ? [
            {
              key: 'fill',
              name: t('terminal.trade.avgFillPrice'),
              value:
                predictionPrice === null
                  ? '--'
                  : formatPredictionPrice(predictionPrice),
            },
          ]
        : [
            {
              key: 'value',
              name: t('mobile.trade.orderValue'),
              value:
                orderValue === null
                  ? '--'
                  : `${formatOrderTotal(orderValue, quoteAsset, i18n.language)} ${quoteAsset}`,
            },
            {
              key: 'available',
              name: t('mobile.trade.available'),
              value: available,
            },
          ]),
    ...(leftAfter === null
      ? []
      : [
          {
            key: 'left',
            name: t('terminal.trade.leftAfter'),
            value: `${formatAvailable(String(leftAfter))} ${baseLabel}`,
          },
        ]),
    // The slot in force, edited on the computer. A swap that may move this far
    // from its quote is worth reading before it is sent.
    ...(isDex && orderType === 'market'
      ? [
          {
            key: 'slippage',
            name: t('terminal.trade.slippage'),
            value: formatSlippage(slippageBps),
          },
        ]
      : []),
  ]

  const riskInput = {
    contractSize: isPerp && contractSizeKnown ? contractSize : undefined,
    // The venue-scoped key, not the bare id: a futures connector records its
    // margin balances under its own namespace, and measured against the bare
    // id a futures-only account reads as a portfolio of zero.
    credentialId: usesWallet ? undefined : balanceScope,
    pairKey: focusedPair,
    price: referencePrice,
    // A prediction size is a contract COUNT (the guard prices a contract at its
    // probability, capped at $1), never the dollars in the field: handing it
    // the stake would measure a $100 order as 100 contracts. A perp is a count
    // too, whatever unit the spot ticket was last left in.
    quoteDenominated: !isPrediction && !isPerp && sizeCcy === 'quote',
    side,
    size: isPrediction ? predictionContracts : sizeNumber,
  }

  const liquidationRoom =
    perpLiquidation !== null && referencePrice
      ? Math.abs(referencePrice - perpLiquidation) / referencePrice
      : null

  /**
   * What this ticket is about, and when it settles.
   *
   * It stays when nothing is connected: the question is not a trading control,
   * and someone with no key can still read what the market is asking, when it
   * resolves and how, and can still open the whole event. Same principle as
   * the order book above it.
   *
   * Renders nothing when neither the pin nor the venue can name the contract
   * (see `predictionIdentity`): a bare ticker restated as a title would be a
   * heading with no content.
   */
  const question =
    isPrediction && identity ? (
      <section className="grid gap-3">
        <div>
          {predictionEvent ? (
            <button
              className="pl-press-text block w-full text-left"
              onClick={openPredictionEvent}
              type="button"
              {...PRESS}
            >
              <PredictionQuestion identity={identity} opens />
            </button>
          ) : (
            <PredictionQuestion identity={identity} />
          )}
          <PredictionRules
            className="mt-2.5"
            rules={identity.rules}
            venueLabel={identity.venueLabel}
          />
        </div>
        <PredictionOutcomeStrip />
      </section>
    ) : null

  const ticket = (
    <>
      <SideButtons
        buyLabel={t('terminal.trade.buy')}
        onPick={handleSide}
        paper={paper}
        sellLabel={t('terminal.trade.sell')}
        side={side}
      />

      {/* The type, and beside it the price a type asks for. */}
      <div
        aria-label={t('mobile.trade.orderType')}
        className="flex flex-wrap items-center gap-x-0.5 gap-y-2"
        role="group"
      >
        {!limitOnly && (
          <SegmentButton
            active={orderType === 'market'}
            disabled={outsideRegularHours}
            label={t('terminal.trade.orderTypeMarket')}
            onPress={() => handleOrderType('market')}
          />
        )}
        <SegmentButton
          active={orderType === 'limit'}
          disabled={!supportsLimit}
          label={t('terminal.trade.orderTypeLimit')}
          onPress={() => handleOrderType('limit')}
        />
        {!isPrediction && (
          <SegmentButton
            active={orderType === 'stop'}
            disabled={!supportsStop || outsideRegularHours}
            label={t('mobile.trade.orderTypeStop')}
            onPress={() => handleOrderType('stop')}
          />
        )}
        {orderType !== 'market' ? (
          <PriceField
            invalid={predictionPriceInvalid}
            label={`${
              orderType === 'limit'
                ? t('terminal.trade.limitPrice')
                : t('mobile.trade.stopPrice')
            }, ${isPrediction ? '¢' : quoteAsset}`}
            locale={i18n.language}
            onChange={orderType === 'limit' ? setLimitPrice : setStopPrice}
            unit={isPrediction ? '¢' : undefined}
            value={orderType === 'limit' ? limitPrice : stopPrice}
          />
        ) : null}
      </div>

      {outsideRegularHours && (
        <p role="status" className="text-sm leading-snug text-caution">
          {t(
            sessionPhase === 'closed'
              ? 'session.ticketClosedNote'
              : 'session.ticketExtendedNote',
          )}
        </p>
      )}

      {predictionPriceInvalid && (
        <p className="text-sm leading-snug text-destructive" role="status">
          {t('terminal.trade.priceCentsRange')}
        </p>
      )}

      {/* A prediction ticket takes DOLLARS: traders decide in money, both
          venues settle in contracts, and the count underneath is the
          conversion stated rather than left to be done in the head. A perp
          takes contracts: there its size IS the count. */}
      <AmountField
        available={
          isPrediction || isPerp
            ? t('mobile.trade.availableAmount', { amount: available })
            : undefined
        }
        below={otherLeg}
        label={
          isPerp ? t('terminal.trade.contracts') : t('terminal.trade.amount')
        }
        locale={i18n.language}
        onChange={setAmount}
        onToggleUnit={
          isPrediction || isPerp
            ? undefined
            : () => setSizeCcy(sizeCcy === 'base' ? 'quote' : 'base')
        }
        toggleLabel={t('mobile.trade.switchSizeCurrency')}
        trouble={isPrediction && sizeNumber > 0 && predictionContracts < 1}
        unit={
          isPrediction ? collateral.currency : isPerp ? undefined : sizeAsset
        }
        value={amount}
      />

      {/* Stake presets, in collateral. Max is the whole balance, floored to
          cents so a key can never ask for more than the account holds. A share
          of a balance means nothing in contracts, so a perp has neither. */}
      {isPrediction ? (
        <QuickKeys
          items={[
            ...predictionPresets.map((preset) => ({
              key: String(preset),
              text: `$${preset}`,
              on: amount === String(preset),
              onPress: () => setAmount(String(preset)),
            })),
            {
              key: 'max',
              text: t('mobile.trade.max'),
              on: maxCollateral !== '' && amount === maxCollateral,
              disabled: maxCollateral === '',
              onPress: () => setAmount(maxCollateral),
            },
          ]}
          label={t('terminal.trade.amount')}
        />
      ) : isPerp ? null : (
        <QuickKeys
          items={PERCENTS.map((pct) => ({
            key: pct,
            text: pct === 100 ? t('mobile.trade.max') : `${pct}%`,
            onPress: () => handlePercent(pct),
          }))}
          label={t('mobile.trade.shareOfBalance')}
        />
      )}

      {/* Leverage. Presets rather than a free field: the venue takes integers
          inside its own ceiling, and the row ends AT that ceiling so the top
          of the range is visible rather than implied. */}
      {isPerp && maxLeverage > 1 ? (
        <section>
          <div className="mb-[7px] flex items-baseline justify-between gap-3 text-sm text-quiet">
            <h3>{t('terminal.trade.leverage')}</h3>
            {leverage === null ? (
              <span className="text-right">
                {leverageLabel(
                  t,
                  leverage,
                  venueLabel,
                  marketInfo?.leverageOnOrder,
                )}
              </span>
            ) : null}
          </div>
          <div className="flex gap-[5px]" role="group">
            {leveragePresets(maxLeverage).map((lev) => (
              <button
                aria-pressed={leverage === lev}
                className={
                  'pl-press h-11 min-w-0 flex-1 rounded-xl font-display text-[15px] font-semibold tracking-[-0.03em] tabular-nums ' +
                  (leverage === lev
                    ? 'bg-asset-perp text-ink'
                    : 'bg-well text-quiet')
                }
                key={lev}
                onClick={() => {
                  haptic('selection')
                  setLeverage(lev)
                }}
                type="button"
                {...PRESS}
              >
                {lev}x
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {perpLiquidation !== null && liquidationRoom !== null ? (
        <LiquidationMeter
          figure={formatPrice(perpLiquidation)}
          label={t('terminal.trade.estLiquidation')}
          room={liquidationRoom}
          sentence={t(
            buying
              ? 'mobile.trade.canFallBeforeClose'
              : 'mobile.trade.canRiseBeforeClose',
            { percent: (liquidationRoom * 100).toFixed(1) },
          )}
        />
      ) : null}

      {/* The intent flag that makes a closing order safe: the venue shrinks
          the position and refuses to flip it. */}
      {isPerp ? (
        <TicketToggle
          hint={t('terminal.trade.reduceOnlyHint')}
          label={t('terminal.trade.reduceOnly')}
          on={reduceOnly}
          onChange={setReduceOnly}
        />
      ) : null}

      {/* Stocks, and limit orders only. */}
      {extendedHoursEligible ? (
        <TicketToggle
          hint={t('terminal.trade.extendedHoursHint')}
          label={t('terminal.trade.extendedHours')}
          on={extendedHours}
          onChange={setExtendedHoursChoice}
        />
      ) : null}

      {/* What the order returns if it is right against what it costs. */}
      {isPrediction && payout !== null ? (
        <TradePayoutCard
          outcome={outcomeLabel || t('terminal.trade.thisOutcome')}
          payout={payout}
          side={side}
        />
      ) : null}

      <Figures className="mt-auto pt-1" rows={figures}>
        <TradeRiskRow {...riskInput} onBlocksChange={setRiskBlocks} />
      </Figures>
    </>
  )

  const foot = vaultShut ? (
    <>
      <BigButton onClick={() => setUnlockOpen(true)} tone="solid">
        <LockOpen aria-hidden className="size-5" />
        {t('security.vault.sealedBannerAction')}
      </BigButton>
      <p className="mt-[11px] text-[13px] leading-snug text-quiet">
        {t('mobile.trade.vaultShut')}
      </p>
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </>
  ) : riskBlocks && !submitting ? (
    <TradeRiskStop
      {...riskInput}
      amount={sizeNumber}
      // Venues count contracts whole; money and coins divide.
      decimals={isPerp ? 0 : isPrediction || sizeCcy === 'quote' ? 2 : 6}
      onLower={setAmount}
      onSettings={openRiskSettings}
      unit={
        isPerp
          ? t('terminal.trade.contracts').toLowerCase()
          : isPrediction
            ? collateral.currency
            : sizeAsset
      }
    />
  ) : (
    // A pending slide is dropped if the session changes the terms of the order.
    <TradeSlideConfirm
      key={isEquities ? sessionPhase : null}
      disabled={!canSubmit}
      hint={submitHint}
      holdMs={tradeHoldMs(isLiveOrder)}
      label={buttonLabel}
      onConfirm={handleSubmit}
      onDone={printReceipt}
      pressLabel={pressLabel}
      sentLabel={
        paper
          ? t('terminal.trade.placedOnPaper')
          : t('terminal.trade.sentTo', { venue: venueLabel })
      }
      tone={paper ? 'paper' : side}
    />
  )

  if (receipt) {
    return (
      <div className="flex min-h-full flex-col px-4 pt-3 pb-4">
        <LivePriceProbe onSample={setPrices} target={pricesRef} />
        <OrderReceipt
          className="flex flex-1 flex-col"
          onNew={() => setReceipt(null)}
          phone
          receipt={receipt}
        />
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col">
      <LivePriceProbe onSample={setPrices} target={pricesRef} />

      {/* The book and the question stay whatever is connected: nothing about
          the market is hidden from someone who has no key, only the part that
          needs one. */}
      <div className="flex flex-1 flex-col gap-[11px] px-4 pt-3 pb-3">
        {question}
        {/* A pool has no book: the row would wait for one for ever. */}
        {isDex || pricesLocked ? null : (
          <TradeOrderbookStrip onOpen={openOrderbook} />
        )}
        {needsConnect ? (
          <ConnectNotice
            chain={walletChain}
            market={focusedVenue}
            onConnect={openConnect}
            pairKey={focusedPair}
            prediction={isPrediction}
            pricesLocked={pricesLocked}
            readOnly={!marketInfo?.capabilities.includes('trade')}
            venueLabel={venueLabel}
          />
        ) : (
          ticket
        )}
      </div>
      {needsConnect ? null : (
        <div className="pl-ticket-foot sticky bottom-0 z-[1] px-4 pt-3 pb-4">
          {foot}
        </div>
      )}
    </div>
  )
})

// ── Pieces ────────────────────────────────────────────────────────────

/**
 * The question as a title. One component for the version you can press and the
 * one you cannot, so they cannot drift into printing different things.
 */
function PredictionQuestion({
  identity,
  opens = false,
}: {
  identity: PredictionIdentity
  opens?: boolean
}) {
  const { t } = useTranslation()
  // "Yes" says nothing without its question. The name of an answer does.
  const named =
    identity.outcomeLabel !== '' &&
    binarySideOf(identity.outcomeLabel) === null &&
    identity.outcomeLabel !== identity.question
  const title = named ? identity.outcomeLabel : identity.question
  return (
    <>
      <span
        className="block font-display leading-none font-bold tracking-[-0.055em] text-balance"
        style={{
          fontSize: fitTitle(title, { size: 34, width: 350, height: 72 }),
        }}
      >
        {title}
        {opens ? (
          <ChevronRight
            aria-hidden
            className="ml-1 inline size-5 align-[-0.05em] text-quiet"
          />
        ) : null}
      </span>
      {named && identity.question !== '' ? (
        <span className="mt-1.5 line-clamp-2 block text-[15px] leading-snug font-medium">
          {identity.question}
        </span>
      ) : null}
      {identity.resolvesAt !== undefined ? (
        <span className="mt-1.5 block text-sm leading-tight text-quiet">
          {t('terminal.trade.resolvesOn', {
            date: formatResolutionDate(identity.resolvesAt),
          })}
        </span>
      ) : null}
    </>
  )
}

/**
 * Where the ticket would be when nothing here can sign for it. The words are
 * the desktop gate's, and the intent is the same `/accounts?connect=<market>`
 * / `?connectChain=<chain>` one, but on a phone the connect flow is laid over
 * the ticket rather than a page, so the user comes back to where they stood.
 *
 * A swap venue asks for a wallet, not an account, so the promise matches the
 * form it opens.
 */
function ConnectNotice({
  market,
  venueLabel,
  chain,
  pairKey,
  prediction,
  pricesLocked,
  readOnly,
  onConnect,
}: {
  market: string
  /** Venue name, or the CHAIN name for a swap venue. */
  venueLabel: string
  chain?: WalletChain
  pairKey: string
  /** Polymarket takes an Ethereum wallet and settles on Polygon. */
  prediction: boolean
  /** The venue has no public prices: it is the key that brings them. */
  pricesLocked: boolean
  readOnly: boolean
  onConnect: () => void
}) {
  const { t } = useTranslation()
  const [securityOpen, setSecurityOpen] = useState(false)
  const { pushOverlay, setFocusedVenue } = useMobileActions()
  // Empty for a wallet: a token is on its chain and nowhere else.
  const { all: elsewhere, ready } = useTradeElsewhere(market, pairKey)
  const wallet = chain != null
  const title = readOnly
    ? venueLabel
    : ready
      ? t('terminal.wallet.tradeOnOrConnect', {
          other: ready.label,
          venue: venueLabel,
        })
      : wallet
        ? prediction
          ? t('terminal.wallet.connectHintWalletAny')
          : t('terminal.wallet.connectHintWallet', { chain: venueLabel })
        : t('terminal.wallet.connectHintAccount', { venue: venueLabel })

  return (
    <section className="flex flex-1 flex-col justify-end pt-6 pb-4">
      {/* A question, its answers and the book stand over this one. */}
      <div
        className="pl-connect-tiles"
        data-small={prediction ? '' : undefined}
      >
        <NoticeTiles
          a={venueTile(ready?.value ?? market, chain)}
          b={
            readOnly
              ? { fill: 'bg-raised text-foreground', icon: Shield }
              : ready
                ? venueTile(market)
                : {
                    fill: 'bg-(--section-accounts)',
                    icon: wallet ? Plus : KeyRound,
                  }
          }
        />
      </div>
      <h2
        className="font-display leading-[0.95] font-bold tracking-[-0.055em] text-balance"
        style={{
          fontSize: fitTitle(title, { size: 44, width: 350, height: 130 }),
        }}
      >
        {title}
      </h2>
      {ready ? null : (
        <p className="mt-3 text-[15px] leading-[1.45] text-quiet">
          {readOnly
            ? t('terminal.wallet.gateNoTrading')
            : wallet
              ? t('mobile.trade.connectBodyWallet')
              : pricesLocked
                ? t('layout.paneCredentials.missingDescription', {
                    venue: venueLabel,
                  })
                : t('mobile.trade.connectBody')}
        </p>
      )}
      {readOnly ? null : (
        <>
          {ready ? (
            <BigButton
              className="mt-5"
              onClick={() => {
                track('venue_alternative_taken', {
                  status: 'listed',
                  venue: ready.value,
                })
                setFocusedVenue(ready.value)
              }}
              tone="solid"
            >
              {t('terminal.wallet.tradeOn', { venue: ready.label })}
            </BigButton>
          ) : (
            <BigButton className="mt-5" onClick={onConnect} tone="solid">
              {wallet ? (
                <Wallet aria-hidden className="size-5" />
              ) : (
                <KeyRound aria-hidden className="size-5" />
              )}
              {wallet
                ? t('terminal.wallet.connectWallet')
                : t('terminal.wallet.connectAccount')}
            </BigButton>
          )}
          {elsewhere.length > 0 ? (
            <div className="mt-2 flex gap-2">
              {ready ? (
                <BigButton className="px-3 text-base" onClick={onConnect}>
                  {t('layout.paneCredentials.connectAction', {
                    venue: venueLabel,
                  })}
                </BigButton>
              ) : null}
              {elsewhere.length > (ready ? 1 : 0) ? (
                <BigButton
                  className="px-3 text-base"
                  onClick={() => pushOverlay({ kind: 'venuePicker' })}
                >
                  {t('terminal.wallet.anotherExchange')}
                </BigButton>
              ) : null}
            </div>
          ) : null}
          {/* The claim can be pressed: telling someone their keys are safe and
              giving them no way to ask how is the part that reads as a slogan. */}
          <button
            className="pl-press-text pl-hit-44 mt-3.5 flex items-center gap-1.5 self-start text-left text-[13px] leading-snug text-quiet"
            onClick={() => setSecurityOpen(true)}
            type="button"
            {...PRESS}
          >
            <Shield aria-hidden className="size-4 shrink-0" />
            {t('accounts.storedSecurely')}
          </button>
          <KeySecurityDialog
            onOpenChange={setSecurityOpen}
            open={securityOpen}
          />
        </>
      )}
    </section>
  )
}
